'use client'
import { MEMBERSHIP_ENABLED } from '@/supabase/functions/_shared/membership'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import {useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react'
import {Box,Button,CircularProgress,Typography} from '@mui/material'
import {createGuestForYouMeter,guestForYouExhausted,subscribeGuestForYou} from '@/app/lib/guestForYou'
import {AdvanceContext,MeterContext} from './ForYouMeterContext'

function openGuestAuth(mode:'register'|'signin'){
 window.dispatchEvent(new CustomEvent('open-auth-dialog',{detail:{mode,purpose:'Sign up or sign in to keep watching For You'}}))
}
function GuestForYouAllowance({children,home=false}:{children:ReactNode;home?:boolean}){
 const {t:awmT}=useWebsiteLocale()

 const exhausted=useSyncExternalStore<boolean|undefined>(subscribeGuestForYou,guestForYouExhausted,()=>undefined)
 const [current]=useState(createGuestForYouMeter)
 const previous=useRef<boolean|undefined>(undefined)
 useEffect(()=>{
  if(exhausted){current.stop();if(previous.current===false&&!home)openGuestAuth('signin')}
  previous.current=exhausted
 },[exhausted,current,home])
 useEffect(()=>{
  const hide=()=>{if(document.hidden)current.stop()}
  const leave=()=>current.stop()
  document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',leave)
  return()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',leave);current.stop()}
 },[current])
 if(exhausted===undefined)return <Box role="status" sx={{py:4,textAlign:'center'}}><CircularProgress size={24} aria-label={awmT("Loading preview")}/></Box>
 if(exhausted)return <Box data-guest-for-you-exhausted sx={{py:4,px:2,textAlign:'center'}}>
  <Typography component="h3" variant="h5">{home?awmT("Want more For You?"):awmT("Enjoying For You?")}</Typography>
  <Typography sx={{my:2}}><UiText>{"Sign up or sign in to"}</UiText>{' '}{home?awmT("watch more videos picked for you."):awmT("keep watching more videos picked for you.")}</Typography>
  <Box sx={{display:'flex',justifyContent:'center',gap:1,flexWrap:'wrap'}}><Button variant="contained" onClick={()=>openGuestAuth('register')}><UiText>{"Sign up"}</UiText></Button><Button onClick={()=>openGuestAuth('signin')}><UiText>{"Sign in"}</UiText></Button></Box>
 </Box>
 return <AdvanceContext.Provider value={current.canAdvance}><MeterContext.Provider value={current.sample}>{children}</MeterContext.Provider></AdvanceContext.Provider>
}

export default function LearningAllowance(props:Parameters<typeof GuestForYouAllowance>[0]){return MEMBERSHIP_ENABLED ? <GuestForYouAllowance {...props}/> : <>{props.children}</>}
