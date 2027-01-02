import {test,expect} from '@playwright/test'
import {fixtureAccount,type FixtureRole} from './helpers/fixture-account'
for(const role of ['guest','free','plus','editor','admin'] as FixtureRole[])for(const width of [390,1440])test(`${role} navigation and Learn access ${width}`,async({page,context,request},info)=>{
 await request.post('https://localhost:4347/fixture/word-search')
 await fixtureAccount(context,role);await page.setViewportSize({width,height:1000});await page.goto('/')
 if(width>=900){const nav=page.getByRole('navigation',{name:'Primary navigation',exact:true});await expect(nav.locator('a')).toHaveText(['Home','Explore','Watch','Read'])}
 const footer=page.locator('footer');await expect(footer.locator('a[href="/learn"]')).toHaveCount(0)
 await expect(footer.getByRole('link',{name:'Word Search',exact:true})).toHaveAttribute('href','/word-search')
 await footer.screenshot({path:`artifacts/navigation-learn/fixture/${info.project.name}-${role}-${width}-footer.png`})
 if(role!=='guest'){
  await page.getByRole('button',{name:width<900?'Open menu':'Open user menu',exact:true}).click()
  const learn=width<900?page.locator('.mobile-list-btn').filter({hasText:/^Learn$/}):page.getByRole('menuitem',{name:'Learn',exact:true})
  await expect(learn).toHaveCount(role==='admin'?1:0)
  if(role==='admin')await page.screenshot({path:`artifacts/navigation-learn/fixture/${info.project.name}-${role}-${width}-menu.png`})
  await page.keyboard.press('Escape')
 }
 const gate=await page.request.get('/learn?direct=1',{maxRedirects:0});expect(gate.status()).toBe(role==='admin'?200:307)
 await page.goto('/learn?direct=1');if(role==='admin'){await expect(page.locator('[data-learn-page]').filter({visible:true})).toBeVisible()}else{await expect(page).toHaveURL('/');await expect(page.locator('[data-learn-page]')).toHaveCount(0)}
 await page.goto('/word-search');await page.getByRole('button',{name:'Start Regular',exact:true}).click();await expect(page.getByRole('grid')).toBeVisible()
 await page.goto('/memory');await expect(page.locator('main')).toBeVisible();await expect(page).toHaveURL(/\/memory/)
})
