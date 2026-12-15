import {defineConfig} from '@playwright/test'
import base from './playwright.config'
export default defineConfig({...base,testMatch:['**/manual-transcript-import.pw.ts','**/source-language.pw.ts','**/admin-english-group.pw.ts'],use:{...base.use,actionTimeout:15000},projects:[{name:'chrome',use:{browserName:'chromium',channel:'chrome'}}]})
