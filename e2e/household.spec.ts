import { type BrowserContext, type Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { credentials, signInFresh } from './auth'
import { testDatabase } from './database'
import { capture } from './evidence'

// Recipe Saver is one shared household collection: every invited member sees
// and can archive every recipe. Archiving keeps the row; it is not a delete.
const find = async (page: Page, name: string) => {
  await page.getByRole('searchbox', { name: 'Search recipes' }).fill(name)
  return page.getByRole('cell', { name, exact: true })
}

test('a recipe one member saves is shared with, and archived by, another member', async ({
  page,
  browser,
  baseURL
}, info) => {
  const sql = testDatabase()
  const name = `Household ${Date.now()}`
  let member: BrowserContext | undefined
  try {
    member = await signInFresh(browser, baseURL!, credentials('MEMBER'))
    await page.goto('/')
    await page.getByRole('button', { name: 'Add recipe', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Add a recipe' })
    await dialog.getByLabel('Recipe name').fill(name)
    await dialog.getByRole('radio', { name: 'A cookbook' }).click()
    await dialog.getByLabel('Cookbook title').fill('Household Basics')
    await dialog.getByLabel('Page', { exact: false }).fill('7')
    await dialog.getByRole('button', { name: 'Save recipe' }).click()
    await expect(dialog).not.toBeVisible()

    const other = member.pages()[0]
    await other.goto(baseURL + '/')
    await expect(await find(other, name)).toBeVisible()
    await expect(other.getByText('Household Basics')).toBeVisible()
    await capture(other, info, 'member-sees-shared-recipe')
    await other.getByRole('button', { name: `Options for ${name}` }).click()
    const archived = other.waitForResponse(
      (response) =>
        response.url().includes('recipes.archive') &&
        response.request().method() === 'POST'
    )
    await other.getByRole('menuitem', { name: 'Archive recipe' }).click()
    expect((await archived).ok()).toBe(true)
    await expect(other.getByRole('cell', { name, exact: true })).toHaveCount(0)

    await page.reload()
    await expect(await find(page, name)).toHaveCount(0)
    await expect(
      page.getByRole('heading', { name: 'No recipe by that name.' })
    ).toBeVisible()
    await capture(page, info, 'archived-by-member-gone')
    const rows =
      await sql`SELECT archive FROM recipes WHERE recipe_name = ${name}`
    expect(rows).toEqual([{ archive: true }])
  } finally {
    await member?.close()
    await sql`DELETE FROM recipes WHERE recipe_name = ${name}`
    await sql.end()
  }
})
