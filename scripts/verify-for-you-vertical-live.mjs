import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

// Read-only production verification. No fixture, route interception or player replacement.
const width=process.argv.includes('--desktop')?1440:390
const output='docs/validation/for-you-vertical'
await mkdir(output,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const context=await browser.newContext({viewport:{width,height:1000},hasTouch:true})
const page=await context.newPage(),events=[],states=[]
page.on('pageerror',error=>events.push({error:error.message}))
page.on('response',response=>{if(response.status()>=400){const url=new URL(response.url());events.push({url:url.origin+url.pathname,status:response.status()})}})
const source=page.locator('[data-for-you-source]')
const key=()=>source.getAttribute('data-for-you-source')
async function changed(previous){await page.waitForFunction(old=>document.querySelector('[data-for-you-source]')?.getAttribute('data-for-you-source')!==old,previous);assert.notEqual(await key(),previous)}
async function capture(action){
 await source.locator('iframe').waitFor({state:'visible',timeout:15000})
 await source.frameLocator('iframe').locator('.html5-video-player').waitFor({state:'visible',timeout:15000})
 await page.waitForTimeout(1200)
 const media=await source.frameLocator('iframe').locator('video').evaluateAll(videos=>videos.map(video=>({time:video.currentTime,paused:video.paused,readyState:video.readyState,error:video.error?.code??null})))
 states.push({action,source:await key(),scrollY:await page.evaluate(()=>scrollY),media})
 await page.screenshot({path:`${output}/live-${width}-${action}.png`})
}
try{
 const response=await page.goto('https://www.arabicwithm.com/explore?view=foryou',{waitUntil:'domcontentloaded'})
 assert.equal(response.status(),200)
 const surface=page.locator('[data-feed-gesture-surface]')
 await surface.waitFor({state:'visible',timeout:45000})
 await page.waitForTimeout(800)
 const first=await key(),scroll=await page.evaluate(()=>scrollY)
 await surface.hover();await page.mouse.wheel(0,120);await changed(first)
 const second=await key();await capture('down')
 await page.waitForTimeout(800);await surface.hover();await page.mouse.wheel(0,-120)
 await page.waitForFunction(id=>document.querySelector('[data-for-you-source]')?.getAttribute('data-for-you-source')===id,first)
 await capture('up')
 await page.waitForTimeout(800)
 const bounds=await surface.boundingBox(),x=bounds.x+bounds.width/2,y=bounds.y+bounds.height*.8
 const session=await context.newCDPSession(page)
 await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
 for(let n=1;n<=6;n++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-100*n/6}]})
 await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await session.detach()
 await page.waitForFunction(id=>document.querySelector('[data-for-you-source]')?.getAttribute('data-for-you-source')===id,second)
 await capture('swipe')
 await source.getByRole('button',{name:'Previous video',exact:true}).filter({visible:true}).click()
 await page.waitForFunction(id=>document.querySelector('[data-for-you-source]')?.getAttribute('data-for-you-source')===id,first)
 await source.getByRole('button',{name:'Next video',exact:true}).filter({visible:true}).click()
 await page.waitForFunction(id=>document.querySelector('[data-for-you-source]')?.getAttribute('data-for-you-source')===id,second)
 await capture('button')
 assert.equal(await page.evaluate(()=>scrollY),scroll)
 assert.equal(await source.count(),1)
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 console.log(JSON.stringify({passed:true,width,states,events},null,2))
 await writeFile(`${output}/live-${width}.json`,JSON.stringify({passed:true,width,states,events},null,2))
}catch(error){
 await page.screenshot({path:`${output}/live-${width}-failure.png`}).catch(()=>{})
 console.log(JSON.stringify({passed:false,width,error:error.message,states,events},null,2));process.exitCode=1
}finally{await browser.close()}
