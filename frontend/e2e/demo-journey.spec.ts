import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * T13: the demo storyboard on the mock, start to finish. The installer and the homeowner share one browser
 * context because the mock syncs through localStorage and BroadcastChannel (D17); the homeowner gets a phone-sized page.
 */
const SHOTS = fileURLToPath(new URL('./screenshots/', import.meta.url))
mkdirSync(SHOTS, { recursive: true })
const PHOTO = fileURLToPath(
  new URL('../../data/data_reonic_big_hack/Hackathon Images/Gemini_Generated_Image_qodve7qodve7qodv.jpeg', import.meta.url),
)
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}${name}.png` })
const stage = (page: Page) => page.locator('section[aria-label="What needs you"]').last()

test.describe('demo storyboard on the mock', () => {
  test.describe.configure({ mode: 'serial' })

  let context: BrowserContext
  let page: Page
  const errors: string[] = []

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('/')
    await page.evaluate(async () => {
      localStorage.clear()
      sessionStorage.clear()
      await new Promise<void>((resolve) => {
        const r = indexedDB.deleteDatabase('reonsight-mock-uploads')
        r.onsuccess = r.onerror = r.onblocked = () => resolve()
      })
    })
    await page.reload()
  })

  test.afterAll(async () => {
    await context.close()
  })

  test('1 · home: replaying the visit opens the live workspace', async () => {
    await shot(page, '01-home')
    await page.getByRole('button', { name: /Replay the demo visit/ }).click()
    await expect(page).toHaveURL(/\/sites\/site-demo/)
    await expect(page.getByText('From evidence to answers')).toBeVisible()
    await shot(page, '02-working')
  })

  test('2 · needs you: the three decisions, one at a time, with evidence beside each', async () => {
    await expect(stage(page).getByText('Question 1 of 3')).toBeVisible({ timeout: 60_000 })
    await expect(stage(page).getByRole('heading', { level: 2 })).toContainText(/asbestos/i)
    const box = await stage(page).boundingBox()
    expect(box?.width ?? 0, 'the question stage takes the room it is given').toBeGreaterThan(600)
    await shot(page, '03-question-asbestos')
    await page.getByRole('button', { name: /Book an inspection/ }).click()

    await expect(stage(page).getByText('Question 2 of 3')).toBeVisible()
    await expect(stage(page).getByText('Doesn’t match')).toBeVisible()
    await shot(page, '04-question-meter')
    await page.getByRole('button', { name: /Confirm and plan the check/ }).click()

    await expect(stage(page).getByText('Question 3 of 3')).toBeVisible()
    const fuse = stage(page).getByLabel(/Your answer/).first()
    await fuse.fill('35')
    await shot(page, '05-question-fuse')
    await fuse.press('Enter')
  })

  test('3 · report: the verdict, the house with callouts, and the decided fuse', async () => {
    await expect(page.getByRole('heading', { name: 'Site visit report' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Not yet.')).toBeVisible()
    await expect(page.locator('[data-callout-id]').filter({ hasText: 'House connection box' })).toContainText('35 A')
    await shot(page, '06-report')
  })

  test('4 · assistant: a question gets a cited brief; the SMS draft is approved and sent', async () => {
    await page.getByRole('button', { name: /Ask about this report/ }).click()
    const composer = page.getByRole('textbox', { name: /^Ask about/ })
    await composer.fill('What still blocks planning?')
    await composer.press('Enter')
    await expect(page.getByRole('article', { name: 'Answer' }).last()).toContainText(/required answers? (is|are) still open/, { timeout: 15_000 })
    await shot(page, '07-copilot')

    await page.getByRole('button', { name: 'Draft the text' }).click()
    await expect(page.getByLabel('Message text')).toBeVisible({ timeout: 15_000 })
    await page.getByPlaceholder('+49 151 2345 6789').fill('+49 151 2345 6789')
    await page.getByRole('button', { name: 'Approve and send' }).click()
    await expect(page.getByText('SMS sent to ••• 789')).toBeVisible()
    await shot(page, '08-sms-sent')
    await page.keyboard.press('Escape')
  })

  test('5 · homeowner: the invite on a phone, one photo, no horizontal scroll', async () => {
    const phone = await context.newPage()
    phone.on('pageerror', (e) => errors.push(e.message))
    await phone.setViewportSize({ width: 390, height: 844 })
    await phone.goto('/invite/demo-invite')
    await expect(phone.getByText(/Invited by Clara/)).toBeVisible()
    await shot(phone, '09-homeowner-invite')
    await phone.getByRole('button', { name: 'Start with the photo' }).click()
    await phone.locator('input[type="file"]').first().setInputFiles(PHOTO)
    await expect(phone.getByText('Your photo · not sent yet')).toBeVisible()
    await phone.getByRole('button', { name: 'Send to Clara' }).click()
    await expect(phone.getByRole('heading', { name: 'Sent to Clara' })).toBeVisible({ timeout: 15_000 })
    const { scrollWidth, innerWidth } = await phone.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth)
    await shot(phone, '10-homeowner-sent')
    await phone.close()

    // The installer's open report hears it without a reload: the heat pump photo is no longer waited on.
    await expect(page.getByText('No photo of the heat pump location')).toHaveCount(0, { timeout: 15_000 })
    await shot(page, '10-installer-after-homeowner')
  })

  test('6 · phone: the site opens as the pocket assistant without errors', async () => {
    const phone = await context.newPage()
    phone.on('pageerror', (e) => errors.push(e.message))
    await phone.setViewportSize({ width: 390, height: 844 })
    await phone.goto('/sites/site-demo')
    await expect(phone.getByRole('textbox', { name: 'Message' })).toBeVisible()
    await expect(phone.getByRole('log')).toContainText('Lindenweg 7')
    await phone.waitForTimeout(1000) // let effects settle, so a bad cleanup would surface as a page error
    await shot(phone, '11-phone-pocket')
    await phone.close()
  })

  test('7 · print: the A4 report renders', async () => {
    await page.goto('/sites/site-demo/report/print')
    await expect(page.getByText(/site visit report/i).first()).toBeVisible()
    await shot(page, '12-print')
    expect(errors, 'no uncaught page errors on the whole journey').toEqual([])
  })
})
