import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const SHOTS = fileURLToPath(new URL('./screenshots/', import.meta.url))
mkdirSync(SHOTS, { recursive: true })

// photo-36 is the dataset photo the mock uses for the homeowner's heat-pump-location upload.
const HOMEOWNER_PHOTO = fileURLToPath(
  new URL('../../data/data_reonic_big_hack/Hackathon Images/Gemini_Generated_Image_qodve7qodve7qodv.jpeg', import.meta.url),
)
const SITE = 'Example property · Lindenweg 7'
const WORKSPACE = '/sites/site-demo'

const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}${name}.png` })

async function clearMockState(page: Page) {
  await page.goto('/')
  await page.evaluate(async () => {
    localStorage.clear()
    sessionStorage.clear()
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase('reonsight-mock-uploads')
      request.onsuccess = request.onerror = request.onblocked = () => resolve()
    })
  })
  await page.reload()
}

const inspector = (page: Page) => page.getByRole('complementary', { name: 'Evidence inspector' })
const tray = (page: Page) => page.getByRole('region', { name: 'Evidence tray' })

test.describe('demo journey (one browser context, steps build on each other)', () => {
  test.describe.configure({ mode: 'serial' })

  let context: BrowserContext
  let page: Page
  let correctedItemId = ''
  let correctedLabel = ''

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    page = await context.newPage()
    page.on('pageerror', (error) => console.log('[pageerror]', error.message))
    await clearMockState(page)
  })

  test.afterAll(async () => {
    await context.close()
  })

  test('1 · site list opens the workspace with status line', async () => {
    await expect(page.getByRole('link', { name: new RegExp(SITE) })).toBeVisible()
    await shot(page, '01-site-list')
    await page.getByRole('link', { name: new RegExp(SITE) }).click()
    await expect(page).toHaveURL(/\/sites\/site-demo/)
    await expect(page.getByText(/\d+ of \d+ applicable items answered/).first()).toBeVisible()
    await expect(page.getByText('Not ready for planning')).toBeVisible()
    await shot(page, '01-workspace')
  })

  test('2 · property view: 3D canvas (or fallback), list, meter cabinet inspector', async () => {
    await expect(page.getByRole('heading', { name: 'Property', exact: true })).toBeVisible()
    const canvas = page.locator('canvas')
    const fallback = page.getByText('3D view is unavailable in this browser')
    await expect(canvas.or(fallback).first()).toBeVisible({ timeout: 20_000 })
    const has3D = await canvas.first().isVisible()
    console.log(`[e2e] 3D canvas rendered: ${has3D}`)
    if (has3D) {
      await expect(page.getByRole('button', { name: /Meter cabinet/ }).first()).toBeVisible()
      await page.waitForTimeout(800)
    }
    await shot(page, '02-property-3d')

    await page.getByRole('button', { name: 'List', exact: true }).click()
    const row = page.getByRole('button', { name: /Meter cabinet/ }).first()
    await expect(row).toBeVisible()
    await shot(page, '02-property-list')
    await row.click()
    await expect(inspector(page).getByRole('heading', { name: 'Meter cabinet' })).toBeVisible()
    await expect(inspector(page).getByText('Conflicting evidence')).toBeVisible()
    await expect(inspector(page).getByText('Competing claim')).toBeVisible()
    await shot(page, '02-inspector-meter-cabinet')
  })

  test('3 · evidence reference opens a transcript segment with speaker and time', async () => {
    const ref = inspector(page).getByRole('button', { name: /Transcript at \d+:\d+/ }).first()
    await expect(ref).toBeVisible()
    await ref.click()
    const cited = inspector(page).locator('[data-cited="true"]')
    await expect(cited).toBeVisible()
    await expect(cited).toContainText(/Speaker \d+/)
    await expect(cited).toContainText(/\d+:\d{2}/)
    await shot(page, '03-transcript-segment')

    // A photo reference opens the photo itself.
    await page.getByRole('button', { name: /Meter cabinet/ }).first().click()
    const photoRef = inspector(page).getByRole('button', { name: /Seen in video at|photo/i }).first()
    await expect(photoRef).toBeVisible()
    await photoRef.click()
    await expect(inspector(page).locator('img, video').first()).toBeVisible()
    await shot(page, '03-photo-or-video')
  })

  test('4 · checklist: needs-attention filter, correct a radio item, persists after reload', async () => {
    await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: 'Checklist' }).click()
    await page.getByRole('group', { name: 'Filter checklist items' }).getByRole('button', { name: /Needs attention/ }).click()
    const rows = page.getByTestId('checklist-item')
    await expect(rows.first()).toBeVisible()
    await shot(page, '04-checklist-needs-attention')

    // Find the first row whose editor is a Radio list, and pick a different permitted option.
    const count = await rows.count()
    let found = false
    for (let i = 0; i < count && !found; i++) {
      const row = rows.nth(i)
      const correct = row.getByRole('button', { name: 'Correct', exact: true })
      if (!(await correct.count())) continue
      await correct.click()
      const radios = row.locator('input[type="radio"]')
      if ((await radios.count()) < 2) {
        await row.getByRole('button', { name: 'Cancel' }).click()
        continue
      }
      const n = await radios.count()
      for (let r = 0; r < n; r++) {
        if (!(await radios.nth(r).isChecked())) {
          correctedLabel = (await radios.nth(r).locator('xpath=following-sibling::span').innerText()).trim()
          await radios.nth(r).check()
          break
        }
      }
      correctedItemId = (await row.getAttribute('data-item-id')) ?? ''
      await shot(page, '04-correct-editor')
      await row.getByRole('button', { name: 'Save correction' }).click()
      found = true
    }
    expect(found, 'a Radio item to correct').toBe(true)

    const corrected = page.locator(`[data-item-id="${correctedItemId}"]`)
    await expect(corrected.getByText('Corrected', { exact: true })).toBeVisible()
    await expect(corrected.getByText(correctedLabel, { exact: true }).first()).toBeVisible()
    await shot(page, '04-corrected')

    await page.reload()
    await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: 'Checklist' }).click()
    await page.getByRole('group', { name: 'Filter checklist items' }).getByRole('button', { name: /^All/ }).click()
    const after = page.locator(`[data-item-id="${correctedItemId}"]`)
    await expect(after.getByText('Corrected', { exact: true })).toBeVisible()
    await expect(after.getByText(correctedLabel, { exact: true }).first()).toBeVisible()
    await shot(page, '04-corrected-after-reload')
  })

  test('5 · review: asbestos blocker first, meter-cabinet conflict spotlight', async () => {
    await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: /Review/ }).click()
    const blockers = page.locator('section[aria-labelledby="tier-blockers"]')
    await expect(blockers).toBeVisible()
    await expect(blockers.locator('button h3').first()).toContainText(/asbestos/i)
    await shot(page, '05-review-queue')

    const toggle = page.getByRole('button', { name: 'Open conflict spotlight' })
    if (await toggle.count()) await toggle.first().click()
    const spotlight = page.getByText('Conflict spotlight').first()
    await expect(spotlight).toBeVisible()
    const card = page.locator('div:has(> div > span:text("Conflict spotlight"))').first()
    await expect(page.locator('blockquote').first()).toBeVisible()
    await expect(page.locator('main img').first()).toBeVisible()
    await spotlight.scrollIntoViewIfNeeded()
    await expect(card).toBeAttached()
    await shot(page, '05-conflict-spotlight')
  })

  test('6 · run analysis: live stage, completes within 30 s, correction retained', async () => {
    await page.getByRole('button', { name: 'Run analysis' }).click()
    await expect(page.getByText(/Analysing · /).first()).toBeVisible({ timeout: 10_000 })
    await shot(page, '06-analysing')
    await expect(page.getByRole('button', { name: 'Run analysis' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(/Analysing · /)).toHaveCount(0)
    await shot(page, '06-analysis-complete')

    await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: 'Checklist' }).click()
    const row = page.locator(`[data-item-id="${correctedItemId}"]`)
    await expect(row.getByText('Corrected', { exact: true })).toBeVisible()
    await expect(row.getByText(correctedLabel, { exact: true }).first()).toBeVisible()
    await shot(page, '06-correction-retained')
  })

  test('7 · homeowner uploads the heat-pump photo; workspace updates without reload', async () => {
    await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: /Review/ }).click()
    await expect(page.getByText('No photo of the heat pump location').first()).toBeVisible()
    await shot(page, '07-before-homeowner')

    const phone = await context.newPage()
    await phone.setViewportSize({ width: 390, height: 844 })
    await phone.goto('/invite/demo-invite')
    await expect(phone.getByText('Please take a photo of the place next to the house')).toBeVisible()
    await shot(phone, '07-homeowner-request')
    await phone.locator('input[type="file"]').setInputFiles(HOMEOWNER_PHOTO)
    await expect(phone.getByRole('button', { name: /Send response|Send and continue/ })).toBeEnabled()
    await shot(phone, '07-homeowner-photo-chosen')
    await phone.getByRole('button', { name: /Send response|Send and continue/ }).click()
    await expect(phone.getByText(/Submitted/)).toBeVisible()
    await shot(phone, '07-homeowner-submitted')

    // Cross-tab update via BroadcastChannel / storage events, no manual reload of the workspace page.
    await page.bringToFront()
    await expect(page.getByText('No photo of the heat pump location')).toHaveCount(0, { timeout: 30_000 })
    await expect(tray(page).getByText('From homeowner').first()).toBeVisible()
    await shot(page, '07-workspace-after-homeowner')

    // The short follow-up run finishes and the gap is listed as resolved, not silently dropped.
    await expect(page.getByRole('button', { name: 'Run analysis' })).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: /^Closed \d+$/ }).click()
    await expect(page.getByText('No photo of the heat pump location')).toBeVisible()
    await expect(page.getByText('resolved', { exact: true }).first()).toBeVisible()
    await shot(page, '07-workspace-resolved')
    await phone.close()
  })

  test('8 · handover: approve blocked with reason, JSON export downloads', async () => {
    await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: 'Handover' }).click()
    await expect(page.getByRole('button', { name: /Approve handover/ })).toBeDisabled()
    await expect(page.getByRole('status').filter({ hasText: /Blocked:/ })).toBeVisible()
    await shot(page, '08-handover')

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export JSON' }).click()
    const download = await downloadPromise
    const path = await download.path()
    const json = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>
    for (const key of ['answers', 'findings', 'readiness']) expect(json, `export has ${key}`).toHaveProperty(key)
    console.log(`[e2e] export file ${download.suggestedFilename()} keys: ${Object.keys(json).join(', ')}`)
    await shot(page, '08-handover-exported')
  })
})

test.describe('layout: no horizontal page overflow', () => {
  const overflow = (page: Page) =>
    page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }))

  test('9a · homeowner page at 390×844', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/invite/demo-invite')
    await expect(page.getByText('Please take a photo of the place next to the house')).toBeVisible()
    expect((await overflow(page)).scrollWidth).toBeLessThanOrEqual(390)
    await shot(page, '09-homeowner-390')
    await page.locator('input[type="file"]').setInputFiles(HOMEOWNER_PHOTO)
    await expect(page.getByRole('button', { name: /Send response|Send and continue/ })).toBeEnabled()
    // The chosen photo's preview actually decodes (a revoked object URL leaves a broken image).
    await expect
      .poll(() => page.locator('main img').first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true)
    expect((await overflow(page)).scrollWidth).toBeLessThanOrEqual(390)
    await shot(page, '09-homeowner-390-with-photo')
  })

  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    test(`9b · workspace at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto(WORKSPACE)
      await expect(page.getByText(/\d+ of \d+ applicable items answered/).first()).toBeVisible()
      for (const view of ['Property', 'Checklist', 'Review', 'Handover']) {
        await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: new RegExp(view) }).click()
        await page.waitForTimeout(500)
        const { scrollWidth, innerWidth } = await overflow(page)
        expect(scrollWidth, `${view} at ${width}`).toBeLessThanOrEqual(innerWidth)
        await shot(page, `09-workspace-${width}x${height}-${view.toLowerCase()}`)
      }
    })
  }
})
