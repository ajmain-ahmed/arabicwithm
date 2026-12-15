import { test, expect, type BrowserContext } from '@playwright/test'

async function signIn(context: BrowserContext) {
  const id = '44444444-4444-4444-8444-444444444444'
  const expires = Math.floor(Date.now() / 1000) + 3600
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const user = { id, aud: 'authenticated', role: 'authenticated', email: 'admin@fixture.example', app_metadata: { provider: 'email' }, user_metadata: {} }
  const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', exp: expires, role: 'authenticated' })}.fixture-signature`
  await context.addCookies([{ name: 'sb-localhost-auth-token', value: `base64-${encode({ access_token, refresh_token: 'fixture-refresh', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })}`, domain: '127.0.0.1', path: '/', sameSite: 'Lax' }])
}

for (const width of [390, 1440]) {
  test(`Admin navigation excludes Reviews and retains working sections at ${width}px`, async ({ page, context }) => {
    await signIn(context)
    await page.setViewportSize({ width, height: 1000 })
    await page.goto('/admin/shows')
    await expect(page.getByRole('heading', { name: 'Shows', exact: true })).toBeVisible()
    if (width < 900) await page.getByRole('button', { name: 'Admin', exact: true }).click()
    await expect(page.locator('a[href="/admin/reviews"]')).toHaveCount(0)
    for (const label of ['Translations', 'Users', 'Shows', 'Transcripts', 'Books', 'Featured', 'Hans Wehr', 'Phrases', 'Grammar Notes']) {
      await expect(page.getByRole(width < 900 ? 'menuitem' : 'link', { name: label, exact: true })).toBeVisible()
    }
    await page.getByRole(width < 900 ? 'menuitem' : 'link', { name: 'Books', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Books', exact: true })).toBeVisible()
    if (width < 900) await page.getByRole('button', { name: 'Admin', exact: true }).click()
    await page.getByRole(width < 900 ? 'menuitem' : 'link', { name: 'Shows', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Shows', exact: true })).toBeVisible()
    await page.screenshot({ path: `test-results/admin-cleanup-${width}.png`, fullPage: true })
  })
}
