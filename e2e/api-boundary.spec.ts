import { request as playwrightRequest } from '@playwright/test'
import { test, expect } from './fixtures'
import { testDatabase } from './database'

// The recipe procedures on the production server, called directly: the UI
// validates first, so these are the only way to prove the server enforces
// its own rules.
const valid = {
  _id: '',
  recipeName: 'API boundary',
  recipeLink: 'https://example.com/api-boundary',
  recipeBook: '',
  recipePageNo: '',
  archive: false
}
const count = async (sql: ReturnType<typeof testDatabase>) =>
  Number((await sql`SELECT count(*)::int AS n FROM recipes`)[0].n)

test('signed-out calls to every recipe procedure are refused and change nothing', async ({
  baseURL
}) => {
  const sql = testDatabase()
  const anonymous = await playwrightRequest.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] }
  })
  try {
    const [{ id: existing }] = await sql`INSERT INTO recipes
      (id, recipe_name, recipe_link, archive)
      VALUES ('e2e-api-existing', 'API existing', 'https://example.com/x', false)
      ON CONFLICT (id) DO UPDATE SET archive = false RETURNING id`
    const before = await count(sql)
    const list = await anonymous.get('/api/trpc/recipes.list')
    expect(list.status()).toBe(401)
    expect(await list.text()).not.toContain('API existing')
    expect(
      (await anonymous.post('/api/trpc/recipes.save', { data: valid })).status()
    ).toBe(401)
    expect(
      (
        await anonymous.post('/api/trpc/recipes.save', {
          data: { ...valid, _id: existing, recipeName: 'Overwritten' }
        })
      ).status()
    ).toBe(401)
    expect(
      (
        await anonymous.post('/api/trpc/recipes.archive', {
          data: JSON.stringify(existing),
          headers: { 'content-type': 'application/json' }
        })
      ).status()
    ).toBe(401)
    expect(await count(sql)).toBe(before)
    const [row] =
      await sql`SELECT recipe_name, archive FROM recipes WHERE id = ${existing}`
    expect(row).toEqual({ recipe_name: 'API existing', archive: false })
  } finally {
    await anonymous.dispose()
    await sql`DELETE FROM recipes WHERE id = 'e2e-api-existing'`
    await sql.end()
  }
})

test('the server rejects invalid recipes from a signed-in user and stores nothing', async ({
  request
}) => {
  const sql = testDatabase()
  try {
    const before = await count(sql)
    for (const invalid of [
      { ...valid, recipeName: '   ' },
      { ...valid, recipeLink: 'javascript:alert(1)' },
      { ...valid, recipeBook: 'Both sources' },
      { ...valid, recipeLink: '' },
      { ...valid, recipeName: 'x'.repeat(301) }
    ]) {
      const response = await request.post('/api/trpc/recipes.save', {
        data: invalid
      })
      expect(response.status(), JSON.stringify(invalid)).toBe(400)
    }
    const missing = await request.post('/api/trpc/recipes.archive', {
      data: JSON.stringify('e2e-no-such-recipe'),
      headers: { 'content-type': 'application/json' }
    })
    expect(missing.status()).toBe(404)
    expect(await count(sql)).toBe(before)
    // The same session can still save a valid recipe, so the 400s above are
    // validation and not a broken session.
    const saved = await request.post('/api/trpc/recipes.save', {
      data: { ...valid, recipeName: 'API boundary valid' }
    })
    expect(saved.status()).toBe(200)
    expect(await count(sql)).toBe(before + 1)
  } finally {
    await sql`DELETE FROM recipes WHERE recipe_name = 'API boundary valid'`
    await sql.end()
  }
})
