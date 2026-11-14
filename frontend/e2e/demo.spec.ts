import { expect, test } from '@playwright/test'

test('runs all demo stops without external requests', async ({ page }) => {
  test.setTimeout(90_000)
  await page.route(/https?:\/\/(?!127\.0\.0\.1:8010)/, route => route.abort())
  await page.goto('/')
  await page.getByRole('button', { name: 'Demo', exact: true }).click()
  const tour = page.getByRole('complementary', { name: 'Demo walkthrough' })
  await expect(tour.getByText('Where can we land?', { exact: true })).toBeVisible()
  await tour.getByRole('button', { name: 'Pause', exact: true }).click()
  for (let i = 0; i < 4; i++) await tour.getByRole('button', { name: 'Skip to next' }).click()
  await expect(page.frameLocator('#demo-replay iframe').getByRole('heading', { name: 'Mission Replay' })).toBeVisible()
  await expect(page.frameLocator('#demo-replay iframe').getByText(/What LunaSite would have told planners/)).toBeVisible({ timeout: 25_000 })
  await tour.getByLabel('Kiosk loop').check()
  await tour.getByRole('button', { name: 'Restart' }).click()
  await expect(tour.getByText('Where can we land?', { exact: true })).toBeVisible()
})
