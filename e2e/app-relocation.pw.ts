import {test,expect} from '@playwright/test'
import {fixtureAccount} from './helpers/fixture-account'
import {installYouTubeFixture} from './helpers/youtube'
import {mkdir} from 'node:fs/promises'

for(const width of [390,1440])for(const locale of ['en','ar'])test(`Watch and app placement ${width} ${locale}`,async({page,context},info)=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));await installYouTubeFixture(page)
 await page.setViewportSize({width,height:1000})
 await context.addCookies([{name:'awm-website-locale',value:locale,domain:'127.0.0.1',path:'/'}])
 await page.addInitScript(locale=>localStorage.setItem('awm-website-locale',locale),locale)
 await mkdir('artifacts/app-relocation/local',{recursive:true})
 await page.goto('/cartoons')
 await expect(page.locator('html')).toHaveAttribute('data-awm-hydrated','true')
 await expect(page.getByRole('button',{name:/Import your video|استيراد الفيديو/i})).toHaveCount(0)
 await expect(page.locator('input[aria-label]').filter({visible:true}).first()).toBeVisible()
 await page.screenshot({path:`artifacts/app-relocation/local/${info.project.name}-${width}-${locale}-watch.png`})
 await page.goto('/')
 await expect(page.locator('html')).toHaveAttribute('data-awm-hydrated','true')
 const app=page.locator('#download-app');await app.scrollIntoViewIfNeeded();await expect(app).toHaveCount(1)
 await expect.poll(()=>app.evaluate(el=>{const headings=[...document.querySelectorAll('h2')];const title=el.querySelector('h2')!;return headings[headings.indexOf(title)-1]?.textContent??''})).toMatch(/Books|كتب/)
 await app.screenshot({path:`artifacts/app-relocation/local/${info.project.name}-${width}-${locale}-app.png`})
 await fixtureAccount(context,'free');await page.goto('/profile')
 await expect(page.locator('html')).toHaveAttribute('data-awm-hydrated','true')
 await expect(page.locator('[data-profile-page]').filter({visible:true})).toBeVisible()
 await expect(page.locator('#download-app')).toHaveCount(0)
 await page.screenshot({path:`artifacts/app-relocation/local/${info.project.name}-${width}-${locale}-profile.png`,fullPage:true})
 expect(errors.filter(error=>/hydration|server rendered|client.*match/i.test(error))).toEqual([])
})
