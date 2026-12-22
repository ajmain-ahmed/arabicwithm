import { expect, test } from '@playwright/test'

test('mobile library renders one responsive catalogue and omits search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/books')
  const library = page.getByRole('region', { name: 'All Books', exact: true })
  await expect(library).toBeVisible()
  await expect(library.locator('a')).toHaveCount(6)
  await expect(page.locator('[data-mobile-read-sections]')).toHaveCount(0)
  await expect(library.locator('img').first()).toHaveAttribute('srcset', /(?:-640\.webp|w=640) 640w/)
  const search = await page.getByRole('textbox', { name: 'Search books' }).boundingBox()
  const modeControl = page.getByRole('group', { name: 'Library mode' })
  const mode = await modeControl.boundingBox()
  const filters = await page.getByRole('button', { name: 'Filters', exact: true }).boundingBox()
  expect(mode!.width).toBeLessThan(90)
  expect(search!.x + search!.width).toBeLessThanOrEqual(mode!.x)
  expect(mode!.x + mode!.width).toBeLessThanOrEqual(filters!.x)
  expect(Math.abs(search!.y + search!.height / 2 - (mode!.y + mode!.height / 2))).toBeLessThan(1)
  await expect(modeControl.getByRole('button', { name: 'Read', exact: true }).locator('svg')).toBeVisible()
  await expect(modeControl.getByRole('button', { name: 'Listen', exact: true }).locator('svg')).toBeVisible()
  await modeControl.getByRole('button', { name: 'Listen', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Audiobook library', exact: true })).toBeVisible()
  await modeControl.getByRole('button', { name: 'Read', exact: true }).click()
  await expect(library).toBeVisible()

  await page.goto('/')
  await page.getByRole('button', { name: 'Open menu', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toHaveCount(0)

  await page.goto('/explore')
  await expect(page.getByRole('heading', { name: 'Explore Arabic', exact: true })).toHaveCount(1)
})

test('desktop navigation omits unified search', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Search ArabicWithM', exact: true })).toHaveCount(0)
})
