import {defineConfig} from '@playwright/test'
import base from './playwright.spotlight-manual.config'
export default defineConfig({...base,testMatch:['**/free-access.pw.ts','**/for-you-vertical.pw.ts'],use:{...base.use,hasTouch:true},webServer:{command:'node e2e/fixture-server.mjs',url:'http://127.0.0.1:3047',reuseExistingServer:false,timeout:120000,env:{AWM_TEST_PRODUCTION:'1',AWM_TEST_AUDIO_AUDIT:'1',AWM_TEST_WEB_PORT:'3047',AWM_TEST_BACKEND_PORT:'4347'}}})
