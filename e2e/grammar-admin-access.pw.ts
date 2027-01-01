import { test, expect } from '@playwright/test'
import { fixtureAccount, type FixtureRole } from './helpers/fixture-account'
import { installYouTubeFixture } from './helpers/youtube'

for (const role of ['guest', 'free', 'plus', 'editor', 'admin'] as FixtureRole[])
for (const width of [390, 1440]) for (const locale of ['en', 'ar']) {
  test(`${role} Grammar availability ${width} ${locale}`, async ({ page, context }, info) => {
    await fixtureAccount(context, role)
    await context.addCookies([{ name: 'awm-website-locale', value: locale, domain: '127.0.0.1', path: '/' }])
    await page.setViewportSize({ width, height: 1000 })
    await installYouTubeFixture(page)
    if (role !== 'admin') await page.addInitScript(() => {
      const state = window as typeof window & { grammarFlashed?: boolean }
      state.grammarFlashed = false
      new MutationObserver(() => {
        if (document.querySelector('[data-practice-launcher=grammar], [data-grammar-question], a[href^="/grammar"]')) state.grammarFlashed = true
      }).observe(document, { childList: true, subtree: true })
    })
    await page.goto('/learn')
    const directory = `artifacts/presentation/grammar-admin/${info.project.name}-${role}-${width}-${locale}`
    if(role==='admin'){
    await expect(page.locator('[data-practice-launcher]')).toHaveCount(3)
    await page.waitForLoadState('networkidle')
    const cards = page.locator('[data-practice-launcher]')
    const positions = await cards.evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width } }))
    if (width === 1440) expect(Math.abs(positions[0].y - positions[1].y)).toBeLessThan(1)
    else expect(Math.abs(positions[0].x - positions[1].x)).toBeLessThan(1)
    await expect(page.locator('[data-learn-navigation] a')).toHaveCount(3)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (role !== 'admin') {
      await expect(page.locator('a[href^="/grammar"], [data-practice-launcher=grammar]')).toHaveCount(0)
      expect(await page.evaluate(() => (window as typeof window & { grammarFlashed?: boolean }).grammarFlashed)).toBe(false)
    }
    await page.locator('[data-learn-page]').screenshot({ path: `${directory}-learn.png` })
    // Every role keeps Word Search; eligible roles retain the actual Memory engine.
    await page.locator('[data-practice-launcher=puzzle]').getByRole('button').first().click()
    await expect(page.getByRole('grid')).toBeVisible()
    await page.locator('[data-practice-launcher=memory]').getByRole('button').first().click()
    const memory = page.getByRole('region', { name: 'Memory activity' })
    await expect(memory).toBeVisible()
    if (role === 'admin' || role === 'plus') await expect(memory.locator('button').filter({ hasText: locale === 'en' ? 'Reveal' : 'عرض الإجابة' }).first()).toBeVisible()
    if (role === 'admin') {
      await page.locator('[data-practice-launcher=grammar]').getByRole('button').first().click()
      await expect(page.locator('[data-grammar-question]')).toBeVisible()
    }
    }else{await expect(page).toHaveURL('/');await expect(page.locator('[data-learn-page]')).toHaveCount(0);await page.goto('/word-search');await page.getByRole('group').locator('button').first().click();await page.locator('main button').last().click();await expect(page.getByRole('grid')).toBeVisible()}
    const api = await page.request.get('/api/learn/grammar?mode=word_type&seed=admin-check')
    expect(api.status()).toBe(role === 'admin' ? 200 : 403)
    expect(api.headers()['cache-control']).toBe('private, no-store')
    for (const route of ['/grammar?branch=nahw', '/grammar?branch=sarf', '/grammar/context/A1', '/grammar/notes/test']) {
      await page.goto(route).catch(error => {
        if (role === 'admin' || !/interrupted by another navigation to .*\/$/.test(String(error))) throw error
      })
      if (role === 'admin') {
        await expect(page).toHaveURL(/\/grammar(?:\?|$)/)
        await expect(page.locator('[data-grammar-surface]')).toBeVisible()
      }
      else {
        await expect(page).toHaveURL('/')
        await expect(page.locator('[data-grammar-surface]')).toHaveCount(0)
      }
      await page.waitForLoadState('networkidle')
    }
    await page.goto('/')
    if (width < 900) {
      const quick = page.locator('[data-mobile-home-actions]')
      await expect(quick.locator('a')).toHaveCount(4)
      await quick.screenshot({ path: `${directory}-quick-actions.png` })
      await page.locator('[data-mobile-menu-trigger]').first().click()
      const grammarMenu = page.getByRole('button', { name: locale === 'en' ? 'Grammar' : 'القواعد', exact: true })
      await expect(grammarMenu).toHaveCount(role === 'admin' ? 1 : 0)
      await page.keyboard.press('Escape')
    }
    if (role !== 'admin') await expect(page.locator('a[href^="/grammar"]')).toHaveCount(0)
  })
}
