import type { Page, TestInfo } from '@playwright/test'

// Saves and attaches a screenshot of a state a test has just asserted, for PR
// evidence and failure triage. Call it only after the sign-in form has been
// submitted or cleared; password fields render masked regardless.
// Viewport only: a full-page screenshot briefly resizes the page, which can
// swap the add-recipe dialog for its mobile drawer and clear the form mid-test.
export async function capture(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(`${name}.png`)
  await page.screenshot({ path })
  await info.attach(name, { path, contentType: 'image/png' })
}
