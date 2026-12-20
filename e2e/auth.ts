import {
  expect,
  type Browser,
  type BrowserContext,
  type Page
} from '@playwright/test'
import { testDatabase } from './database'

export function credentials(prefix: 'MEMBER' | 'REVOCABLE') {
  const email = process.env[`E2E_${prefix}_USERNAME`]
  const password = process.env[`E2E_${prefix}_PASSWORD`]
  if (!email || !password)
    throw new Error(
      `E2E_${prefix}_USERNAME and E2E_${prefix}_PASSWORD are required; run bun run test:e2e.`
    )
  return { email, password }
}

// Every browser shares one IP, and Better Auth allows 5 password sign-ins per
// minute per IP. Each test starts with fresh counters (fixtures.ts), and tests
// that sign in more than once reset them again; sign-in.spec.ts checks that
// the limit still works.
export async function resetRateLimits() {
  const sql = testDatabase()
  try {
    await sql`DELETE FROM auth_rate_limit`
  } finally {
    await sql.end()
  }
}

// Submits the real sign-in form. If anything fails, the fields are cleared
// first, so a failure snapshot never contains the throwaway credentials.
export async function submitSignIn(
  page: Page,
  { email, password }: { email: string; password: string },
  then: () => Promise<unknown> = () =>
    page.waitForURL((url) => !url.pathname.includes('sign-in'), {
      timeout: 30000
    })
) {
  try {
    await page.locator('#email').fill(email)
    await page.locator('#password').fill(password)
    await page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await then()
  } catch (error) {
    if (page.url().includes('sign-in'))
      await Promise.all([
        page.locator('#email').fill('', { timeout: 1000 }),
        page.locator('#password').fill('', { timeout: 1000 })
      ]).catch(() => {})
    throw error
  }
}

// Signs a seeded, invited user in through the real sign-in page in a fresh
// browser context. Tracing is off in playwright.config.ts and nothing here
// takes a screenshot, so credentials never enter test artifacts.
export async function signInFresh(
  browser: Browser,
  baseURL: string,
  user: { email: string; password: string },
  path = '/'
): Promise<BrowserContext> {
  await resetRateLimits()
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] }
  })
  const page = await context.newPage()
  await page.goto(baseURL + path)
  await page.waitForURL(/sign-in/)
  await expect(page.locator('#email')).toBeEditable()
  await submitSignIn(page, user)
  return context
}

export const sessionCookie = async (context: BrowserContext) =>
  (await context.cookies()).find((cookie) =>
    cookie.name.endsWith('session_token')
  )
