import { expect, test } from '@playwright/test'

test.describe('promise ledger in demo replay', () => {
  test('from the visit to the consultant’s own words and a safe homeowner request', async ({ page }) => {
    await page.goto('/sites/site-demo/review')
    await page.getByRole('link', { name: /Said on site/ }).click()
    await expect(page).toHaveURL(/\/sites\/site-demo\/promises$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('4 promised photos are not in the visit.')

    // a pin on the visit timeline jumps to its card (pins can sit close together, so use the keyboard)
    await page.getByRole('button', { name: /Outdoor unit location with surroundings, Not in the visit/ }).press('Enter')
    const card = page.getByRole('listitem', { name: 'Outdoor unit location with surroundings' })
    await expect(card).toHaveAttribute('data-current', 'true')
    await expect(card.locator('blockquote')).toContainText('with a bit of the surroundings')

    await card.getByRole('button', { name: 'Ask the homeowner' }).click()
    await expect(card.getByText('Asked the homeowner')).toBeVisible()
    await expect(page.getByText('1 ESY 1161 8429 07', { exact: true })).toBeVisible()
  })

  for (const [w, h] of [[390, 844], [1280, 720]]) {
    test(`no horizontal overflow at ${w}×${h}, one sun-yellow primary`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h })
      await page.goto('/sites/site-demo/promises')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
      await expect(page.locator('button.rs-btn:not(.rs-btn--quiet)')).toHaveCount(1)
    })
  }
})
