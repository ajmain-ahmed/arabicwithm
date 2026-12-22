import {act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {beforeEach,afterEach,it,expect,vi} from 'vitest'
const mocks=vi.hoisted(()=>({error:null as number|null,select:vi.fn(),mute:vi.fn(),unMute:vi.fn(),playWithSound:vi.fn(),retry:vi.fn(),getSoundMuted:()=>false,options:null as {autoplay?:boolean}|null}))
vi.mock('@/app/AuthContext',()=>({useAuth:()=>({user:{id:'member'},loading:false})}))
vi.mock('next/navigation',()=>({useRouter:()=>({push:vi.fn()})}))
vi.mock('@/app/actions/forYou',()=>({fetchHomeForYouSpotlight:mocks.select}))
vi.mock('@/app/lib/useYouTubePlayer',()=>({default:(_id:string,_time:unknown,_start:number,options:{autoplay?:boolean})=>{mocks.options=options;return {wrapRef:{current:null},isReady:true,isPlaying:false,playbackRate:1,isMuted:false,getSoundMuted:mocks.getSoundMuted,mute:mocks.mute,unMute:mocks.unMute,playWithSound:mocks.playWithSound,pauseVideo:vi.fn(),errorCode:mocks.error,retry:mocks.retry}}}))
vi.mock('@/app/explore/ForYouMeterContext',()=>({useForYouMeter:()=>undefined}))
vi.mock('./SpotlightPlayerFrame',()=>({default:({children}:{children:React.ReactNode})=><div>{children}</div>}))
import HomeForYouSpotlight from './HomeForYouSpotlight'
import SpotlightContent from './SpotlightContent'
import type {ForYouClip} from '@/app/lib/forYou'
const clip:ForYouClip={video:{id:'99999999-9999-4999-8999-999999999990',youtube_id:'abcdefghij0',title:'Source',channel:null},clip_start_ms:0,clip_end_ms:45000,segments:[]}
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});vi.clearAllMocks();mocks.error=null;mocks.options=null;host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
it('uses initial server data without selecting again or autoplaying on hydration',async()=>{
 await act(async()=>root.render(<SpotlightContent guest={false} initialClip={clip} onSound={()=>{}}/>));expect(mocks.select).not.toHaveBeenCalled();expect(mocks.options?.autoplay).toBe(false);expect(mocks.playWithSound).not.toHaveBeenCalled()
})
it('retains an unavailable source and retries its player without silently selecting another video',async()=>{
 mocks.error=150
 await act(async()=>root.render(<SpotlightContent guest={false} initialClip={clip} onSound={()=>{}}/>))
 expect(mocks.select).not.toHaveBeenCalled();expect(host.querySelector('[role=alert]')).not.toBeNull()
 await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='Retry player')!.click())
 expect(mocks.retry).toHaveBeenCalledOnce();expect(mocks.select).not.toHaveBeenCalled()
})
it('starts with sound only from Play and ignores duplicate clicks',async()=>{
 await act(async()=>root.render(<SpotlightContent guest={false} initialClip={clip} onSound={()=>{}}/>))
 expect(mocks.playWithSound).not.toHaveBeenCalled()
 const play=host.querySelector<HTMLButtonElement>('button[aria-label="Play video"]')!
 expect(play.textContent).toBe('')
 expect(play.querySelector('svg')).not.toBeNull()
 await act(async()=>{play.click();play.click()})
 expect(mocks.playWithSound).toHaveBeenCalledOnce()
})
it('selects one preview on demand and retains the no-autoplay behavior',async()=>{
 mocks.select.mockResolvedValue(clip)
 await act(async()=>root.render(<SpotlightContent guest={false} initialClip={null} discover onSound={()=>{}}/>))
 expect(mocks.select).toHaveBeenCalledOnce()
 expect(mocks.options?.autoplay).toBe(false)
 await act(async()=>root.render(<SpotlightContent guest={false} initialClip={null} discover onSound={()=>{}}/>))
 expect(mocks.select).toHaveBeenCalledOnce()
})
it('mounts the player only when the section approaches the viewport',async()=>{
 let intersect!:()=>void
 vi.stubGlobal('IntersectionObserver',class{
  constructor(callback:(entries:{isIntersecting:boolean}[])=>void){intersect=()=>callback([{isIntersecting:true}])}
  observe(){}disconnect(){}
 })
 await act(async()=>root.render(<HomeForYouSpotlight initialClip={clip}/>))
 expect(host.querySelector('[data-spotlight-deferred]')).not.toBeNull()
 expect(host.querySelector('[data-spotlight-ready]')).toBeNull()
 await act(async()=>intersect())
 // next/dynamic resolves on a later turn; assert after loading the player module.
 await act(async()=>{await import('./SpotlightContent');await new Promise(resolve=>setTimeout(resolve,20))})
 expect(host.querySelector('[data-spotlight-deferred]')).toBeNull()
 expect(host.querySelector('[data-spotlight-ready]')).not.toBeNull()
 vi.unstubAllGlobals()
})
