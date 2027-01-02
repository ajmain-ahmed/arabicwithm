'use client'
import {UiText,useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'
import {useEffect} from 'react'
import {useSearchParams} from 'next/navigation'
import {Box,Button} from '@mui/material'
import {SwapHoriz} from '@mui/icons-material'
import ExploreFeed from './ExploreFeed'
import {type ExploreFeedBatch} from '@/app/lib/explore'
import {useAuth} from '@/app/AuthContext'
import ForYouAllowance from './ForYouAllowance'
import GuestForYouAllowance from './GuestForYouAllowance'
import ForYouFeed,{clearForYouTranscripts} from './ForYouFeed'
import {useForYouCache} from '@/store/forYouStore'
import {toolbarToggleSx} from './toolbarStyles'

type ExploreView='explore'|'foryou'
function ViewSwitch({view,onChange}:{view:ExploreView;onChange:(view:ExploreView)=>void}){
 const {t}=useWebsiteLocale()
 return <Box data-mobile-view-tools><Button data-view-toggle data-mobile-view-toggle aria-label={view==='foryou'?t('For You selected — switch to Explore'):t('Explore selected — switch to For You')} onClick={()=>onChange(view==='foryou'?'explore':'foryou')} sx={toolbarToggleSx}><SwapHoriz/>{t(view==='foryou'?'For You':'Explore')}</Button></Box>
}
export default function ExploreViews({initialSeed,initialBatch}:{initialView?:ExploreView;initialSeed:string;initialBatch:ExploreFeedBatch|null}){
 const {user,loading}=useAuth()
 const searchParams=useSearchParams()
 const view:ExploreView=(searchParams.get('view')??searchParams.get('tab'))==='foryou'?'foryou':'explore'
 const requestView=(next:ExploreView)=>{
  if(next===view)return
  // Preserve the existing URL-driven view and browser Back/Forward behavior.
  const url=new URL(window.location.href);url.searchParams.delete('tab');if(next==='foryou')url.searchParams.set('view',next);else url.searchParams.delete('view');window.history.pushState(null,'',url)
 }
 useEffect(()=>{
  if(useForYouCache.getState().sessionId!==initialSeed||useForYouCache.getState().language!=='ar'){
   clearForYouTranscripts()
   useForYouCache.setState({language:'ar',sessionId:initialSeed,seed:'',clips:[],index:0,excluded:[],seenSources:[],groups:[]})
  }
 },[initialSeed])
 const switcher=<ViewSwitch view={view} onChange={requestView}/>
 const feed=<ForYouFeed key={user?.id??'guest'} guest={!user} mobileViewControl={switcher} mobileSwitcher={switcher} language="ar"/>
 return <Box data-explore-viewport sx={{position:'relative','--awm-explore-switch-height':'0px','--awm-explore-mobile-height':'calc(100vh - var(--awm-navbar-height))','@supports(height:100dvh)':{'--awm-explore-mobile-height':'calc(100dvh - var(--awm-navbar-height))'}}}>
  {view==='explore'?<ExploreFeed mobileSwitcher={switcher} railTop={<Box sx={{display:{xs:'none',md:'block'}}}>{switcher}</Box>} initialSeed={initialSeed} initialBatch={initialBatch}/>:loading?<Box role="status" sx={{p:4,textAlign:'center'}}><UiText>{'Loading For You...'}</UiText></Box>:user?<ForYouAllowance key={user.id} onExplore={()=>requestView('explore')}>{feed}</ForYouAllowance>:<GuestForYouAllowance>{feed}</GuestForYouAllowance>}
 </Box>
}
