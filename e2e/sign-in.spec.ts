import { test, expect } from '@playwright/test'
import { resetSignInRateLimit, sessionCookie, submitSignIn } from './auth'
import { capture } from './evidence'

test.beforeEach(resetSignInRateLimit)

// Sign-in is served by Better Auth. A rejected password must not start a
// session: the signed-out user stays on the sign-in page and the recipe index
// stays unreachable.
test('a wrong password is rejected and does not open the recipe index', async ({
  browser,
  baseURL
}, info) => {
  const email = process.env.E2E_USERNAME
  if (!email) throw new Error('E2E_USERNAME is required')
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] }
  })
  const page = await context.newPage()
  await page.goto(baseURL + '/sign-in')
  await page.locator('#email').fill(email)
  await page.locator('#password').fill('not-the-password-' + Date.now())
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(
    'Invalid email or password'
  )
  await expect(page).toHaveURL(/sign-in/)
  expect(await sessionCookie(context)).toBeUndefined()
  await expect(
    page.getByRole('heading', { name: 'Your recipe index' })
  ).not.toBeVisible()
  await capture(page, info, 'wrong-password-rejected')
  await page.goto(baseURL + '/recipes')
  await expect(page).toHaveURL(/sign-in/)
  await context.close()
})

// A verified account whose address is not on the allowlist (as after access is
// removed) is refused even with the right password, and gets no session.
test('an address that is no longer invited cannot sign in, even with the right password', async ({
  browser,
  baseURL
}, info) => {
  const email = process.env.E2E_OUTSIDER_USERNAME
  const password = process.env.E2E_OUTSIDER_PASSWORD
  if (!email || !password)
    throw new Error(
      'E2E_OUTSIDER_USERNAME and E2E_OUTSIDER_PASSWORD are required'
    )
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] }
  })
  try {
    const page = await context.newPage()
    await page.goto(baseURL + '/sign-in')
    await page.locator('#email').fill(email)
    await page.locator('#password').fill(password)
    await page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(
      page.getByText('This account does not have access.')
    ).toBeVisible()
    await expect(page).toHaveURL(/sign-in/)
    await expect(
      page.getByRole('heading', { name: 'Your recipe index' })
    ).not.toBeVisible()
    expect(
      (await context.cookies()).some((c) => c.name.includes('session_token'))
    ).toBe(false)
    expect(
      (await page.request.get(baseURL + '/api/trpc/recipes.list')).status()
    ).toBe(401)
    await page.screenshot({
      path: info.outputPath('former-member-refused.png'),
      fullPage: true
    })
    await page.goto(baseURL + '/recipes')
    await expect(page).toHaveURL(/sign-in/)
  } finally {
    await context.close()
  }
})

// Password sign-in is limited to 5 attempts a minute per client IP. Once the
// limit is reached even the right password is refused until it resets.
test('repeated wrong passwords are throttled, even before the right one', async ({
  browser,
  baseURL
}, info) => {
  const email = process.env.E2E_USERNAME
  const password = process.env.E2E_PASSWORD
  if (!email || !password)
    throw new Error('E2E_USERNAME and E2E_PASSWORD are required')
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] }
  })
  try {
    const page = await context.newPage()
    await page.goto(baseURL + '/sign-in')
    const alert = page.getByRole('alert')
    for (let attempt = 1; attempt <= 5; attempt++) {
      await submitSignIn(
        page,
        { email, password: `wrong-password-${attempt}-${Date.now()}` },
        () => expect(alert).toContainText('Invalid email or password')
      )
      await page.reload()
    }
    await submitSignIn(page, { email, password }, () =>
      expect(alert).toContainText('Too many requests')
    )
    await expect(page).toHaveURL(/sign-in/)
    expect(await sessionCookie(context)).toBeUndefined()
    // The password field renders masked; it is cleared after the capture.
    await capture(page, info, 'sign-in-throttled')
    await page.locator('#password').fill('')
  } finally {
    await context.close()
    await resetSignInRateLimit()
  }
})
