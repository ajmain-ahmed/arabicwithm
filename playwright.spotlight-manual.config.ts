import {defineConfig} from '@playwright/test'
import base from './playwright.spotlight-fix.config'
export default defineConfig({...base,testMatch:'**/spotlight-manual-play.pw.ts',projects:[
 {name:'chrome',use:{browserName:'chromium',channel:'chrome'}},
 {name:'edge',use:{browserName:'chromium',channel:'msedge'}},
 {name:'firefox',use:{browserName:'firefox'}},
 {name:'webkit',use:{browserName:'webkit'}},
]})
