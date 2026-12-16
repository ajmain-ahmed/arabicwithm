import {chromium,firefox} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
const browser=await (process.argv.includes('--firefox')?firefox:chromium).launch({...(process.argv.includes('--firefox')?{}:{channel:'chrome'}),headless:!process.argv.includes('--headed')})
const page=await browser.newPage({viewport:{width:process.argv.includes('--desktop')?1440:390,height:1000}}),events=[]
page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('DIAGNOSTIC')||m.text().startsWith('diagnostic'))events.push({console:m.text()})})
page.on('request',r=>{const u=new URL(r.url());if(u.hostname.endsWith('googlevideo.com'))events.push({mediaRequest:u.origin+u.pathname})});
page.on('pageerror',e=>events.push({error:e.message}))
page.on('requestfailed',r=>{const u=new URL(r.url());events.push({failed:u.origin+u.pathname,error:r.failure()?.errorText})})
page.on('response',async r=>{if(r.url().includes('/youtubei/v1/player')){try{const d=await r.json();events.push({youtubeStatus:d.playabilityStatus,error:d.error,mime:[...(d.streamingData?.formats??[]),...(d.streamingData?.adaptiveFormats??[])].map(f=>f.mimeType),hasStreams:!!d.streamingData})}catch{}}if(r.status()>=400){const u=new URL(r.url());events.push({url:u.origin+u.pathname,status:r.status()})}})
try{
 const response=await page.goto('https://www.arabicwithm.com/',{waitUntil:'domcontentloaded',timeout:60000})
 console.log('HTTP',response?.status())
 const spot=page.locator('[data-home-spotlight]');await spot.scrollIntoViewIfNeeded({timeout:30000});await page.waitForTimeout(12000)
 console.log('spotlight',await spot.innerText());console.log('frames',page.frames().map(f=>f.url()))
 await mkdir('backups/spotlight-playback',{recursive:true});await page.screenshot({path:'backups/spotlight-playback/before.png',fullPage:true})
 await page.evaluate(()=>{const iframe=document.querySelector('[data-home-spotlight] iframe');const yt=window.YT;const p=yt.get?.(iframe.id);console.log('diagnostic-player',iframe.id,!!p);p?.addEventListener('onError',e=>console.error('DIAGNOSTIC YT ERROR',e.data??e));p?.addEventListener('onStateChange',e=>console.log('DIAGNOSTIC YT STATE',e.data??e))});if(!process.argv.includes('--firefox')){const f=page.frames().find(f=>f.url().includes('youtube.com/embed/'));const cdp=await page.context().newCDPSession(f);await cdp.send('Media.enable');cdp.on('Media.playerErrorsRaised',e=>events.push({mediaError:e}));cdp.on('Media.playerMessagesLogged',e=>events.push({mediaMessages:e}));}const frame=spot.frameLocator('iframe');const play=frame.getByRole('button',{name:'Play video',exact:true})
 console.log('buttons',await frame.locator('button').evaluateAll(bs=>bs.map(b=>({label:b.getAttribute('aria-label'),title:b.getAttribute('title'),class:b.className})).slice(0,15))); if(await play.count())await play.click({timeout:10000});else await spot.locator('iframe').click()
 await page.waitForTimeout(25000)
 console.log('playerText',(await frame.locator('body').innerText()).slice(0,1500));console.log('media',await frame.locator('video').evaluateAll(vs=>vs.map(v=>({paused:v.paused,time:v.currentTime,muted:v.muted,volume:v.volume,ready:v.readyState,error:v.error?.code}))));console.log('after',await spot.innerText());console.log('state',await spot.locator('[data-spotlight-ready]').evaluateAll(es=>es.map(e=>({...e.dataset}))))
}catch(e){events.push({failure:e.message})}finally{console.log(JSON.stringify(events,null,2));await writeFile('backups/spotlight-playback/before-network.json',JSON.stringify(events,null,2)).catch(()=>{});await browser.close()}
