import { test, expect } from '@playwright/test'
import sharp from 'sharp'

// The profile photo is decoded and re-encoded on the server with sharp, then
// served back privately. A readable photo must replace the avatar as a 256px
// JPEG. A photo sharp cannot read must be refused and leave that avatar alone.
const photo = () =>
  sharp({
    create: { width: 640, height: 480, channels: 3, background: '#b5582f' }
  })
    .jpeg()
    .toBuffer()

test('a profile photo is re-encoded to 256px and an unreadable one is refused', async ({
  page,
  baseURL
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/profile')
  await expect(
    page.getByRole('heading', { name: 'Your profile.' })
  ).toBeVisible()

  const uploaded = page.waitForResponse(
    (response) =>
      response.url().includes('/api/profile/avatar') &&
      response.request().method() === 'PUT'
  )
  await page.locator('input[type="file"]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await photo()
  })
  expect((await uploaded).status()).toBe(200)
  await expect(page.getByText('Avatar changed successfully')).toBeVisible()

  const stored = await page.request.get('/api/profile/avatar')
  expect(stored.status()).toBe(200)
  expect(stored.headers()['content-type']).toBe('image/jpeg')
  const storedBytes = await stored.body()
  const metadata = await sharp(storedBytes).metadata()
  expect([metadata.format, metadata.width, metadata.height]).toEqual([
    'jpeg',
    256,
    256
  ])

  // JPEG signature, then bytes sharp cannot decode.
  const unreadable = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff]),
    Buffer.from('not really a picture')
  ])
  const refused = await page.request.put('/api/profile/avatar', {
    // The endpoint refuses unsafe requests whose Origin is not the app's.
    headers: { 'content-type': 'image/jpeg', origin: new URL(baseURL!).origin },
    data: unreadable
  })
  expect(refused.status()).toBe(400)
  expect(await refused.json()).toEqual({
    error:
      'This photo could not be read. Choose a different JPEG, PNG or WebP image.'
  })

  const unchanged = await page.request.get('/api/profile/avatar')
  expect(Buffer.compare(await unchanged.body(), storedBytes)).toBe(0)
  expect(errors).toEqual([])
})
