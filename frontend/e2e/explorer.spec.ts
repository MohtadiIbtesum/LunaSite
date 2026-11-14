import { expect, test } from '@playwright/test'

test('persists Explorer mode and simulates the rover challenge', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await page.getByRole('button', { name: 'Explorer', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Keep the rover alive' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Scenario comparison' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Explorer', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Start rover challenge' }).click()
  await expect(page.getByRole('img', { name: /Battery, sunlight/ })).toBeVisible({ timeout: 45000 })
  await expect(page.getByRole('button', { name: 'Save shareable result card' })).toBeVisible({ timeout: 45000 })
})
