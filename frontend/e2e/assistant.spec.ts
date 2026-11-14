import { expect, test } from '@playwright/test'

test('answers a delay question with offline computed result cards', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/?mode=planner')
  await page.getByRole('button', { name: 'Try a launch delay' }).click()
  await page.getByRole('button', { name: 'Ask planner' }).click()
  await expect(page.getByText('Nominal · Selected coordinates')).toBeVisible({ timeout: 30000 })
  await expect(page.getByText('Shifted · Selected coordinates')).toBeVisible()
  await expect(page.getByText(/2028-08-15 00:00 UTC/)).toBeVisible()
})
