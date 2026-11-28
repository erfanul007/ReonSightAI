import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SHOTS = fileURLToPath(new URL('./screenshots/', import.meta.url))
mkdirSync(SHOTS, { recursive: true })

type Box = { id: string; x: number; y: number; w: number; h: number }

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

// At 1440×900 every hotspot (button + "Candidate" label) is guaranteed clear of the others. At 1280×720 the canvas is
// ~30% smaller while the hotspots keep their size, so only the buttons themselves are guaranteed not to touch.
test.describe('3D house hotspots at the default camera', () => {
  for (const [width, height, includeLabels] of [[1440, 900, true], [1280, 720, false]] as const) {
    test(`${includeLabels ? 'buttons and labels' : 'buttons'} never overlap at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/sites/site-demo')
      const canvas = page.locator('canvas')
      const rendered = await canvas.first().waitFor({ timeout: 20_000 }).then(() => true, () => false)
      test.skip(!rendered, '3D unavailable in this browser')
      await expect(page.locator('[data-hotspot]').first()).toBeAttached()
      await page.waitForTimeout(1500) // let the projection bridge place every hotspot

      // Each hotspot's visible footprint: its button plus the "Candidate" label under it.
      const boxes = await page.evaluate((withLabels) =>
        Array.from(document.querySelectorAll<HTMLElement>('[data-hotspot]'))
          .filter((el) => el.style.display !== 'none')
          .map((el) => {
            const labels = withLabels ? Array.from(el.querySelectorAll('span')).filter((s) => s.textContent === 'Candidate') : []
            const parts = [el.querySelector('button'), ...labels]
            const rects = parts.filter(Boolean).map((p) => p!.getBoundingClientRect())
            const x = Math.min(...rects.map((r) => r.left))
            const y = Math.min(...rects.map((r) => r.top))
            return {
              id: el.dataset.hotspot!, x, y,
              w: Math.max(...rects.map((r) => r.right)) - x, h: Math.max(...rects.map((r) => r.bottom)) - y,
            }
          }),
      includeLabels)
      expect(boxes.length).toBeGreaterThanOrEqual(8)
      const clashes: string[] = []
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++)
          if (overlaps(boxes[i], boxes[j])) clashes.push(`${boxes[i].id} × ${boxes[j].id}`)
      await page.screenshot({ path: `${SHOTS}10-hotspots-${width}x${height}.png` })
      expect(clashes, 'overlapping hotspots').toEqual([])
    })
  }
})
