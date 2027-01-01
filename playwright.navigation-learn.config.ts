import {defineConfig} from '@playwright/test'
import base from './playwright.compact-toolbar.config'
export default defineConfig({...base,testMatch:'**/navigation-learn.pw.ts'})
