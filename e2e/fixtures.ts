import { test as base } from '@playwright/test'
import { resetRateLimits } from './auth'

export { expect } from '@playwright/test'

// Every browser shares one IP, and Better Auth limits each auth endpoint per
// IP (/get-session included, 60 a minute). A long run can otherwise exhaust a
// limit and send the signed-in user to sign-in mid-test, so every test starts
// with fresh counters in the disposable database. sign-in.spec.ts still proves
// the limit within a single test.
export const test = base.extend<{ freshRateLimits: void }>({
  freshRateLimits: [
    // Playwright requires a destructured first argument, even when empty.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      await resetRateLimits()
      await use()
    },
    { auto: true }
  ]
})
