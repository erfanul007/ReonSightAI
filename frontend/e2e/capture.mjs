// Visual check: screenshots every decided ui-ux board and the matching app screens side by side.
// Usage (from frontend/): node e2e/capture.mjs <outDir> [appBase=http://localhost:5310] [only=substring]
import { chromium } from '@playwright/test'
import { readdirSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const [out = 'e2e/screenshots/visual', base = 'http://localhost:5310', only = ''] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../ui-ux')
const boards = [...readdirSync(root + '/canvas').map((f) => 'canvas/' + f), 'design-system/reonsight.html']
const browser = await chromium.launch()
const want = (name) => !only || name.includes(only)

for (const b of boards.filter(want)) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await p.goto('file://' + root + '/' + b); await p.waitForTimeout(1200)
  await p.screenshot({ path: `${out}/board-${b.split('/').pop().replace('.html', '')}.png`, fullPage: true })
  await p.close()
}

const shots = [
  ['app-home', '/'],
  ['app-start', '/sites/site-new'],
  ['app-needs-you', '/sites/site-demo'],
  ['app-report', '/sites/site-demo?view=report'],
  ['app-print', '/sites/site-demo/report/print'],
]
for (const [name, path] of shots.filter(([n]) => want(n))) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await p.goto(base + path); await p.waitForTimeout(1800)
  await p.screenshot({ path: `${out}/${name}.png`, fullPage: true })
  if (name === 'app-report') {
    await p.getByRole('button', { name: 'Why?' }).first().click(); await p.waitForTimeout(1200)
    await p.screenshot({ path: `${out}/app-why.png` })
  }
  if (name === 'app-needs-you') {
    const box = p.getByRole('textbox').first(); await box.fill('What blocks planning?'); await box.press('Enter')
    await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/app-copilot.png` })
  }
  await p.close()
}
if (want('app-phone')) {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await p.goto(base + '/sites/site-demo'); await p.waitForTimeout(1800)
  await p.screenshot({ path: `${out}/app-phone.png`, fullPage: true }); await p.close()
}
await browser.close()
console.log('captured into', out)
