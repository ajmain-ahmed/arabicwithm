import {test,expect,type Page} from '@playwright/test'
import {installYouTubeFixture} from './helpers/youtube'

const forYou='/explore?view=foryou'
async function mainExplore(page:Page,mobile:boolean,floating=false){
 if(!mobile){await page.getByRole('navigation',{name:'Primary navigation',exact:true}).getByRole('link',{name:'Explore',exact:true}).click();return}
 await page.getByRole('button',{name:floating?'Open navigation':'Open menu',exact:true}).click()
 if(floating)await page.getByRole('navigation',{name:'Mobile navigation',exact:true}).getByRole('button',{name:'Explore',exact:true}).click()
 else await page.locator('.mobile-list-btn').filter({hasText:/^Explore$/}).click()
}

for(const width of [390,1440])for(const standalone of [false,true])test.describe(`${width} ${standalone?'standalone signals':'browser'}`,()=>{
 const mobile=width<900
 test.use({viewport:{width,height:1000},hasTouch:mobile})
 test('main Explore resets the view and preserves direct links, toggles and history',async({page,request})=>{
  await request.post('https://localhost:4347/fixture/spotlight')
  await installYouTubeFixture(page)
  await page.addInitScript(({standalone})=>{
   sessionStorage.setItem('awm-mobile-nav-intro-seen','1')
   // Exercise the same navigation under installed-app detection, without
   // installing an app or changing its launch URL.
   if(standalone){
    const match=window.matchMedia.bind(window)
    window.matchMedia=query=>{const media=match(query);if(query==='(display-mode: standalone)')Object.defineProperty(media,'matches',{value:true});return media}
    Object.defineProperty(navigator,'standalone',{value:true,configurable:true})
   }
  },{standalone})
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-awm-hydrated','true')
  if(standalone)expect(await page.evaluate(()=>matchMedia('(display-mode: standalone)').matches)).toBe(true)
  await expect(page.locator('[data-mobile-home-actions] a').filter({hasText:/^Explore$/})).toHaveAttribute('href',forYou)
  await mainExplore(page,mobile)
  const source=page.locator('[data-for-you-source]')
  const standard=page.getByRole('button',{name:'Explore feed',exact:true}).filter({visible:true})
  const showStandard=async()=>{
   await page.getByRole('button',{name:mobile?'For You selected — switch to Explore':'Explore feed',exact:true}).filter({visible:true}).click()
   await expect(page).toHaveURL(/\/explore$/)
   await expect(standard).toHaveAttribute('aria-pressed','true')
   await expect(source).toHaveCount(0)
  }
  const expectForYou=async()=>{
   await expect(page).toHaveURL(/\/explore\?view=foryou$/)
   await expect(source.locator('iframe')).toBeVisible()
  }
  await expectForYou()
  await showStandard()
  // Same pathname, different query: a second main-nav click must override
  // the manual selection, including the floating menu used in installed apps.
  await mainExplore(page,mobile,mobile)
  await expectForYou()
  await page.goBack();await expect(page).toHaveURL(/\/explore$/);await expect(standard).toHaveAttribute('aria-pressed','true')
  await page.goForward();await expectForYou()
  await page.reload();await expectForYou()
  await showStandard()
  await page.reload();await expect(page).toHaveURL(/\/explore$/);await expect(standard).toHaveAttribute('aria-pressed','true')
  await page.getByRole('button',{name:'For You feed',exact:true}).filter({visible:true}).click();await expectForYou()
  await page.goto('/explore?tab=explore')
  await expect(standard).toHaveAttribute('aria-pressed','true')
  await mainExplore(page,mobile);await expectForYou()
 })
})
