import {defineConfig} from '@playwright/test'
import base from './playwright.full-reliability.config'

export default defineConfig({
  ...base,
  testMatch: ['**/full-reliability.pw.ts', '**/book-actions-quality.pw.ts', '**/home-startup.pw.ts'],
  reporter: [['list']],
  use: {...base.use, viewport: {width: 390, height: 844}},
  projects: [
    {name: 'chromium-ci', use: {browserName: 'chromium'}},
    {name: 'webkit', use: {browserName: 'webkit', hasTouch: true}},
    {name: 'chrome', use: {browserName: 'chromium', channel: 'chrome'}},
    {name: 'firefox', use: {browserName: 'firefox'}},
    {name: 'edge', use: {browserName: 'chromium', channel: 'msedge'}},
  ],
})
