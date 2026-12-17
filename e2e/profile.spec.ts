import { type BrowserContext } from '@playwright/test'
import { test, expect } from './fixtures'
import { credentials, signInFresh } from './auth'
import { testDatabase } from './database'
import { capture } from './evidence'

// Signs in first and then opens /profile: signing in with redirectTo=/profile
// currently lands back on sign-in (see session.spec.ts).
test('a profile name change is validated and persists after reload', async ({
  browser,
  baseURL
}, info) => {
  // The member account, so the main user's name stays as seeded.
  const { email } = credentials('MEMBER')
  const sql = testDatabase()
  let original: string | undefined
  let context: BrowserContext | undefined
  try {
    ;[{ name: original }] =
      await sql`SELECT name FROM auth_user WHERE email = ${email}`
    context = await signInFresh(browser, baseURL!, credentials('MEMBER'))
    const page = context.pages()[0]
    await page.goto(baseURL + '/profile')
    await expect(
      page.getByRole('heading', { name: 'Your profile.' })
    ).toBeVisible()
    const name = page.getByLabel('Display name', { exact: true })
    const save = page.getByRole('button', { name: 'Save changes' })
    await expect(name).toHaveValue(original!)
    await name.fill('   ')
    await save.click()
    await expect(page.getByText('This field is required')).toBeVisible()
    await capture(page, info, 'blank-name-rejected')
    await page.reload()
    await expect(name).toHaveValue(original!)

    const updated = `Household cook ${Date.now()}`
    await name.fill(updated)
    await save.click()
    await expect(page.getByText('Profile updated successfully')).toBeVisible()
    await capture(page, info, 'name-updated')
    await page.reload()
    await expect(name).toHaveValue(updated)
    const [stored] =
      await sql`SELECT name FROM auth_user WHERE email = ${email}`
    expect(stored.name).toBe(updated)
  } finally {
    await context?.close()
    if (original !== undefined)
      await sql`UPDATE auth_user SET name = ${original} WHERE email = ${email}`
    await sql.end()
  }
})
