import {test,expect} from '@playwright/test'
import {installYouTubeFixture} from './helpers/youtube'
for(const width of [390,1440])test(`For You vertical gesture and button navigation ${width}`,async({page,request})=>{
 await request.post('https://localhost:4347/fixture/spotlight');await installYouTubeFixture(page)
 await page.setViewportSize({width,height:1000});await page.goto('/explore?view=foryou')
 const source=page.locator('[data-for-you-source]'),surface=page.locator('[data-feed-gesture-surface]')
 const key=()=>source.getAttribute('data-for-you-source')
 await expect(surface).toBeVisible();await expect(page.locator('html')).toHaveAttribute('data-awm-hydrated','true')
 const first=await key();await page.waitForTimeout(800)
 const initialScroll=await page.evaluate(()=>scrollY)
 await surface.hover();await page.mouse.wheel(0,100);await expect.poll(key).not.toBe(first)
 const second=await key()
 for(let i=0;i<12;i++){await page.mouse.wheel(0,80);await page.waitForTimeout(70)}
 expect(await key()).toBe(second);expect(await page.evaluate(()=>scrollY)).toBe(initialScroll)
 await page.screenshot({path:`test-results/vertical-${test.info().project.name}-${width}-down.png`})
 await page.waitForTimeout(800);await page.mouse.wheel(0,-100);await expect.poll(key).toBe(first)
 await page.screenshot({path:`test-results/vertical-${test.info().project.name}-${width}-up.png`})
 await page.waitForTimeout(800)
 if(test.info().project.name==='chrome'||test.info().project.name==='edge'){
  const session=await page.context().newCDPSession(page),b=(await surface.boundingBox())!,x=b.x+b.width/2,y=b.y+b.height*.8
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
  for(let n=1;n<=6;n++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-100*n/6}]})
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await session.detach()
 }else{
  await surface.evaluate(el=>{for(const [type,y] of [['touchstart',200],['touchmove',100],['touchend',100]] as const){const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:type==='touchend'?[]:[{clientX:100,clientY:y}]},changedTouches:{value:[{clientX:100,clientY:y}]}});el.dispatchEvent(e)}})
 }
 await expect.poll(key).toBe(second)
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {__ytPlayers:{playing:boolean}[]}).__ytPlayers.at(-1)!.playing)).toBe(true)
 const timeline=source.frameLocator('iframe').getByRole('slider',{name:'Native timeline fixture'})
 const bounds=(await timeline.boundingBox())!
 await page.mouse.click(bounds.x+bounds.width*.5,bounds.y+bounds.height*.5)
 await expect(timeline).toHaveValue('600')
 const volume=source.frameLocator('iframe').getByRole('button',{name:'Volume',exact:true})
 await volume.click()
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {__ytPlayers:{muted:boolean}[]}).__ytPlayers.at(-1)!.muted)).toBe(true)
 await volume.click()
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {__ytPlayers:{muted:boolean}[]}).__ytPlayers.at(-1)!.muted)).toBe(false)
 await page.screenshot({path:`test-results/vertical-${test.info().project.name}-${width}-swipe.png`})
 await source.getByRole('button',{name:'Previous video',exact:true}).filter({visible:true}).click();await expect.poll(key).toBe(first)
 await expect(source.getByRole('button',{name:'Previous video',exact:true}).filter({visible:true})).toBeDisabled()
 await source.getByRole('button',{name:'Next video',exact:true}).filter({visible:true}).click();await expect.poll(key).toBe(second)
 await page.screenshot({path:`test-results/vertical-${test.info().project.name}-${width}-button.png`})
 for(let n=0;n<5;n++){const next=source.getByRole('button',{name:'Next video',exact:true}).filter({visible:true});if(await next.isDisabled())break;await next.click()}
 await expect(source.getByRole('button',{name:'Next video',exact:true}).filter({visible:true})).toBeDisabled()
 const last=await key();await page.waitForTimeout(800);await surface.hover();await page.mouse.wheel(0,200);expect(await key()).toBe(last)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 expect(await source.count()).toBe(1)
 expect(await page.evaluate(()=>(window as unknown as {__ytPlayers:{destroyed?:boolean}[]}).__ytPlayers.filter(p=>!p.destroyed).length)).toBe(1)
})
