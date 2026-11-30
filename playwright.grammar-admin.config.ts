import { defineConfig } from '@playwright/test'
import base from './playwright.localisation.config'
export default defineConfig({ ...base, workers: 1, testMatch: '**/grammar-admin-access.pw.ts', projects: [
  { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
  { name: 'webkit', use: { browserName: 'webkit' } },
  ...(process.env.CI ? [{ name: 'chromium-ci', use: { browserName: 'chromium' as const } }] : []),
] })
