import {defineConfig} from '@playwright/test'
import base from './playwright.spotlight-manual.config'

export default defineConfig({...base,testMatch:['**/explore-navigation.pw.ts','**/for-you-vertical.pw.ts'],use:{...base.use,hasTouch:true}})
