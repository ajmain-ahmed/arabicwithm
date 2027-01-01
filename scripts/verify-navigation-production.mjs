import {chromium,firefox,webkit,expect as baseExpect} from '@playwright/test'
import {mkdir,writeFile} from 'node:fs/promises'
const expect=baseExpect.configure({timeout:20000})
const directory='artifacts/navigation-learn/production';await mkdir(directory,{recursive:true})
const results=[]
for(const engine of (process.env.AWM_NAV_ENGINES??'chromium').split(',')){
const type=engine==='firefox'?firefox:engine==='webkit'?webkit:chromium
const browser=await type.launch(engine==='chrome'||engine==='edge'?{channel:engine==='edge'?'msedge':'chrome'}:{})
try{for(const domain of ['arabicwithm.com','www.arabicwithm.com'])for(const width of [390,1440])for(const locale of ['en','ar'])for(const theme of ['dark','light']){
 const context=await browser.newContext({viewport:{width,height:1000}})
 await context.addInitScript(value=>localStorage.setItem('awm-color-mode',value),theme)
 await context.addCookies([{name:'awm-website-locale',value:locale,domain:'.arabicwithm.com',path:'/'}])
 const page=await context.newPage()
 await page.goto(`https://${domain}/learn?direct=1`);await expect(page).toHaveURL('https://www.arabicwithm.com/')
 await expect(page.locator('[data-learn-page]')).toHaveCount(0)
 await expect(page.locator('html')).toHaveAttribute('lang',locale)
 await expect(page.locator('html')).toHaveAttribute('data-theme',theme)
 if(width>=900){const nav=page.locator('[data-navbar-desktop] nav');await expect(nav.locator('a')).toHaveCount(4);expect(await nav.locator('a').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href')))).toEqual(['/','/explore?view=foryou','/cartoons','/books'])}
 const footer=page.locator('footer');expect(await footer.locator('[data-footer-category]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-footer-category')))).toEqual(['Explore','Support'])
 await expect(page.locator('a[href="/learn"]')).toHaveCount(0)
 await expect(footer.locator('a[href="/word-search"]')).toHaveCount(1)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 const prefix=`${directory}/${engine}-${domain}-${width}-${locale}-${theme}`
 await page.locator('#main-navbar').screenshot({path:`${prefix}-navbar.png`})
 await footer.screenshot({path:`${prefix}-footer.png`})
 if(width<900){
  await page.locator('[data-mobile-menu-trigger]').first().click()
  const drawer=page.locator('.MuiDrawer-paper')
  await expect(drawer.locator('.mobile-list-btn')).toHaveCount(6)
  if(locale==='en')await expect(drawer.locator('.mobile-list-btn')).toHaveText(['Home','Explore','Watch','Read','Contact Us','Support Us'])
  await drawer.screenshot({path:`${prefix}-menu.png`});await page.keyboard.press('Escape');await expect(drawer).not.toBeVisible()
 }
 await footer.locator('a[href="/word-search"]').click();await expect(page).toHaveURL(/\/word-search$/)
 if(locale==='en'){await page.getByRole('button',{name:'Start Regular',exact:true}).click();await expect(page.getByRole('grid')).toBeVisible({timeout:30000})}
 results.push({engine,domain,width,locale,theme,learnDenied:true,wordSearchPublic:true,result:'passed'});await context.close()
}}finally{await browser.close()}
}
await writeFile(`${directory}/report.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(results))
