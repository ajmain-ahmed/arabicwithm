// Read-only public-profile checks. Authenticated measurements use the isolated fixture.
import { chromium, webkit, firefox } from '@playwright/test'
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
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const response = await page.goto(`https://www.arabicwithm.com/profile/${identifier}`, { waitUntil: 'domcontentloaded' })
    if (response?.status() !== 200) { results.push({ browser: name, phase, blockedStatus: response?.status() }); continue }
    await page.locator('[data-profile-page]').waitFor()
    const requests = []
    page.on('request', request => { if (request.method() === 'GET' && new URL(request.url()).pathname.startsWith('/profile/')) requests.push({ method: 'GET', rsc: Boolean(request.headers().rsc), at: Date.now() }) })
    const timings = []
    for (const cycle of ['first', 'return']) {
      const start = Date.now()
      await page.getByRole('button', { name: 'Support', exact: true }).filter({ visible: true }).click()
      await page.getByText('Common Questions', { exact: true }).waitFor({ state: 'visible' })
      timings.push({ section: 'Support', cycle, ms: Date.now() - start })
      await page.getByRole('button', { name: 'Account', exact: true }).filter({ visible: true }).click()
      await page.getByText('Your Account', { exact: true }).filter({ visible: true }).waitFor()
    }
    if (phase === 'after') assert.equal(requests.length, 0)
    const tabRenderRequests = requests.length
    assert.equal(await page.getByText('Reading Shelf is temporarily unavailable.', { exact: false }).count(), 0)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('[data-profile-page]').waitFor()
    results.push({ browser: name, phase, width: 390, timings, tabRenderRequests, refreshPassed: true })
  } catch (error) { results.push({ browser: name, phase, error: error.message }) }
  finally { await browser.close() }
}
await writeFile(`${dir}/${phase}-public-live.json`, JSON.stringify(results, null, 2))
console.log(JSON.stringify(results))
if (results.some(result => result.error || result.blockedStatus)) process.exitCode = 1
