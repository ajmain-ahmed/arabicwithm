// Read-only public-profile checks. Authenticated measurements use the isolated fixture.
import { chromium, webkit, firefox, devices } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const phase = process.argv[2] ?? 'after'
const identifier = process.env.AWM_PUBLIC_PROFILE
if (!identifier) throw new Error('Set AWM_PUBLIC_PROFILE to an existing publicly visible profile.')
const results = []
const dir = 'docs/validation/profile-performance'
await mkdir(dir, { recursive: true })
for (const [name, engine, options] of [['chrome', chromium, { channel: 'chrome' }], ['webkit', webkit, {}], ['firefox', firefox, {}], ['edge', chromium, { channel: 'msedge' }]]) {
  if (process.env.AWM_PROFILE_BROWSER && process.env.AWM_PROFILE_BROWSER !== name) continue
  const browser = await engine.launch(options)
  try {
    for (const width of phase === 'after' ? [390, 1440] : [390]) {
    const page = await browser.newPage({ ...(name === 'webkit' && width === 390 ? devices['iPhone 13'] : {}), viewport: { width, height: 1000 }, hasTouch: true })
    const response = await page.goto(`https://www.arabicwithm.com/profile/${identifier}`, { waitUntil: 'domcontentloaded' })
    if (response?.status() !== 200) { results.push({ browser: name, phase, blockedStatus: response?.status() }); continue }
    await page.locator('html[data-awm-hydrated="true"]').waitFor()
    await page.locator('[data-profile-page]').filter({ visible: true }).waitFor()
    const requests = []
    page.on('request', request => { if (request.method() === 'GET' && new URL(request.url()).pathname.startsWith('/profile/')) requests.push({ method: 'GET', rsc: Boolean(request.headers().rsc), at: Date.now() }) })
    const timings = []
    for (const cycle of ['first', 'return']) {
      const start = Date.now()
      await page.getByRole('button', { name: 'Support', exact: true }).filter({ visible: true }).click()
      await page.getByText('Common Questions', { exact: true }).filter({ visible: true }).waitFor({ state: 'visible' })
      timings.push({ section: 'Support', cycle, ms: Date.now() - start })
      await page.getByRole('button', { name: 'Account', exact: true }).filter({ visible: true }).click()
      await page.getByText('Your Account', { exact: true }).filter({ visible: true }).waitFor()
    }
    if (phase === 'after') assert.equal(requests.length, 0)
    const tabRenderRequests = requests.length
    assert.equal(await page.getByText('Reading Shelf is temporarily unavailable.', { exact: false }).count(), 0)
    let shelfEndpoint
    if (phase === 'after') {
      shelfEndpoint = await page.evaluate(async path => {
        const response = await fetch(path, { cache: 'no-store' })
        return { status: response.status, cacheControl: response.headers.get('cache-control'), array: response.ok ? Array.isArray(await response.json()) : false }
      }, `/api/profile/${identifier}/shelf`)
      assert.equal(shelfEndpoint.status, 200)
      assert.equal(shelfEndpoint.array, true)
      assert.match(shelfEndpoint.cacheControl ?? '', /no-store/)
    }
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('html[data-awm-hydrated="true"]').waitFor()
    await page.locator('[data-profile-page]').filter({ visible: true }).waitFor()
    results.push({ browser: name, phase, width, timings, tabRenderRequests, refreshPassed: true, shelfEndpoint })
    await page.close()
    }
  } catch (error) { results.push({ browser: name, phase, error: error.message }) }
  finally { await browser.close() }
}
await writeFile(`${dir}/${phase}-public-live.json`, JSON.stringify(results, null, 2))
console.log(JSON.stringify(results))
if (results.some(result => result.error || result.blockedStatus)) process.exitCode = 1
