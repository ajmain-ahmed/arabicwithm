import { test, expect, type BrowserContext } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

const backend = 'https://localhost:4310'
const phase = process.env.AWM_PROFILE_PHASE ?? 'after'
async function session(context: BrowserContext, expired = false) {
  const id = '22222222-2222-4222-8222-222222222222'
  const expires = Math.floor(Date.now() / 1000) + (expired ? -60 : 3600)
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const user = { id, aud: 'authenticated', role: 'authenticated', email: 'premium@fixture.example', app_metadata: { provider: 'email' }, user_metadata: {} }
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', exp: expires, role: 'authenticated' })}.fixture-signature`
  await context.addCookies([{ name: 'sb-localhost-auth-token', value: `base64-${encode({ access_token: token, refresh_token: `fixture-refresh:${id}`, expires_at: expires, expires_in: 3600, token_type: 'bearer', user })}`, domain: '127.0.0.1', path: '/', sameSite: 'Lax' }])
}
for (const width of [390, 1440]) test(`Profile navigation performance at ${width}px`, async ({ page, context }, info) => {
  test.skip(info.project.name === 'iphone-safari' && width !== 390, 'Phone emulation uses the phone viewport only.')
  const id = '22222222-2222-4222-8222-222222222222'
  const expires = Math.floor(Date.now() / 1000) + 3600
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const user = { id, aud: 'authenticated', role: 'authenticated', email: 'premium@fixture.example', app_metadata: { provider: 'email' }, user_metadata: {} }
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', exp: expires, role: 'authenticated' })}.fixture-signature`
  await context.addCookies([{ name: 'sb-localhost-auth-token', value: `base64-${encode({ access_token: token, refresh_token: 'fixture-refresh', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })}`, domain: '127.0.0.1', path: '/', sameSite: 'Lax' }])
  await page.setViewportSize({ width, height: 1000 })
  await page.request.post(`${backend}/fixture/reliability`, { data: { reset: true, rules: [{ path: '/rest/v1/rpc/website_learning_history', delay: 900, remaining: -1 }] } })
  const navigationRequests: { url: string; method: string }[] = []
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/profile/')) navigationRequests.push({ url: request.url(), method: request.method() }) })
  const started = Date.now()
  await page.goto('/profile')
  await expect(page.getByText('Your Account', { exact: true }).filter({ visible: true })).toBeVisible()
  const initialMs = Date.now() - started
  await page.evaluate(() => {
    const measurements: { section: string; ms: number }[] = []
    Object.assign(window, { profilePanelPaints: measurements })
    document.addEventListener('click', event => {
      const button = (event.target as Element).closest('.pv-nav-item, .pv-mobile-tab')
      if (!button) return
      const section = button.textContent?.trim() ?? ''
      const index = ['Account', 'AWM+', 'Settings', 'Support'].indexOf(section)
      const start = performance.now()
      const observer = new MutationObserver(() => {
        const panel = document.querySelectorAll('[data-profile-page] .pv-fade-up')[index]
        if (panel && getComputedStyle(panel.parentElement!).display !== 'none') {
          observer.disconnect()
          requestAnimationFrame(() => measurements.push({ section, ms: Math.round(performance.now() - start) }))
        }
      })
      observer.observe(document.body, { subtree: true, attributes: true, childList: true })
    }, true)
  })
  navigationRequests.length = 0
  const timings = []
  for (const cycle of ['first', 'return']) for (const [label, text] of [['AWM+', 'Subscription'], ['Settings', 'Send Reset Link'], ['Support', 'Common Questions']]) {
    const before = Date.now()
    await page.getByRole('button', { name: label, exact: true }).filter({ visible: true }).click()
    await expect(page.getByText(text, { exact: true }).filter({ visible: true })).toBeVisible()
    const ms = Date.now() - before
    if (label === 'AWM+') await expect(page.getByRole('button', { name: 'Manage AWM+', exact: true }).or(page.getByRole('button', { name: /^Subscribe/ })).or(page.getByText('Your AWM+ subscription is active.', { exact: true }))).toBeVisible()
    const contentReadyMs = Date.now() - before
    await expect.poll(() => page.evaluate(() => (window as unknown as { profilePanelPaints: unknown[] }).profilePanelPaints.length)).toBe(timings.length + 1)
    const handlerToPaintMs = await page.evaluate(() => (window as unknown as { profilePanelPaints: { ms: number }[] }).profilePanelPaints.at(-1)!.ms)
    timings.push({ cycle, section: label, ms, contentReadyMs, handlerToPaintMs })
  }
  const requests = navigationRequests.slice()
  if (phase === 'after') expect(requests.filter(request => request.method === 'GET')).toEqual([])
  await page.reload()
  await expect(page.getByText('Common Questions', { exact: true }).filter({ visible: true })).toBeVisible()
  await page.goBack()
  await expect(page.getByText('Send Reset Link', { exact: true }).filter({ visible: true })).toBeVisible()
  const result = { phase, browser: info.project.name, width, initialMs, timings, profileRequests: requests }
  await mkdir('docs/validation/profile-performance', { recursive: true })
  await writeFile(`docs/validation/profile-performance/${phase}-${info.project.name}-${width}.json`, JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result))
  await page.request.post(`${backend}/fixture/reliability`, { data: { reset: true } })
})

test('pending shelf and slow route responses never block sections; shelf failure retries locally', async ({ page, context }) => {
  await session(context)
  await page.setViewportSize({ width: 390, height: 1000 })
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  let shelfRequests = 0
  await page.route('**/api/profile/*/shelf', async route => {
    shelfRequests++
    if (shelfRequests === 1) { await pending; await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) }
    else await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })
  try {
    await page.goto('/profile')
    await expect(page.getByRole('status', { name: 'Loading Reading Shelf' })).toBeVisible()
    let renderRequests = 0
    await page.route(url => url.pathname.startsWith('/profile/'), async route => {
      if (route.request().method() === 'GET') { renderRequests++; await new Promise(resolve => setTimeout(resolve, 1500)) }
      await route.continue()
    })
    for (const [label, text] of [['AWM+', 'Subscription'], ['Settings', 'Send Reset Link'], ['Support', 'Common Questions']]) {
      await page.getByRole('button', { name: label, exact: true }).filter({ visible: true }).click()
      await expect(page.getByText(text, { exact: true }).filter({ visible: true })).toBeVisible()
    }
    expect(renderRequests).toBe(0)
    expect(shelfRequests).toBe(1)
    release()
    // Next's development indicator overlaps the left edge of this fixed tab.
    await page.getByRole('button', { name: 'Account', exact: true }).filter({ visible: true }).click({ position: { x: 75, y: 16 } })
    const shelf = page.getByRole('region', { name: 'Reading Shelf', exact: true })
    await expect(shelf.getByText('Reading Shelf could not be loaded.', { exact: true })).toBeVisible()
    await expect(page.getByText('Your profile is still available. Refresh to retry.', { exact: true })).toHaveCount(0)
    await shelf.getByRole('button', { name: 'Try again', exact: true }).click()
    await expect(shelf.getByText('Your Reading Shelf is empty.', { exact: true })).toBeVisible()
    expect(shelfRequests).toBe(2)
  } finally { release() }
})

test('preserves Arabic locale, RTL and tab URL through refresh', async ({ page, context }) => {
  await session(context)
  await context.addCookies([{ name: 'awm-website-locale', value: 'ar', domain: '127.0.0.1', path: '/' }])
  await page.addInitScript(() => localStorage.setItem('awm-website-locale', 'ar'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/profile')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await page.getByRole('button', { name: 'الإعدادات', exact: true }).filter({ visible: true }).click()
  await expect(page).toHaveURL(/tab=settings/)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
  await expect(page.locator('#profile-settings')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('refreshes an expired session and keeps section navigation responsive', async ({ page, context }) => {
  await session(context, true)
  await page.goto('/profile')
  await expect(page.getByText('Your Account', { exact: true }).filter({ visible: true })).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).filter({ visible: true }).click()
  await expect(page.getByText('Send Reset Link', { exact: true }).filter({visible:true})).toBeVisible()
  await page.reload()
  await expect(page.getByText('Send Reset Link', { exact: true }).filter({visible:true})).toBeVisible()
  await page.getByRole('button', { name: 'Support', exact: true }).filter({ visible: true }).click()
  await expect(page.getByText('Common Questions', { exact: true }).filter({visible:true})).toBeVisible()
})

test('lazy contact and support dialogs remain usable without submitting anything', async ({ page, context }) => {
  await session(context)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/profile/22222222-2222-4222-8222-222222222222?tab=support')
  await page.locator('.pv-support-card').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('link', { name: /support@arabicwithm.com/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('.pv-support-card').nth(1).click()
  await expect(page.getByRole('dialog').getByText('Choose an amount', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Close support', exact: true }).click()
  await expect(page.getByText('Common Questions', { exact: true }).filter({visible:true})).toBeVisible()
})
