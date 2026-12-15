import { defineConfig } from '@playwright/test'
import original from './playwright.phrase-restore.config'
export default defineConfig({
  ...original,
  webServer: {
    command: 'node e2e/fixture-server.mjs', url: 'http://127.0.0.1:3061', timeout: 180000,
    env: { AWM_TEST_PHRASE_PAGINATION: '1', AWM_TEST_WEB_PORT: '3061', AWM_TEST_BACKEND_PORT: '4361' },
  },
})
