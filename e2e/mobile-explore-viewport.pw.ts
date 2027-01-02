import {test,expect} from '@playwright/test'
import {fixtureAccount} from './helpers/fixture-account'
import {installYouTubeFixture} from './helpers/youtube'
for(const width of [320,390,844,1440])for(const view of ['explore','foryou'])test(`${view} viewport and navigation ${width}`,async({page,context,request},info)=>{
 await fixtureAccount(context,'free');await installYouTubeFixture(page)
 await request.post('https://localhost:4347/fixture/spotlight')
 await page.setViewportSize({width,height:844});await page.goto(`/explore?view=${view}`)
 const toolbar=page.locator(view==='foryou'?'[data-mobile-for-you-toolbar]':'[data-mobile-explore-toolbar]').filter({visible:true})
 if(width>=900){await expect(toolbar).toBeHidden();return}
 await expect(toolbar).toBeVisible()
 const buttons=toolbar.locator('button');await expect(buttons.first()).toHaveAttribute('aria-label','Previous video');await expect(buttons.last()).toHaveAttribute('aria-label','Next video')
 await expect(buttons.first()).toBeDisabled()
 expect((await toolbar.boundingBox())!.height).toBe(48)
 await expect(page.locator('[data-for-you-player] [data-feed-nav]')).toHaveCount(0)
 for(const height of [600,900,844]){
  await page.setViewportSize({width,height})
  await expect.poll(async()=>{const bounds=(await page.locator('[data-explore-viewport]').filter({visible:true}).boundingBox())!;return Math.round(bounds.y+bounds.height)}).toBe(height)
  await expect.poll(async()=>Math.round((await page.locator('[data-explore-viewport]').filter({visible:true}).boundingBox())!.y-(await page.locator('#main-navbar').boundingBox())!.height)).toBe(0)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  const content=page.locator(view==='foryou'?'[data-mobile-clip-transcript]':'#explore-feed').filter({visible:true});const contentBounds=(await content.boundingBox())!;expect(contentBounds.y+contentBounds.height).toBeLessThanOrEqual(height-64+1)
  const bounds=await toolbar.boundingBox();expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width)
 }
 await page.screenshot({path:`artifacts/mobile-explore/fixture/${info.project.name}-${view}-${width}.png`})
 if(view==='foryou'){
  await expect(buttons.last()).toBeEnabled();await buttons.last().click();await expect(buttons.first()).toBeEnabled();await buttons.first().click();await expect(buttons.first()).toBeDisabled()
  await toolbar.getByRole('button',{name:'Short',exact:true}).click();await expect(toolbar.getByRole('button',{name:'Full',exact:true})).toBeVisible()
  await page.waitForTimeout(750) // Existing swipe debounce after changing the active clip.
  const gesture=page.locator('[data-feed-gesture-surface]');const area=(await gesture.boundingBox())!;await page.mouse.move(area.x+area.width/2,area.y+area.height/2);await page.mouse.wheel(0,150)
  await expect(buttons.first()).toBeEnabled();await buttons.first().click();await expect(buttons.first()).toBeDisabled()
 }
})
