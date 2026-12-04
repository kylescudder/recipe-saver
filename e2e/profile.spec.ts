import { test, expect } from '@playwright/test'
import { credentials, signInFresh } from './auth'

test('a profile name change is validated and persists after reload', async ({
  browser,
  baseURL
}) => {
  // The member account, so the main user's name stays as seeded.
  const context = await signInFresh(browser, baseURL!, credentials('MEMBER'))
  try {
    const page = context.pages()[0]
    await page.goto(baseURL + '/profile')
    await expect(
      page.getByRole('heading', { name: 'Your profile.' })
    ).toBeVisible()
    const name = page.getByLabel('Display name', { exact: true })
    const save = page.getByRole('button', { name: 'Save changes' })
    await expect(name).toHaveValue('E2E Tester')
    await name.fill('   ')
    await save.click()
    await expect(page.getByText('This field is required')).toBeVisible()
    await page.reload()
    await expect(name).toHaveValue('E2E Tester')

    const updated = `Household cook ${Date.now()}`
    await name.fill(updated)
    await save.click()
    await expect(page.getByText('Profile updated successfully')).toBeVisible()
    await page.reload()
    await expect(name).toHaveValue(updated)
  } finally {
    await context.close()
  }
})
