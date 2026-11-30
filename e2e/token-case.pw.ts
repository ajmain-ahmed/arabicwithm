import { test, expect } from '@playwright/test'

for (const locale of ['en', 'ar']) for (const width of [320, 390, 430, 1440]) {
  test(`authored case in reader word details at ${width}px ${locale}`, async ({ page, context }) => {
    const id = '44444444-4444-4444-8444-444444444444'
    const expires = Math.floor(Date.now() / 1000) + 3600
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const user = { id, aud: 'authenticated', role: 'authenticated', email: 'premium@fixture.example', app_metadata: { provider: 'email' }, user_metadata: {} }
    const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', exp: expires, role: 'authenticated' })}.fixture-signature`
    await context.addCookies([{ name: 'sb-localhost-auth-token', value: `base64-${encode({ access_token, refresh_token: 'fixture-refresh', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })}`, domain: '127.0.0.1', path: '/', sameSite: 'Lax' }])
    await context.addCookies([{name:'awm-website-locale',value:locale,domain:'127.0.0.1',path:'/'}])
    await page.setViewportSize({ width, height: 1000 })
    await page.goto('/books/test-book/chapter-1')
    const word = page.locator('#reader-content').getByText('?????????', { exact: true }).first()
    await expect(word).toBeVisible()
    await expect(async () => {
      if (width < 600) await word.click()
      else await word.hover()
      await expect(page.getByText('chapter', {exact:true}).last()).toBeVisible({timeout:1000})
    }).toPass({timeout:15000})
    if (width >= 600) await word.click()
    await expect(page.getByLabel('Grammatical case', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Nominative', { exact: true })).toHaveCount(0)
    await expect(page.getByText('chapter', { exact: true }).last()).toBeVisible()
    await page.keyboard.press('Escape')
    const chapters = page.getByRole('button', { name: /All Chapters|\u062c\u0645\u064a\u0639 \u0627\u0644\u0641\u0635\u0648\u0644/ })
    await expect(chapters).toHaveAttribute('aria-expanded', 'false')
    await chapters.click()
    await expect(chapters).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('#reader-chapters-list [aria-current="page"]')).toBeVisible()
    await expect(page.locator('.MuiCollapse-root').filter({has:page.locator('#reader-chapters-list')})).toHaveClass(/MuiCollapse-entered/)
    await page.screenshot({path:`artifacts/presentation/reader-${test.info().project.name}-${width}-${locale}.png`})
    await chapters.click()
    await expect(chapters).toHaveAttribute('aria-expanded', 'false')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}
