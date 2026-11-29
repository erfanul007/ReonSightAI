// Prints the static deck's ?print view (every slide, fully revealed, no motion) to the PDF the download button serves. Run by `make pitch`.
import { chromium } from '@playwright/test'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(new URL('../../docs/pitch/index.html?print', import.meta.url).href, { waitUntil: 'load' })
await page.evaluate(() => document.fonts.ready)
const slides = await page.locator('main > section').count()
if (!slides) throw new Error('the print view rendered no slides')
await page.pdf({ path: new URL('../public/deck/ReonSight-pitch.pdf', import.meta.url).pathname, width: '1280px', height: '720px', printBackground: true })
await browser.close()
console.log(`ReonSight-pitch.pdf: ${slides} slides`)
