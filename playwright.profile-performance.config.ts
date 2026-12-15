import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'
export default defineConfig({
  ...base,
  timeout: 120000,
  use: { ...base.use, actionTimeout: 15000 },
  testMatch: '**/profile-performance.pw.ts',
  webServer: { ...base.webServer, command: 'node e2e/fixture-server.mjs', env: { AWM_TEST_LEARN_CONTINUITY: '1' } },
  projects: [
    { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'iphone-safari', use: { ...devices['iPhone 13'], browserName: 'webkit' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'edge', use: { browserName: 'chromium', channel: 'msedge' } },
    ...(process.env.CI ? [{ name: 'chromium-ci', use: { browserName: 'chromium' as const } }] : []),
  ],
})
