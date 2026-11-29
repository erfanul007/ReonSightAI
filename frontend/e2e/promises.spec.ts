import { expect, test } from '@playwright/test'

test.describe('promise ledger in demo replay', () => {
  test('from the visit to the consultant’s own words and a safe homeowner request', async ({ page }) => {
    await page.goto('/sites/site-demo')
    await page.getByRole('link', { name: /Said on site/ }).click()
    await expect(page).toHaveURL(/\/sites\/site-demo\/promises$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('4 promised photos are not in the visit.')

    // the heat pump spot was already asked for by the assistant: the ledger shows that request, not a second one
    const outdoor = page.getByRole('listitem', { name: 'Outdoor unit location with surroundings' })
    await expect(outdoor.getByText('Asked the homeowner')).toBeVisible()

    // a pin on the visit timeline jumps to its card (pins can sit close together, so use the keyboard)
    await page.getByRole('button', { name: /Feed-in reading 2\.8\.0, Not in the visit/ }).press('Enter')
    const card = page.getByRole('listitem', { name: 'Feed-in reading 2.8.0' })
    await expect(card).toHaveAttribute('data-current', 'true')
    await card.getByRole('button', { name: 'Ask the homeowner' }).click()
    await expect(card.getByText('Asked the homeowner')).toBeVisible()
    await expect(page.getByText('1 ESY 1161 8429 07', { exact: true })).toBeVisible()

    // the request reaches the homeowner's phone
    const phone = await page.context().newPage()
    await phone.setViewportSize({ width: 390, height: 844 })
    await phone.goto('/invite/demo-invite')
    await expect(phone.getByText(/2\.8\.0/).first()).toBeVisible()
    await phone.close()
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
