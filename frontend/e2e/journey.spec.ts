import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const SHOTS = fileURLToPath(new URL('./screenshots/', import.meta.url))
mkdirSync(SHOTS, { recursive: true })

// The dataset photo the mock also uses for the homeowner's heat-pump-location upload.
const PHOTO = fileURLToPath(
  new URL('../../data/data_reonic_big_hack/Hackathon Images/Gemini_Generated_Image_qodve7qodve7qodv.jpeg', import.meta.url),
)
const DEMO = '/sites/site-demo'
const HEAT_PUMP_FINDING = 'No photo of the heat pump location'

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

/** Every flow screen has exactly one primary (blue) button on it. */
const primaries = (page: Page) => page.locator('button[data-variant="primary"]:visible')
const expectOnePrimary = async (page: Page, where: string) =>
  expect(await primaries(page).count(), `visible primary buttons on ${where}`).toBe(1)

const overflow = (page: Page) =>
  page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }))

const card = (page: Page) => page.getByRole('article')
const nextFinding = (page: Page) => page.getByRole('button', { name: 'Next finding' })

const counter = (page: Page) => page.getByText(/^\d+ of \d+$/)

/** Steps through the open findings one counted step at a time until `ready` holds for the card on screen. */
async function findCard(page: Page, ready: () => Promise<boolean>) {
  const [, from, total] = /(\d+) of (\d+)/.exec(await counter(page).innerText())!.map(Number)
  for (let position = from; position <= total; position++) {
    if (await ready()) return
    if (position === total) break
    await nextFinding(page).click()
    await expect(page.getByText(`${position + 1} of ${total}`, { exact: true })).toBeVisible()
  }
  throw new Error('no finding on screen matched')
}

const needsYouCount = async (page: Page) => {
  const text = await page.getByText(/\d+ items? needs? you\./).first().innerText()
  return Number(/(\d+) items? needs? you/.exec(text)![1])
}

test.describe('guided flow in demo replay (one browser context, steps build on each other)', () => {
  test.describe.configure({ mode: 'serial' })

  let context: BrowserContext
  let page: Page

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    page = await context.newPage()
    page.on('pageerror', (error) => console.log('[pageerror]', error.message))
    await clearMockState(page)
  })

  test.afterAll(async () => {
    await context.close()
  })

  test('1 · sites: the demo site opens straight on Review', async () => {
    const row = page.getByRole('link', { name: /Example property/ })
    await expect(row).toBeVisible()
    await expect(page.getByRole('button')).toHaveCount(0)
    await shot(page, '01-sites')
    await row.click()
    await expect(page).toHaveURL(/\/sites\/site-demo\/review/)
    await expect(page.getByRole('heading', { level: 1, name: 'Check what the copilot found' })).toBeVisible()
    await expect(page.getByText(/7 things to check\. 3 block planning\./)).toBeVisible()
    await expectOnePrimary(page, 'review')
    await shot(page, '02-review')
  })

  test('2 · review: resolving a blocker with a note lowers the count', async () => {
    await expect(card(page).getByRole('heading', { level: 2 })).toContainText(/asbestos/i)
    // Undecided: the card's Resolve is the one primary, the footer Next is secondary.
    await expect(page.getByRole('button', { name: 'Resolve' })).toHaveAttribute('data-variant', 'primary')
    await expect(page.getByRole('button', { name: 'Next →' })).toHaveAttribute('data-variant', 'secondary')

    await page.getByRole('button', { name: 'Resolve' }).click()
    const resolveButton = page.getByRole('button', { name: 'Resolve' })
    await expect(resolveButton).toBeDisabled() // a blocker needs its note
    await page.getByLabel('How was this resolved?').fill('Sample sent to a lab; the roof stays untouched until the result is back.')
    await expectOnePrimary(page, 'review with the note field open')
    await shot(page, '02-review-note')
    await resolveButton.click()

    await expect(page.getByRole('status').filter({ hasText: /Resolved/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Next →' })).toHaveAttribute('data-variant', 'primary')
    await expectOnePrimary(page, 'review after a decision')
    await expect(page.getByText(/6 things to check\. 2 block planning\./)).toBeVisible()
    await shot(page, '02-review-resolved')

    // After a beat the review moves on by itself to the next finding.
    await expect(page.getByRole('status').filter({ hasText: /Resolved/ })).toHaveCount(0)
    await expect(page.getByText('1 of 6')).toBeVisible()
    await expect(card(page).getByRole('heading', { level: 2 })).not.toContainText(/asbestos/i)
  })

  test('3 · evidence drawer opens from a quote: speaker and time, Escape closes, focus returns', async () => {
    await findCard(page, async () => (await card(page).locator('button', { hasText: '“' }).count()) > 0)
    const quote = card(page).locator('button', { hasText: '“' }).first()
    await quote.click()

    const drawer = page.getByRole('dialog')
    await expect(drawer).toBeVisible()
    const cited = drawer.locator('[aria-current="true"]')
    await expect(cited).toBeVisible()
    await expect(cited).toContainText(/Speaker \d+/)
    await expect(cited).toContainText(/\d+:\d{2}/)
    await shot(page, '03-evidence-drawer')

    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    await expect(quote).toBeFocused()
  })

  test('4 · checklist: Needs you shows five rows; editing a Radio item takes it off the list', async () => {
    // Walk to the last open finding, one counted step at a time, then continue.
    const [, position, total] = /(\d+) of (\d+)/.exec(await page.getByText(/^\d+ of \d+$/).innerText())!.map(Number)
    for (let n = position + 1; n <= total; n++) {
      await nextFinding(page).click()
      await expect(page.getByText(`${n} of ${total}`, { exact: true })).toBeVisible()
    }
    await expect(page.getByRole('button', { name: 'Continue to checklist →' })).toHaveAttribute('data-variant', 'secondary')
    await page.getByRole('button', { name: 'Continue to checklist →' }).click()
    await expect(page).toHaveURL(/\/sites\/site-demo\/checklist/)
    const needsYou = page.getByRole('region', { name: 'Needs you' })
    await expect(needsYou).toBeVisible()
    await expect(needsYou.getByRole('heading', { level: 3 })).toHaveCount(5)
    await expect(page.getByRole('button', { name: /^Show \d+ more$/ })).toBeVisible()
    await expect(needsYou.getByRole('button', { name: /^Edit / })).toHaveCount(5)
    await expectOnePrimary(page, 'checklist')
    await shot(page, '04-checklist')

    const before = await needsYouCount(page)
    const rows = needsYou.getByRole('button', { name: /^Edit / })
    let edited = ''
    for (let i = 0; i < 5 && !edited; i++) {
      const row = rows.nth(i)
      const name = (await row.getAttribute('aria-label')) ?? ''
      await row.focus()
      await page.keyboard.press('Enter') // the row itself is the control
      const radios = needsYou.locator('input[type="radio"]')
      if ((await radios.count()) < 2) {
        await needsYou.getByRole('button', { name: 'Cancel' }).click()
        continue
      }
      // Only the item's permitted options are offered; pick one that is not already chosen.
      const total = await radios.count()
      for (let r = 0; r < total; r++) {
        if (!(await radios.nth(r).isChecked())) {
          await radios.nth(r).check()
          break
        }
      }
      await shot(page, '04-checklist-edit')
      await needsYou.getByRole('button', { name: 'Save' }).click()
      edited = name
    }
    expect(edited, 'a Radio item in "Needs you"').not.toBe('')
    await expect(page.getByRole('status').filter({ hasText: /^Saved/ })).toBeVisible()
    await expect(needsYou.getByRole('button', { name: edited, exact: true })).toHaveCount(0)
    await expect(page.getByText(`${before - 1} ${before - 1 === 1 ? 'item needs' : 'items need'} you.`)).toBeVisible()
    await shot(page, '04-checklist-saved')
  })

  test('5 · handover: a not-ready sentence, two lines back to the fixes, Export draft downloads JSON', async () => {
    await page.getByRole('button', { name: 'Continue to handover →' }).click()
    await expect(page).toHaveURL(/\/sites\/site-demo\/handover/)
    const heading = page.getByRole('heading', { level: 1, name: 'Hand over for planning' })
    await expect(heading).toBeFocused()
    await expect(heading).toHaveCSS('outline-style', 'none')
    await expect(page.getByText(/^Not ready: /)).toBeVisible()
    await expect(page.getByText(/findings? still blocks? planning/)).toBeVisible()
    await expect(page.getByText(/required checklist items? (is|are) missing/)).toBeVisible()
    await expect(page.getByRole('link', { name: 'Go to review' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Go to checklist' })).toBeVisible()
    await expectOnePrimary(page, 'handover')
    await shot(page, '05-handover')

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export draft' }).click()
    const download = await downloadPromise
    const json = JSON.parse(await readFile((await download.path())!, 'utf8')) as Record<string, unknown>
    expect(json).toMatchObject({ draft: true, approved: false, revision: expect.any(Number) })
    expect(download.suggestedFilename()).toBe(`site-demo-rev-${json.revision}-handover-draft.json`)
    console.log(`[e2e] export ${download.suggestedFilename()} keys: ${Object.keys(json).join(', ')}`)
  })

  test('6 · an empty site starts on Collect; analysis runs and its summary leads to Review', async () => {
    await page.goto('/')
    await page.getByRole('link', { name: /New site · Birkenallee 3/ }).click()
    await expect(page).toHaveURL(/\/sites\/site-new\/collect/)

    const analyse = page.getByRole('button', { name: 'Analyse visit →' })
    await expect(analyse).toBeDisabled()
    await expectOnePrimary(page, 'collect')
    await shot(page, '06-collect-empty')

    await page.locator('input[type="file"]').setInputFiles(PHOTO)
    await expect(analyse).toBeEnabled()
    await expectOnePrimary(page, 'collect with a photo')
    await shot(page, '06-collect-photo')
    await analyse.click()

    await expect(page).toHaveURL(/\/sites\/site-new\/analyse/)
    await expect(page.getByRole('list', { name: 'Analysis stages' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Review findings →' })).toBeDisabled()
    await expectOnePrimary(page, 'analyse while running')
    await shot(page, '06-analyse-running')

    // The mock finds nothing in a single new photo, so the summary offers the checklist instead of Review.
    await expect(page.getByRole('button', { name: 'Go to checklist →' })).toBeEnabled({ timeout: 30_000 })
    await expect(page.getByText(/^Found .*No findings to review\. \d+ required checklist items still need answers\./)).toBeVisible()
    await expectOnePrimary(page, 'analyse summary')
    await shot(page, '06-analyse-done')

    // Analysing the demo visit again ends with open findings, so its summary leads to Review.
    await page.goto(`${DEMO}/collect`)
    await page.getByRole('button', { name: 'Analyse again' }).click()
    await expect(page).toHaveURL(/\/sites\/site-demo\/analyse/)
    await expect(page.getByRole('list', { name: 'Analysis stages' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Review findings →' })).toBeEnabled({ timeout: 30_000 })
    await expect(page.getByText(/things? to check/)).toBeVisible()
    await expectOnePrimary(page, 'analyse summary with findings')
    await shot(page, '06-analyse-summary')
    await page.getByRole('button', { name: 'Review findings →' }).click()
    await expect(page).toHaveURL(/\/sites\/site-demo\/review/)
  })

  test('7 · homeowner answers on a phone; the open workspace updates without a reload', async () => {
    await page.goto(`${DEMO}/review`)
    await findCard(page, async () => (await card(page).getByRole('heading', { level: 2 }).innerText()) === HEAT_PUMP_FINDING)
    await shot(page, '07-before-homeowner')

    const phone = await context.newPage()
    await phone.setViewportSize({ width: 390, height: 844 })
    await phone.goto('/invite/demo-invite')
    await expect(phone.getByText('Please take a photo of the place next to the house')).toBeVisible()
    expect((await overflow(phone)).scrollWidth).toBeLessThanOrEqual(390)
    await shot(phone, '07-homeowner-request')
    await phone.locator('input[type="file"]').setInputFiles(PHOTO)
    await expect(phone.getByRole('button', { name: /Send response|Send and continue/ })).toBeEnabled()
    await phone.getByRole('button', { name: /Send response|Send and continue/ }).click()
    await expect(phone.getByText(/Submitted/)).toBeVisible()
    expect((await overflow(phone)).scrollWidth).toBeLessThanOrEqual(390)
    await shot(phone, '07-homeowner-submitted')

    await page.bringToFront()
    await expect(page.getByRole('heading', { level: 2, name: HEAT_PUMP_FINDING })).toHaveCount(0, { timeout: 30_000 })
    await shot(page, '07-review-after-homeowner')
    await phone.close()
  })
})

test.describe('layout', () => {
  test('homeowner page at 390×844 has no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/invite/demo-invite')
    await expect(page.getByText('Please take a photo of the place next to the house')).toBeVisible()
    expect((await overflow(page)).scrollWidth).toBeLessThanOrEqual(390)
    await page.locator('input[type="file"]').setInputFiles(PHOTO)
    await expect(page.getByRole('button', { name: /Send response|Send and continue/ })).toBeEnabled()
    // The chosen photo's preview decodes (a revoked object URL leaves a broken image).
    await expect
      .poll(() => page.locator('main img').first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true)
    expect((await overflow(page)).scrollWidth).toBeLessThanOrEqual(390)
    await shot(page, '08-homeowner-390')
  })

  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ] as const) {
    test(`every step at ${width}×${height}: no horizontal overflow, one primary`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      await expect(page.getByRole('link', { name: /Example property/ })).toBeVisible()
      expect((await overflow(page)).scrollWidth, 'sites').toBeLessThanOrEqual(width)
      await shot(page, `sites-${width}`)

      for (const [site, step] of [
        ['site-new', 'collect'],
        ['site-demo', 'analyse'],
        ['site-demo', 'review'],
        ['site-demo', 'checklist'],
        ['site-demo', 'handover'],
      ] as const) {
        await page.goto(`/sites/${site}/${step}`)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        if (step === 'analyse') await page.waitForTimeout(2000) // let the schematic house draw
        else await page.waitForTimeout(300)
        const { scrollWidth, innerWidth } = await overflow(page)
        expect(scrollWidth, `${step} at ${width}`).toBeLessThanOrEqual(innerWidth)
        await expectOnePrimary(page, `${step} at ${width}`)
        await shot(page, `${step}-${width}`)
      }
    })
  }

  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ] as const) {
    test(`review: the actions of every finding clear the footer at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto(`${DEMO}/review`)
      for (let i = 0; i < 7; i++) {
        const actions = page.getByTestId('finding-actions')
        await expect(actions).toBeVisible()
        const space = () =>
          page.evaluate(() => {
            const box = document.querySelector('[data-testid="finding-actions"]')!.getBoundingClientRect()
            return document.querySelector('footer')!.getBoundingClientRect().top - box.bottom
          })
        // 1440×900 shows every card whole. A shorter window may scroll, but never hides the actions.
        if (width === 1440) expect(await space(), `finding ${i + 1} without scrolling`).toBeGreaterThanOrEqual(0)
        await actions.scrollIntoViewIfNeeded()
        expect(await space(), `finding ${i + 1} after scrolling`).toBeGreaterThanOrEqual(0)
        if (i < 6) {
          await nextFinding(page).click()
          await expect(page.getByText(`${i + 2} of 7`, { exact: true })).toBeVisible()
        }
      }
    })
  }
})
