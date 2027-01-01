import {defineConfig} from '@playwright/test'
import base from './playwright.free-access.config'
export default defineConfig({...base,testMatch:'**/compact-toolbar.pw.ts'})
