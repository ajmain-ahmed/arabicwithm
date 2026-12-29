'use client'
import { MEMBERSHIP_ENABLED } from '@/supabase/functions/_shared/membership'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react'
import {Alert,Box,Button,CircularProgress,Dialog,DialogActions,DialogContent,DialogTitle,Typography} from '@mui/material'
import {syncForYouUsage} from '@/app/actions/forYouUsage'
import {boundedRead} from '@/app/lib/readRecovery'
import PremiumPrompt from '@/app/components/PremiumPrompt'
import UpgradeButton from '@/app/components/UpgradeButton'
import {elapsedViewingMs,type PlaybackSample} from '@/app/lib/forYouMeter'

import {AdvanceContext,MeterContext,type PlayerSample} from './ForYouMeterContext'

/** One account lease and clock across clips and Short/Full. No visible timer. */
function ForYouAllowance({children,onExplore}:{children:ReactNode;onExplore:()=>void}){
 const {t:awmT}=useWebsiteLocale()

 const [admitted,setAdmitted]=useState(false)
 const [ready,setReady]=useState(false),[limited,setLimited]=useState(false),[error,setError]=useState(''),[upgrade,setUpgrade]=useState(false)
 const meter=useRef({lease:'',total:0,remaining:Infinity,unlimited:false,previous:null as PlaybackSample|null,pause:null as (()=>void)|null,blocked:true,busy:false})
 const pausing=useRef(false)
 const pausePlayback=useCallback(()=>{
  // The player can synchronously report its time from pauseVideo's state event.
  // That report still carries the previous render's playing=true value.
  if(pausing.current)return
  pausing.current=true
  try{meter.current.pause?.()}finally{pausing.current=false}
 },[])
 const canAdvance=useCallback(()=>!meter.current.blocked,[])
 const sample=useCallback(({time,playing,rate,pause}:PlayerSample)=>{
  const m=meter.current;m.pause=pause
  if(m.blocked){m.previous=null;if(playing)pausePlayback();return}
  if(m.unlimited)return
  const next={time,playing,rate,clock:performance.now()}
  const elapsed=elapsedViewingMs(m.previous,next)
  m.previous=next;m.total+=elapsed;m.remaining=Math.max(0,m.remaining-elapsed)
  if(m.remaining<=0){m.blocked=true;pausePlayback();setLimited(true)}
 },[pausePlayback])
 useEffect(()=>{
  let alive=true,inFlight=false,pendingRelease=false,failed=false
  const m=meter.current;m.lease=crypto.randomUUID()
  async function sync(acquire=false){
   if(inFlight)return
   if(m.unlimited&&!acquire)return
   inFlight=true
   const totalMs=Math.floor(m.total)
   try{
    const active=acquire||(!m.blocked&&!!m.previous?.playing&&performance.now()-m.previous.clock<1000)
    const result=await boundedRead(syncForYouUsage({lease:m.lease,totalMs,active}))
    if(!alive)return
    failed=false
    m.unlimited=result.unlimited
    m.remaining=result.unlimited?Infinity:Math.max(0,(result.remainingMs??0)-(m.total-totalMs))
    m.blocked=result.busy||m.remaining<=0
    m.busy=result.busy
    setLimited(!result.unlimited&&m.remaining<=0)
    setError(result.busy?'For You is playing in another tab or device. Pause it there, then retry.':'')
    if(m.blocked)pausePlayback()
    if(!m.blocked)setAdmitted(true)
    setReady(true)
   }catch{
    failed=true
    if(alive){m.blocked=true;pausePlayback();setError('Unable to verify For You access. Please retry.');setReady(true)}
   }finally{inFlight=false;if(pendingRelease){pendingRelease=false;release()}}
  }
  void sync(true)
  const timer=window.setInterval(()=>{if(!failed)void sync()},1000)
  const refresh=()=>{if(failed)setError('Checking For You access...');void sync(true)}
  const release=()=>{m.previous=null;pausePlayback();if(inFlight){pendingRelease=true;return}void syncForYouUsage({lease:m.lease,totalMs:Math.floor(m.total),active:false}).catch(()=>{})}
  window.addEventListener('account-access-changed',refresh)
  window.addEventListener('pagehide',release)
  return()=>{alive=false;window.clearInterval(timer);window.removeEventListener('account-access-changed',refresh);window.removeEventListener('pagehide',release);release()}
 },[pausePlayback])
 return <AdvanceContext.Provider value={canAdvance}><MeterContext.Provider value={sample}>
  <Box sx={{position:'relative',minHeight:'calc(100dvh - var(--awm-navbar-height))'}}>
   {!ready?<Box sx={{minHeight:'60dvh',display:'grid',placeItems:'center'}}><CircularProgress aria-label={awmT("Loading For You")}/></Box>:admitted?children:null}
   {error&&<Box sx={{position:'absolute',inset:0,zIndex:20,bgcolor:'background.default',p:3}}><Alert severity="info"><UiText>{error}</UiText></Alert><Button onClick={()=>window.dispatchEvent(new Event('account-access-changed'))}><UiText>{"Retry"}</UiText></Button><Button onClick={onExplore}><UiText>{"Continue on Explore"}</UiText></Button></Box>}
  </Box>
  <Dialog open={limited&&!upgrade} aria-labelledby="for-you-limit-title" maxWidth="xs" fullWidth>
   <DialogTitle id="for-you-limit-title"><UiText>{"Unlock unlimited For You"}</UiText></DialogTitle>
   <DialogContent><Typography><UiText>{"Upgrade to AWM Plus for unlimited For You viewing."}</UiText></Typography></DialogContent>
   <DialogActions sx={{flexDirection:'column',gap:1,p:3,'& > :not(style) ~ :not(style)':{ml:0}}}><UpgradeButton onClick={()=>setUpgrade(true)}/><Button fullWidth onClick={onExplore}><UiText>{"Continue on Explore"}</UiText></Button></DialogActions>
  </Dialog>
  <PremiumPrompt open={upgrade} onClose={()=>setUpgrade(false)}/>
 </MeterContext.Provider></AdvanceContext.Provider>
}

export default function LearningAllowance(props:Parameters<typeof ForYouAllowance>[0]){return MEMBERSHIP_ENABLED ? <ForYouAllowance {...props}/> : <>{props.children}</>}
