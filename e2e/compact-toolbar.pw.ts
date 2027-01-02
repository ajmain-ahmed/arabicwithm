import {test,expect} from '@playwright/test'
import {mkdir} from 'node:fs/promises'
import {fixtureAccount} from './helpers/fixture-account'
import {installYouTubeFixture} from './helpers/youtube'
const phase=process.env.AWM_TOOLBAR_PHASE??'after'
test('signed-out toolbar retains playback controls and existing filter sign-in requirement',async({page,request})=>{
 test.skip(phase==='before')
 await installYouTubeFixture(page);await request.post('https://localhost:4347/fixture/spotlight')
 await page.setViewportSize({width:320,height:900});await page.goto('/explore?view=foryou')
 const toolbar=page.locator('[data-mobile-for-you-toolbar]');await expect(toolbar).toBeVisible()
 await expect(toolbar.locator('button')).toHaveCount(7);await expect(toolbar.getByRole('button',{name:'Filter content',exact:true})).toBeDisabled()
})
for(const width of [320,390,1440])for(const locale of ['en','ar'])for(const mode of ['light','dark'])test(`compact toolbar ${width} ${locale} ${mode}`,async({page,context,request},info)=>{
 await fixtureAccount(context,'free');await installYouTubeFixture(page)
 await request.post('https://localhost:4347/fixture/spotlight')
 await context.addCookies([{name:'awm-website-locale',value:locale,domain:'127.0.0.1',path:'/'}])
 await page.addInitScript(({locale,mode})=>{localStorage.setItem('awm-website-locale',locale);localStorage.setItem('awm-color-mode',mode)},{locale,mode})
 await page.setViewportSize({width,height:900});await page.goto('/explore?view=foryou')
 await expect(page.locator('[data-for-you-source] iframe')).toBeVisible()
 const toolbar=page.locator('[data-mobile-for-you-toolbar],[data-desktop-for-you-toolbar]').filter({visible:true})
 await expect(toolbar).toBeVisible();await page.evaluate(()=>document.fonts.ready)
 const directory=`artifacts/explore-toolbar/${phase}/${info.project.name}/${width}-${locale}-${mode}`;await mkdir(directory,{recursive:true})
 await toolbar.screenshot({path:`${directory}/toolbar.png`})
 await toolbar.getByRole('button',{name:locale==='ar'?'تصفية المحتوى':'Filter content',exact:true}).click()
 const panel=page.locator('[data-explore-filter-panel]').filter({visible:true});await expect(panel).toBeVisible()
 await expect(panel.getByRole('button',{name:locale==='ar'?'تطبيق':'Apply',exact:true})).toBeEnabled()
 await panel.getByRole('button',{name:locale==='ar'?'تحديد الكل':'Select all',exact:true}).click();await expect(toolbar.locator('[data-filter-count]')).not.toHaveText('0');await panel.screenshot({path:directory+'/filters-selected.png'});await panel.getByRole('button',{name:locale==='ar'?'إلغاء تحديد الكل':'Unselect all',exact:true}).click();await expect(toolbar.locator('[data-filter-count]')).toHaveText('0');await panel.screenshot({path:`${directory}/filters.png`})
 if(phase==='before')return
 await expect(panel.locator('input[type=checkbox]')).toHaveCount(0)
 await expect(panel.locator('[data-filter-option]')).not.toHaveCount(0)
 await expect(panel).not.toContainText(/CEFR|A1|A2|B1|B2|C1|C2/)
 await panel.getByRole('button',{name:locale==='ar'?'تطبيق':'Apply',exact:true}).click()
 await expect(toolbar.getByRole('button',{name:locale==='ar'?'المزيد':'More',exact:true})).toHaveCount(0)
 await expect(toolbar.locator('.MuiToggleButtonGroup-root')).toHaveCount(0)
 const controls=toolbar.locator('button');await expect(controls).toHaveCount(width<900?7:5)
 if(width<900){const arrows=toolbar.locator('[data-feed-nav]');expect((await arrows.first().boundingBox())!.x).toBeLessThan((await arrows.last().boundingBox())!.x)}
 const bounds=await controls.evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}}))
 expect(Math.max(...bounds.map(r=>r.y))-Math.min(...bounds.map(r=>r.y))).toBeLessThan(2)
 for(const r of bounds){expect(r.height).toBeGreaterThanOrEqual(44);expect(r.width).toBeGreaterThanOrEqual(44)}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
 const toggle=toolbar.locator('[data-playback-mode]');const before=await toggle.boundingBox();await toggle.click()
 await expect(toggle).toHaveAttribute('data-playback-mode','full');expect((await toggle.boundingBox())!.width).toBe(before!.width)
 await toggle.click();await expect(toggle).toHaveAttribute('data-playback-mode','short')
 const speed=toolbar.getByRole('button',{name:locale==='ar'?'سرعة التشغيل':'Playback speed',exact:true});await expect(speed).toBeEnabled();const previousRate=await speed.innerText();await speed.click();await expect(speed).not.toHaveText(previousRate)
 const settings=toolbar.locator('[data-player-settings]');await settings.click();await expect(page.locator('.MuiPopover-paper').filter({visible:true})).toContainText(locale==='ar'?'الإعدادات':'Settings');await page.keyboard.press('Escape')
 const switcher=toolbar.locator('[data-view-toggle]');await switcher.click();await expect(page).not.toHaveURL(/view=foryou/)
 await page.locator('[data-view-toggle]').filter({visible:true}).click();await expect(page).toHaveURL(/view=foryou/)
 await page.goBack();await expect(page).not.toHaveURL(/view=foryou/);await page.goForward();await expect(page).toHaveURL(/view=foryou/)
})
