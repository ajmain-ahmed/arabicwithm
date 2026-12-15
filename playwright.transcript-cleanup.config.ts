import {defineConfig} from '@playwright/test'
import base from './playwright.config'
export default defineConfig({...base,testMatch:'**/transcript-bulk-cleanup.pw.ts',webServer:{...base.webServer,command:'node e2e/fixture-server.mjs',env:{AWM_TEST_TRANSCRIPT_BULK:'1'}},use:{...base.use,actionTimeout:15000},projects:[{name:'chrome',use:{browserName:'chromium',channel:'chrome'}},{name:'webkit',use:{browserName:'webkit'}}]})
