import { chromium, webkit, devices } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const phase = process.argv[2] ?? 'before'
const dir = 'docs/validation/admin-cleanup'
await mkdir(dir, { recursive: true })
const results = []
for (const [name, type, device] of [['chrome', chromium, 'Pixel 7'], ['webkit', webkit, 'iPhone 13']]) {
  const browser = await type.launch(name === 'chrome' ? { channel: 'chrome' } : {})
  try {
    const page = await browser.newPage(devices[device])
    await page.goto('https://www.arabicwithm.com/', { waitUntil: 'networkidle' })
    const card = page.getByRole('region', { name: 'Phrase of the Day', exact: true })
    await card.scrollIntoViewIfNeeded()
    await card.screenshot({ path: `${dir}/${phase}-mobile-${name}.png` })
    const arabic = await card.locator('[lang="ar"]').first().textContent()
    const visibleArabic = await card.locator('[lang="ar"]:visible').count()
    if (phase === 'after') assert.equal(visibleArabic, 1)
    await page.reload({ waitUntil: 'networkidle' })
    assert.equal(await card.locator('[lang="ar"]').first().textContent(), arabic)
    results.push({ name, phase, text: await card.innerText(), visibleArabic, samePhraseAfterReload: true })
    await page.setViewportSize({ width: 1440, height: 1000 })
    assert.equal(await card.isVisible(), false)
    await page.screenshot({ path: `${dir}/${phase}-desktop-${name}.png`, fullPage: true })
    results.at(-1).desktopCardHidden = true
  } finally { await browser.close() }
}
await writeFile(`${dir}/${phase}-production.json`, JSON.stringify(results, null, 2))
console.log(JSON.stringify(results))
