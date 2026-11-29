// T13: the UI_UX §9 demo storyboard on the mock API. Installer at 1440×900, homeowner in a separate 390×844 context.
//
// Path: Lindenweg 7 (site-demo) is pre-analysed and the mock offers "Start" only for an idle or stale run, so the
// drop → start → working step runs on Birkenallee 3 (site-new) with real dataset photos; every later step runs on
// Lindenweg 7, the only site with findings, the asbestos blocker and the homeowner request.
//
// Mock state lives in each context's localStorage (src/api/mock/store.ts), so two contexts share nothing. The test
// plays the server: it copies the mock state installer → homeowner when the invite opens, and homeowner → installer
// after the homeowner sends (the store's own cross-tab path: localStorage + a `storage` event).
import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'

const KEY = 'reonsight-mock:v1'
const PHOTOS = path.resolve(import.meta.dirname, '../public/dataset/Hackathon Images')
const photo = (name: string) => path.join(PHOTOS, name)
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${name}.png`, fullPage: true })

async function pushMockState(from: Page, to: Page) {
  const state = await from.evaluate((key) => localStorage.getItem(key), KEY)
  expect(state).toBeTruthy()
  await to.evaluate(([key, value]) => {
    localStorage.setItem(key, value)
    window.dispatchEvent(new StorageEvent('storage', { key }))
  }, [KEY, state!] as const)
}

test('demo storyboard: visit → why → blocker → SMS → homeowner photo → report', async ({ page, browser }) => {
  const assistant = page.getByRole('region', { name: 'Assistant' })
  const log = assistant.getByRole('log')

  await test.step('1 · home: the question and the sites', async () => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('What did you see today?')
    await expect(page.getByRole('link', { name: /Lindenweg 7/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /Birkenallee 3/ })).toBeVisible()
    await shot(page, '01-home')
  })

  await test.step('2 · drop a visit, start: chat splits, evidence flows, the house renders', async () => {
    await page.getByRole('link', { name: /Birkenallee 3/ }).click()
    await expect(page.getByRole('heading', { name: 'What did you see at Birkenallee 3?' })).toBeVisible()
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('region', { name: 'Drop the visit' }).getByRole('button', { name: /Attach files/ }).click()
    await (await chooser).setFiles([
      photo('Gemini_Generated_Image_1l7ird1l7ird1l7i.jpeg'),
      photo('Gemini_Generated_Image_1q04fs1q04fs1q04.jpeg'),
      photo('Gemini_Generated_Image_299wuk299wuk299w.jpeg'),
    ])
    await expect(log.getByText('Got 3 photos.')).toBeVisible()
    await shot(page, '02a-dropped')

    await assistant.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.locator('main[data-layout="split"]')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Evidence flow' })).toBeVisible()
    await expect(page.getByRole('group', { name: 'House schematic' })).toBeVisible()
    await expect(page.getByText('Schematic · not to scale')).toBeVisible()
    await shot(page, '02b-working')
  })

  await test.step('3 · Lindenweg 7: "Why?" on the meter cabinet shows the trail', async () => {
    await page.goto('/')
    await page.getByRole('link', { name: /Lindenweg 7/ }).click()
    await expect(page.getByRole('region', { name: 'Questions' })).toBeVisible()
    await page.getByRole('button', { name: 'Open the report' }).first().click()
    const attention = page.getByRole('list', { name: 'Needs attention' })
    const meter = attention.getByRole('listitem').filter({ hasText: 'Old cabinet fittings challenge the reuse plan' })
    await meter.getByRole('button', { name: 'Why?' }).click()
    const trail = page.getByRole('region', { name: /^Why: Meter cabinet/ })
    await expect(trail).toBeVisible()
    for (const step of ['seen', 'said', 'decided']) await expect(trail.locator(`li[data-step="${step}"]`)).toBeVisible()
    await shot(page, '03-why-meter')
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(trail).toBeHidden()
    await expect(page.getByTestId('verdict')).toBeVisible() // back on the report it was opened from
    await page.goto('/sites/site-demo')
  })

  const stage = page.getByRole('region', { name: 'Questions' })
  await test.step('4 · the asbestos blocker takes the stage', async () => {
    await expect(stage.getByRole('heading', { name: 'Possible asbestos-containing fibre cement' })).toBeVisible()
    await expect(stage.getByText(/Blocks planning/)).toBeVisible()
    await shot(page, '04-asbestos')
    // Accepting it is the separate test at the end of this file (known app bug).
  })

  await test.step('5 · ask the homeowner: SMS draft in the chat, approve and send', async () => {
    await stage.getByRole('button', { name: 'Ask homeowner' }).click()
    await stage.getByRole('textbox').fill('Do you know what the lower roof sheets are made of, or when they were fitted?')
    await stage.getByRole('button', { name: 'Create request' }).click()
    await expect(stage.getByRole('status')).toContainText('The SMS draft is in the chat')
    await expect(log.getByText('I drafted a text to the homeowner.')).toBeVisible()
    const sms = assistant.getByTestId('sms-card')
    await sms.getByLabel("Homeowner's mobile number").fill('+49 151 12345678')
    await shot(page, '05a-sms-draft')
    await sms.getByRole('button', { name: 'Approve and send' }).click()
    await expect(sms.getByText(/Sent to \*\*\*678/)).toBeVisible()
    await shot(page, '05b-sms-sent')
  })

  const homeownerContext = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const phone = await homeownerContext.newPage()

  await test.step('6 · homeowner: open the invite, tap their house marker, send a photo', async () => {
    const inviteUrl = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').invitation?.url, KEY)
    expect(inviteUrl).toMatch(/\/invite\//)
    await phone.goto('/')
    await pushMockState(page, phone) // the "server" hands the invite's site to the homeowner's device
    await phone.goto(inviteUrl)
    await expect(phone.getByRole('heading', { level: 1 })).toHaveText('Your home, 2 things to add')
    await shot(phone, '06a-homeowner-invite')
    await phone.getByRole('button', { name: 'Photo · To do' }).click()
    const task = phone.getByRole('region', { name: /heat pump could stand/ })
    await expect(task).toBeVisible()
    await task.getByLabel('Open camera').setInputFiles(photo('Gemini_Generated_Image_2ev91n2ev91n2ev9.jpeg'))
    await expect(task.getByRole('img', { name: 'Your photo' })).toBeVisible()
    await task.getByRole('button', { name: 'Send photo' }).click()
    await expect(phone.getByRole('button', { name: 'Photo · Sent' })).toBeVisible()
    await shot(phone, '06b-homeowner-sent')
  })

  await test.step('7 · installer: the homeowner photo ripples into the snapshot', async () => {
    await pushMockState(phone, page)
    await expect(log.getByText(/The homeowner sent a photo\. It now backs/))
      .toBeVisible({ timeout: 15_000 })
    await shot(page, '07-installer-ripple')
  })
  await homeownerContext.close()

  await test.step('8 · report: "Not yet.", Export PDF opens the print view, Export data downloads', async () => {
    await page.goto('/sites/site-demo?view=report')
    await expect(page.getByTestId('verdict')).toHaveText('Not yet.')
    await expect(page.getByText('from the homeowner: 1')).toBeVisible()
    await shot(page, '08a-report')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export data' }).click()
    expect((await download).suggestedFilename()).toBe('site-demo-report.json')
    await page.getByRole('button', { name: 'Export PDF' }).click()
    await expect(page).toHaveURL(/\/sites\/site-demo\/report\/print$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Example property · Lindenweg 7')
    await expect(page.getByTestId('verdict')).toHaveText('Not yet.')
    await shot(page, '08b-print')
  })
})

// Step 4's Accept, on its own page so the journey above can still ask the homeowner about the same blocker.
test('4b · accepting the asbestos blocker records it and it still blocks', async ({ page }) => {
  await page.goto('/sites/site-demo')
  const stage = page.getByRole('region', { name: 'Questions' })
  await expect(stage.getByRole('heading', { name: 'Possible asbestos-containing fibre cement' })).toBeVisible()
  await stage.getByRole('button', { name: 'Accept — still blocks until resolved' }).click()
  await expect(stage.getByRole('status').or(stage.getByRole('alert'))).toBeVisible()
  await shot(page, '04b-accept')
  await expect(stage.getByRole('status')).toContainText('It still blocks planning until it is resolved.')
})
