import {defineConfig} from '@playwright/test'
import base from './playwright.profile-performance.config'
export default defineConfig({...base,testMatch:'**/app-relocation.pw.ts'})
