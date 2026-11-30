import { defineConfig } from '@playwright/test'
process.env.AWM_VERIFY_GRAMMAR_LIVE = '1'
export default defineConfig({ testDir: './e2e', testMatch: '**/grammar-public-live.pw.ts', workers: 1, timeout: 90000,
  expect: { timeout: 15000 }, use: { baseURL: 'https://www.arabicwithm.com', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } }, { name: 'webkit', use: { browserName: 'webkit' } }],
})
