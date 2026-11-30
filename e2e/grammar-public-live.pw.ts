import { test, expect } from '@playwright/test'
test.skip(process.env.AWM_VERIFY_GRAMMAR_LIVE !== '1', 'Use the explicit read-only production verification config.')

// Public read-only production check. Never create a synthetic production session.
for (const width of [390, 1440]) for (const locale of ['en', 'ar']) {
  test(`live public Grammar restriction ${width} ${locale}`, async ({ page, context }, info) => {
    await context.addCookies([{ name: 'awm-website-locale', value: locale, domain: 'www.arabicwithm.com', path: '/', secure: true }])
    await page.setViewportSize({ width, height: 1000 })
    const response = await page.goto('/learn')
    expect(response?.status(), 'An HTTP challenge prevents live browser verification.').toBe(200)
    await expect(page.locator('[data-practice-launcher]')).toHaveCount(2)
    await expect(page.locator('[data-practice-launcher=grammar], a[href^="/grammar"]')).toHaveCount(0)
    await expect(page.locator('[data-learn-navigation] a')).toHaveCount(2)
    await expect(page.locator('html')).toHaveAttribute('lang', locale)
    await page.locator('[data-learn-page]').screenshot({ path: `artifacts/presentation/grammar-admin/live-${info.project.name}-${width}-${locale}.png` })
    const api = await page.request.get('/api/learn/grammar?mode=word_type&seed=public-verification')
    expect(api.status()).toBe(403)
    expect(await api.json()).toEqual({ ok: false, error: 'Forbidden' })
    for (const route of ['/grammar?branch=nahw', '/grammar?branch=sarf', '/grammar/context/A1']) {
      await page.goto(route).catch(error => { if (!/interrupted by another navigation to .*\/learn/.test(String(error))) throw error })
      await expect(page).toHaveURL(/\/learn(?:\?.*)?$/)
      await expect(page.locator('[data-grammar-surface]')).toHaveCount(0)
      await page.waitForLoadState('networkidle')
    }
  })
}
