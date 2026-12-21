import { test, expect, type BrowserContext } from '@playwright/test'

const backend = `https://localhost:${process.env.AWM_TEST_BACKEND_PORT ?? 4310}`
const premium = '22222222-2222-4222-8222-222222222222'
const free = '11111111-1111-4111-8111-111111111111'

async function session(context: BrowserContext, id: string) {
  const expires = Math.floor(Date.now() / 1000) + 3600
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const user = { id, aud: 'authenticated', role: 'authenticated', email: 'user@fixture.example', created_at: '2026-01-01', app_metadata: { provider: 'email' }, user_metadata: {} }
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', exp: expires, role: 'authenticated' })}.fixture-signature`
  await context.addCookies([{ name: 'sb-localhost-auth-token', value: `base64-${encode({ access_token: token, refresh_token: 'fixture-refresh', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })}`, domain: '127.0.0.1', path: '/', sameSite: 'Lax' }])
}

test.beforeEach(async ({ request }) => {
  await request.post(`${backend}/fixture/reset-overhaul`)
})

test('premium users can submit, open, inspect and remove a private transcript', async ({ request, context, page }) => {
  await session(context, premium)
  await page.goto('/imports')
  await page.getByLabel('YouTube URL').fill('https://youtu.be/dQw4w9WgXcQ')
  await page.getByRole('button', { name: 'Generate Transcript', exact: true }).click()
  await expect(page.getByText('Preparing video', { exact: true })).toBeVisible()
  const rows = await (await request.get(`${backend}/rest/v1/youtube_transcripts?select=id,status,searchable,explore_published`)).json()
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ status: 'queued', searchable: false, explore_published: false })
  await request.post(`${backend}/fixture/video-import-ready`, { data: { id: rows[0].id } })
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await page.getByRole('link', { name: 'Open transcript', exact: true }).click()
  await expect(page).toHaveURL(`/transcripts/${rows[0].id}?from=imports`)
  await expect(page.getByText('This is an AI-generated draft.', { exact: false })).toBeVisible()
  await expect(page.getByText('Flags / Quality Notes', { exact: false })).toBeVisible()
  const token = page.getByRole('button', { name: 'Definition: مَرْحَبًا — hello', exact: true })
  await token.scrollIntoViewIfNeeded()
  await page.waitForTimeout(250)
  await token.click()
  await expect(page.getByText('marḥaban', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Back to My Imports', exact: true }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByText('No imported videos yet.', { exact: true })).toBeVisible()
  expect(await (await request.get(`${backend}/rest/v1/youtube_transcripts?select=id`)).json()).toHaveLength(1)
  expect(await (await request.get(`${backend}/rest/v1/user_video_library?select=user_id`)).json()).toHaveLength(0)
})

test('signed-in free users can use the limited daily import allowance', async ({ request, context, page }) => {
  await session(context, free)
  await page.goto('/imports')
  const before = await (await request.get(`${backend}/fixture/request-log`)).json()
  await page.getByLabel('YouTube URL').fill('https://youtu.be/dQw4w9WgXcQ')
  await page.getByRole('button', { name: 'Generate Transcript', exact: true }).click()
  await expect(page.getByText('Preparing video', { exact: true })).toBeVisible()
  const log = await (await request.get(`${backend}/fixture/request-log`)).json()
  expect(log.rpc.filter((name: string) => name === 'register_gemini_youtube_transcript')).toHaveLength(before.rpc.filter((name: string) => name === 'register_gemini_youtube_transcript').length + 1)
})

test('premium users can open the import dialog from the Cartoons toolbar', async ({ context, page }) => {
  await session(context, premium)
  await page.goto('/cartoons')
  await page.getByRole('button', { name: 'Import your video', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Import your video', exact: true })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('YouTube URL').fill('https://youtu.be/dQw4w9WgXcQ')
  await dialog.getByRole('button', { name: 'Generate Transcript', exact: true }).click()
  await expect(dialog.getByText('Fixture Arabic video: Preparing video. Track progress in your imports.', { exact: true })).toBeVisible()
})

test('non-premium signed-in users can open the Cartoons import dialog', async ({ context, page }) => {
  await session(context, free)
  await page.goto('/cartoons')
  await page.getByRole('button', { name: 'Import your video', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Import your video', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Generate Transcript', exact: true })).toBeVisible()
})

test('another user cannot open a private import by ID', async ({ request, context, page }) => {
  await session(context, premium)
  await page.goto('/imports')
  await page.getByLabel('YouTube URL').fill('https://youtu.be/dQw4w9WgXcQ')
  await page.getByRole('button', { name: 'Generate Transcript', exact: true }).click()
  await expect(page.getByText('Preparing video', { exact: true })).toBeVisible()
  const rows = await (await request.get(`${backend}/rest/v1/youtube_transcripts?select=id`)).json()
  await request.post(`${backend}/fixture/video-import-ready`, { data: { id: rows[0].id } })
  await context.clearCookies()
  await session(context, free)
  await page.goto(`/transcripts/${rows[0].id}?from=imports`, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Page not found', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Fixture Arabic video', exact: true })).toHaveCount(0)
})
