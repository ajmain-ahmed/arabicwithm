import {defineConfig} from '@playwright/test'
import base from './playwright.compact-toolbar.config'
export default defineConfig({...base,testMatch:'**/mobile-explore-viewport.pw.ts'})
