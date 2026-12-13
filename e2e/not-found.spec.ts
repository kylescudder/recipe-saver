import { test, expect } from '@playwright/test'

// An unknown address answers 404 with the recipe book's own page, and its link
// leads back to the recipe index.
test('an unknown page answers 404 and links back to the recipes', async ({
  page
}, info) => {
  const response = await page.goto('/no-such-page')
  expect(response?.status()).toBe(404)
  await expect(
    page.getByRole('heading', { name: 'A missing page.' })
  ).toBeVisible()
  await page.screenshot({
    path: info.outputPath('not-found.png'),
    fullPage: true
  })
  await page.getByRole('link', { name: 'Return to your recipes' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(
    page.getByRole('heading', { name: 'Your recipe index' })
  ).toBeVisible()
})
