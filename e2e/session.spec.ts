import { type BrowserContext, type Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { randomUUID } from 'node:crypto'
import {
  credentials,
  resetRateLimits,
  sessionCookie,
  signInFresh,
  submitSignIn
} from './auth'
import { testDatabase } from './database'
import { capture } from './evidence'

// These journeys sign the E2E_REVOCABLE user in through the real sign-in page
// in their own browser contexts, then expire, tamper with or revoke that
// session. The shared signed-in state used by other specs is never touched.
const user = () => credentials('REVOCABLE')
const indexHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Your recipe index' })
const recipeTable = (page: Page) =>
  page.getByRole('table', { name: 'Saved recipes' })
const listStatus = async (page: Page, baseURL: string) =>
  (await page.request.get(baseURL + '/api/trpc/recipes.list')).status()

test('a signed-in session survives a reload and a new browser window', async ({
  browser,
  baseURL
}, info) => {
  const context = await signInFresh(browser, baseURL!, user())
  try {
    const page = context.pages()[0]
    await expect(recipeTable(page)).toBeVisible()
    await page.reload()
    await expect(recipeTable(page)).toBeVisible()
    const reopened = await browser.newContext({
      storageState: await context.storageState()
    })
    try {
      const again = await reopened.newPage()
      await again.goto(baseURL + '/recipes')
      await expect(recipeTable(again)).toBeVisible()
      await capture(again, info, 'reopened-window-signed-in')
      await expect(again).not.toHaveURL(/sign-in/)
    } finally {
      await reopened.close()
    }
  } finally {
    await context.close()
  }
})

test('signing out ends the session on the server and closes the recipe index', async ({
  browser,
  baseURL
}, info) => {
  const context = await signInFresh(browser, baseURL!, user())
  try {
    const page = context.pages()[0]
    const cookie = await sessionCookie(context)
    expect(cookie).toBeTruthy()
    await expect(recipeTable(page)).toBeVisible()
    await page.goto(baseURL + '/profile')
    await expect(
      page.getByRole('heading', { name: 'Your profile.' })
    ).toBeVisible()
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(page).toHaveURL(/sign-in/)
    await expect(
      page.getByRole('heading', { name: 'Open your recipe book.' })
    ).toBeVisible()
    expect(await sessionCookie(context)).toBeUndefined()
    // The old cookie is dead on the server too, not just cleared in the browser.
    const replayed = await page.request.get(
      baseURL + '/api/trpc/recipes.list',
      { headers: { cookie: `${cookie!.name}=${cookie!.value}` } }
    )
    expect(replayed.status()).toBe(401)
    // Back goes through the profile page to the index; neither may reopen.
    await page.goBack()
    await expect(page).toHaveURL(/sign-in/)
    await page.goBack()
    await expect(page).toHaveURL(/sign-in/)
    await expect(recipeTable(page)).not.toBeVisible()
    await page.goto(baseURL + '/recipes')
    await expect(page).toHaveURL(/sign-in/)
    await expect(recipeTable(page)).not.toBeVisible()
    await capture(page, info, 'signed-out-back-and-recipes')
  } finally {
    await context.close()
  }
})

test('an expired session sends the user back to sign-in', async ({
  browser,
  baseURL
}, info) => {
  const sql = testDatabase()
  let context: BrowserContext | undefined
  try {
    context = await signInFresh(browser, baseURL!, user())
    const page = context.pages()[0]
    await expect(recipeTable(page)).toBeVisible()
    const expired = await sql`UPDATE auth_session
      SET expires_at = now() - interval '1 minute'
      WHERE user_id = (SELECT id FROM auth_user WHERE email = ${user().email})
      RETURNING id`
    expect(expired.length).toBeGreaterThan(0)
    expect(await listStatus(page, baseURL!)).toBe(401)
    await page.reload()
    await expect(page).toHaveURL(/sign-in/)
    await expect(recipeTable(page)).not.toBeVisible()
    await capture(page, info, 'expired-session-sign-in')
  } finally {
    await context?.close()
    await sql`DELETE FROM auth_session
      WHERE user_id = (SELECT id FROM auth_user WHERE email = ${user().email})`
    await sql.end()
  }
})

test('a tampered session cookie is refused', async ({
  browser,
  baseURL
}, info) => {
  const context = await signInFresh(browser, baseURL!, user())
  try {
    const page = context.pages()[0]
    await expect(recipeTable(page)).toBeVisible()
    const cookie = (await sessionCookie(context))!
    await context.clearCookies()
    await context.addCookies([
      { ...cookie, value: randomUUID().replaceAll('-', '') + '.forged' }
    ])
    expect(await listStatus(page, baseURL!)).toBe(401)
    await page.reload()
    await expect(page).toHaveURL(/sign-in/)
    await expect(recipeTable(page)).not.toBeVisible()
    await capture(page, info, 'tampered-cookie-sign-in')
  } finally {
    await context.close()
  }
})

// Removing an address from AUTH_ALLOWED_EMAILS takes effect on the next
// request. Changing the account's address to one off the list is the same
// check without restarting the server. The app then signs the session out and
// returns to sign-in, which refuses the address; no recipe leaks on the way.
test('removing access from a signed-in user signs them out', async ({
  browser,
  baseURL
}, info) => {
  const sql = testDatabase()
  const { email } = user()
  let id: string | undefined
  let context: BrowserContext | undefined
  try {
    ;[{ id }] = await sql`SELECT id FROM auth_user WHERE email = ${email}`
    context = await signInFresh(browser, baseURL!, user())
    const page = context.pages()[0]
    await expect(recipeTable(page)).toBeVisible()
    // Earlier journeys leave this user's other sessions; follow this one.
    const [{ id: sessionId }] = await sql`SELECT id FROM auth_session
      WHERE user_id = ${id!} ORDER BY created_at DESC LIMIT 1`
    await sql`UPDATE auth_user SET email = ${`removed-${randomUUID()}@example.test`}
      WHERE id = ${id!}`
    expect(await listStatus(page, baseURL!)).toBe(401)
    const save = await page.request.post(baseURL + '/api/trpc/recipes.save', {
      data: {
        _id: '',
        recipeName: 'Revoked write',
        recipeLink: 'https://example.com/revoked',
        recipeBook: '',
        recipePageNo: '',
        archive: false
      }
    })
    expect(save.status()).toBe(401)
    const listed = page.waitForResponse((response) =>
      response.url().includes('/api/trpc/recipes.list')
    )
    await page.reload()
    expect((await listed).status()).toBe(401)
    await page.waitForURL(/\/auth\/sign-in/)
    await expect(page.locator('#email')).toBeEditable()
    await expect(recipeTable(page)).not.toBeVisible()
    await expect.poll(() => sessionCookie(context!)).toBeUndefined()
    expect(
      await sql`SELECT 1 FROM auth_session WHERE id = ${sessionId}`
    ).toHaveLength(0)
    await capture(page, info, 'access-removed-signed-out')
    expect(
      (await sql`SELECT 1 FROM recipes WHERE recipe_name = 'Revoked write'`)
        .length
    ).toBe(0)
  } finally {
    // Restore the account before closing the browser, so a timed-out run
    // cannot leave it refused for the tests after it.
    if (id) {
      await sql`UPDATE auth_user SET email = ${email} WHERE id = ${id}`
      await sql`DELETE FROM auth_session WHERE user_id = ${id}`
    }
    await sql.end()
    await context?.close()
  }
})

// Signing in from /profile returns to the profile, not to sign-in again: the
// page used to act on a stale signed-out session and bounce. The off-site case
// must stay on this origin.
test('sign-in returns to the page that was asked for, and only on this site', async ({
  browser,
  baseURL
}, info) => {
  const origin = new URL(baseURL!).origin
  const context = await signInFresh(browser, baseURL!, user(), '/profile')
  try {
    const page = context.pages()[0]
    await expect(page.getByLabel('Display name', { exact: true })).toBeVisible()
    await expect(page).toHaveURL(origin + '/profile')
    await capture(page, info, 'redirected-to-profile')
  } finally {
    await context.close()
  }
  await resetRateLimits()
  const offsite = await browser.newContext({
    storageState: { cookies: [], origins: [] }
  })
  try {
    const page = await offsite.newPage()
    await page.goto(
      baseURL +
        '/auth/sign-in?redirectTo=' +
        encodeURIComponent('https://attacker.example/steal')
    )
    await submitSignIn(page, user())
    expect(new URL(page.url()).origin).toBe(origin)
    await expect(indexHeading(page)).toBeVisible()
    await capture(page, info, 'offsite-redirect-stays-home')
  } finally {
    await offsite.close()
  }
})
