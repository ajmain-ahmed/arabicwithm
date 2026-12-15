import { defineConfig } from '@playwright/test'
import base from './playwright.config'

export default defineConfig({
  ...base,
  testMatch: ['**/daily-phrase.pw.ts', '**/admin-cleanup.pw.ts'],
  webServer: {
    ...base.webServer,
    command: 'node e2e/fixture-server.mjs',
    env: { AWM_TEST_DAILY_PHRASE: '1' },
  },
  projects: [
    { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
