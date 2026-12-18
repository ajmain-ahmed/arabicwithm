import {chromium, firefox, webkit} from 'playwright'
import {mkdir, writeFile} from 'node:fs/promises'

const engine = process.argv[2] || 'webkit'
const phase = process.env.AWM_AUDIT_PHASE || 'before'
const browser = await ({chrome: chromium, firefox, webkit, edge: chromium}[engine]).launch(
  engine === 'chrome' ? {channel: 'chrome'} : engine === 'edge' ? {channel: 'msedge'} : {}
)
const results = []
try {
  const context = await browser.newContext({viewport: {width: 390, height: 844}})
  if (process.argv.includes('--storage-denied')) await context.addInitScript(() => {
    for (const method of ['getItem', 'setItem', 'removeItem']) {
      Storage.prototype[method] = () => { throw new DOMException('Storage blocked', 'SecurityError') }
    }
  })
  for (const path of ['/', '/books', '/cartoons', '/explore?view=foryou', '/learn', '/profile']) {
    const page = await context.newPage()
    const errors = [], failed = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('response', response => {
      if (response.status() >= 400) failed.push({path: new URL(response.url()).pathname, status: response.status()})
    })
    const started = Date.now()
    try {
      const response = await page.goto(`https://www.arabicwithm.com${path}`, {waitUntil: 'domcontentloaded', timeout: 45000})
      await page.waitForFunction(() => document.documentElement.dataset.awmHydrated === 'true', null, {timeout: 10000}).catch(() => {})
      await page.waitForTimeout(2000)
      results.push({path, status: response.status(), elapsed: Date.now() - started, finalPath: new URL(page.url()).pathname, errors, failed, ...await page.evaluate(() => ({hydrated: document.documentElement.dataset.awmHydrated, overflow: document.documentElement.scrollWidth > innerWidth, text: document.body.innerText.slice(0, 250), navigation: performance.getEntriesByType('navigation').map(n => ({ttfb: n.responseStart, dom: n.domContentLoadedEventEnd})), trace: window.__awmStartupTrace}))})
    } catch (error) { results.push({path, error: error.message, errors, failed}) }
    await page.close()
  }
} finally {
  await mkdir('artifacts/browser-audit', {recursive: true})
  await writeFile(`artifacts/browser-audit/${engine}${process.argv.includes('--storage-denied') ? '-storage-denied' : ''}-${phase}.json`, JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results, null, 2))
  await browser.close()
}
