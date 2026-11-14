import { expect, test } from '@playwright/test'

test('opens the polar grid, changes layers and pins a real tile cell', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('/')
  await page.getByText('Explore the feasibility map', { exact: true }).click()
  const grid = page.getByRole('group', { name: 'Feasibility grid' })
  const cells = grid.getByRole('button')
  await expect(cells.first()).toBeVisible({ timeout: 120_000 })
  await page.getByLabel('Map layer').selectOption('earth')
  await page.getByLabel('Metrics window').selectOption('48')
  await expect(page.locator('.map-legend').getByText('48 h', { exact: true })).toBeVisible()
  await cells.nth(Math.floor(await cells.count() / 2)).click()
  await page.getByRole('button', { name: 'Pin cell', exact: true }).click()
  await expect(page.getByRole('table').getByRole('rowheader').filter({ hasText: 'Grid' })).toBeVisible()
  await page.getByRole('button', { name: 'Open detail tile' }).click()
  await expect(page.getByText(/1 km detail tile/)).toBeVisible({ timeout: 120_000 })
  await expect(cells).toHaveCount(64)
})
