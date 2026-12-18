import {chromium, firefox, webkit, devices} from 'playwright'
import {mkdir, writeFile} from 'node:fs/promises'

const engine = process.argv[2] || 'webkit'
const phase = process.env.AWM_AUDIT_PHASE || 'before'
const android = process.argv.includes('--android')
const tablet = process.argv.includes('--tablet')
const browser = await ({chrome: chromium, firefox, webkit, edge: chromium}[engine]).launch(
  engine === 'chrome' ? {channel: 'chrome'} : engine === 'edge' ? {channel: 'msedge'} : {}
)
const results = []
try {
  const context = await browser.newContext(android ? devices['Pixel 7'] : {viewport: {width: tablet ? 768 : 390, height: tablet ? 1024 : 844}, hasTouch: tablet})
  if (process.argv.includes('--storage-denied')) await context.addInitScript(() => {
    for (const method of ['getItem', 'setItem', 'removeItem']) {
      Storage.prototype[method] = () => { throw new DOMException('Storage blocked', 'SecurityError') }
    }
  })
  for (const path of ['/', '/books', '/cartoons', '/explore?view=foryou', '/learn', '/profile']) {
    const page = await context.newPage()
    const errors = [], failed = []
    const requestCounts = {}
    page.on('request', request => {
      const url = new URL(request.url())
      const key = `${request.method()} ${url.origin}${url.pathname}`
      requestCounts[key] = (requestCounts[key] || 0) + 1
    })
    page.on('pageerror', error => errors.push(error.message))
    page.on('response', response => {
      if (response.status() >= 400) failed.push({path: new URL(response.url()).pathname, status: response.status()})
    })
    const started = Date.now()
    try {
      const response = await page.goto(`https://www.arabicwithm.com${path}`, {waitUntil: 'domcontentloaded', timeout: 45000})
      await page.waitForFunction(() => document.documentElement.dataset.awmHydrated === 'true', null, {timeout: 10000}).catch(() => {})
      await page.waitForTimeout(2000)
      if (path === '/' && (android || tablet)) {
        await page.getByRole('button', {name: 'Open menu', exact: true}).tap()
        await page.locator('.MuiDrawer-paper').waitFor({state: 'visible'})
        await page.keyboard.press('Escape')
      }
      let recovery
      if (path === '/' && process.argv.includes('--probe-recovery')) {
        const script = page.locator('script[src*="/_next/static/"]').first()
        const source = new URL(await script.getAttribute('src'), page.url()).href
        const checked = page.waitForResponse(r => r.request().method() === 'HEAD' && r.url() === source)
        await script.evaluate(element => element.dispatchEvent(new Event('error')))
        recovery = {assetStatus: (await checked).status(), overlayCount: await page.locator('#awm-startup-recovery').count()}
        await page.screenshot({path: `artifacts/browser-audit/recovery-${phase}.png`})
      }
      results.push({path, recovery, requestCounts, status: response.status(), elapsed: Date.now() - started, finalPath: new URL(page.url()).pathname, errors, failed, ...await page.evaluate(() => ({hydrated: document.documentElement.dataset.awmHydrated, overflow: document.documentElement.scrollWidth > innerWidth, text: document.body.innerText.slice(0, 250), navigation: performance.getEntriesByType('navigation').map(n => ({ttfb: n.responseStart, dom: n.domContentLoadedEventEnd})), resources: performance.getEntriesByType('resource').map(r => ({path: new URL(r.name).pathname, initiator: r.initiatorType, duration: r.duration, transferred: r.transferSize, decoded: r.decodedBodySize})), trace: window.__awmStartupTrace}))})
    } catch (error) { results.push({path, error: error.message, errors, failed}) }
    await page.close()
  }
} finally {
  await mkdir('artifacts/browser-audit', {recursive: true})
  await writeFile(`artifacts/browser-audit/${engine}${android ? '-android-emulated' : tablet ? '-tablet' : ''}${process.argv.includes('--storage-denied') ? '-storage-denied' : ''}-${phase}.json`, JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results.map(row => ({
    path: row.path,
    status: row.status,
    hydrated: row.hydrated,
    recovery: row.recovery,
    errors: row.errors,
    failed: row.failed,
    ttfb: row.navigation?.[0]?.ttfb,
    hydration: row.trace?.find(entry => entry.stage === 'hydration-complete')?.at,
  })), null, 2))
  await browser.close()
}
