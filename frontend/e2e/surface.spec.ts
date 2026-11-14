import { expect, test } from '@playwright/test'

test.use({ launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } })

test('renders the lunar surface and synchronizes time with the sky', async ({ page }) => {
  test.setTimeout(60_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await page.getByText('Stand on the Moon', { exact: true }).click()
  const surface = page.getByRole('region', { name: 'Stand on the Moon' })
  await expect(surface.locator('canvas')).toBeVisible({ timeout: 30_000 })
  await surface.getByLabel('Surface simulation time').press('ArrowRight')
  await expect(page.getByLabel('Simulation time', { exact: true })).toHaveValue('1')
  await surface.getByRole('button', { name: 'Use 2D panorama' }).click()
  await expect(surface.getByText(/2D panorama active/)).toBeVisible()
  expect(errors).toEqual([])
})
