'use client'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import EnglishForYouSegment from '@/app/explore/EnglishForYouSegment'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Box,Button,Typography} from '@mui/material'
import {fetchHomeForYouSpotlight} from '@/app/actions/forYou'
import useYouTubePlayer from '@/app/lib/useYouTubePlayer'
import {segmentAtTime,type ForYouClip} from '@/app/lib/forYou'
import GuestForYouAllowance from '@/app/explore/GuestForYouAllowance'
import {useForYouMeter} from '@/app/explore/ForYouMeterContext'
import SpotlightPlayerFrame from './SpotlightPlayerFrame'

export type SoundControl={muted:boolean;ready:boolean;toggle:()=>void}
type SoundReporter=(control:SoundControl|null)=>void
function SpotlightPlayer({clip,onSound}:{clip:ForYouClip;onSound:SoundReporter}){
 const [time,setTime]=useState(clip.clip_start_ms/1000)
 const sample=useForYouMeter()
 const [requested,setRequested]=useState(false),[started,setStarted]=useState(false),[timedOut,setTimedOut]=useState(false)
 const clicked=useRef(false)
 const {wrapRef,isReady,isPlaying,playbackRate,pauseVideo,errorCode,retry,isMuted,getSoundMuted,mute,unMute,playWithSound}=useYouTubePlayer(clip.video.youtube_id,updateTime,clip.clip_start_ms/1000,{requireTimeUpdates:true,replayClipOnNativePlay:true,autoplay:false,muted:false,verifySoundState:true,endAt:clip.clip_end_ms/1000})
 const failed=errorCode!==null||timedOut
 const toggle=useCallback(()=>{
  const muted=getSoundMuted()
  if(muted)unMute();else mute()
 },[getSoundMuted,unMute,mute])
 useEffect(()=>{onSound({muted:isMuted,ready:isReady&&!failed,toggle});return()=>onSound(null)},[isMuted,isReady,failed,toggle,onSound])
 useEffect(()=>{if((isReady&&!requested)||isPlaying||started)return;const timer=setTimeout(()=>{console.error('[spotlight] Player readiness/playback deadline exceeded',{youtubeId:clip.video.youtube_id,isReady,requested});pauseVideo();setTimedOut(true)},15000);return()=>clearTimeout(timer)},[isReady,isPlaying,requested,started,clip.video.youtube_id,pauseVideo])
 function play(){if(clicked.current||!isReady)return;clicked.current=true;setRequested(true);playWithSound()}
 function retryPlayer(){clicked.current=false;setRequested(false);setStarted(false);setTimedOut(false);retry()}
 useEffect(()=>{if(errorCode!==null)console.error('[spotlight] YouTube player failed',{youtubeId:clip.video.youtube_id,errorCode})},[errorCode,clip.video.youtube_id])
 function updateTime(seconds:number){if(isPlaying)setStarted(true);setTime(seconds);sample?.({time:seconds,playing:isReady&&isPlaying,rate:playbackRate,pause:pauseVideo})}
 const line=segmentAtTime(clip.segments,time)
 return <>
  <SpotlightPlayerFrame videoId={clip.video.youtube_id} subtitle={clip.video.source_language==='en'&&line?<EnglishForYouSegment line={line} settings={{meanings:true,sentence:true}} time={time}/>:<>
   <Typography lang="ar" dir="rtl" sx={{fontFamily:'var(--font-serif)',fontSize:{xs:22,md:26},lineHeight:1.6,textAlign:'center'}}>{line?.original_text??'\u00a0'}</Typography>
   {line?.english_text&&<Typography lang="en" sx={{fontSize:13,color:'var(--awm-muted)',mt:.5,textAlign:'center'}}>{line.english_text}</Typography>}
  </>}><Box ref={wrapRef} data-spotlight-ready={isReady} data-spotlight-playing={isPlaying} data-spotlight-time={time} data-spotlight-start={clip.clip_start_ms/1000} data-spotlight-end={clip.clip_end_ms/1000} sx={{position:'absolute',inset:0}}/>
   {(!started||failed)&&<Box sx={{position:'absolute',inset:0,display:'grid',placeItems:'center',background:'var(--awm-cream)',zIndex:1}}>
    <Box component="img" src={`https://i.ytimg.com/vi/${clip.video.youtube_id}/hqdefault.jpg`} alt={clip.video.title} data-spotlight-poster sx={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',opacity:failed ? 0.35 : 1}}/>
    <Box sx={{position:'relative',textAlign:'center',p:1,bgcolor:'var(--awm-cream)',borderRadius:'10px'}}>
     {failed?<><Typography role="alert"><UiText>{"The preview could not load. Please retry or explore For You."}</UiText></Typography><Button onClick={retryPlayer}><UiText>{"Retry player"}</UiText></Button></>:<Button variant="contained" disabled={!isReady||requested} onClick={play}><UiText>{requested?"Starting video...":isReady?"Play":"Loading player..."}</UiText></Button>}
    </Box>
   </Box>}
  </SpotlightPlayerFrame>

 </>
}
function SpotlightContent({initialClip,initialError=false,discover=false,onSound}:{initialClip:ForYouClip|null;initialError?:boolean;discover?:boolean;onSound:SoundReporter}){
 const {t:awmT}=useWebsiteLocale()

 const [clip,setClip]=useState(initialClip),[error,setError]=useState(initialError),[busy,setBusy]=useState(discover&&!initialClip)
 const discovery=useRef<Promise<ForYouClip|null>|null>(null)
 useEffect(()=>{
  if(!discover||initialClip)return
  let active=true
  // Repeated effects share one request; late results cannot update an unmounted player.
  discovery.current??=fetchHomeForYouSpotlight()
  void discovery.current.then(next=>{if(active){setClip(next);setError(false)}}).catch(()=>{if(active)setError(true)}).finally(()=>{if(active)setBusy(false)})
  return()=>{active=false}
 },[discover,initialClip])
 async function retry(){setBusy(true);try{setClip(await fetchHomeForYouSpotlight());setError(false)}catch{setError(true)}finally{setBusy(false)}}
 return clip?<SpotlightPlayer key={`${clip.video.id}:${clip.clip_start_ms}`} clip={clip} onSound={onSound}/>:<Box role={error?'alert':'status'} sx={{py:2,textAlign:'center'}}>{busy?awmT("Loading a preview…"):error?awmT("The preview could not load. Please retry or explore For You."):awmT("No eligible Arabic preview is available right now. Explore more in For You.")}{error&&<Button disabled={busy} onClick={()=>void retry()}><UiText>{"Retry preview"}</UiText></Button>}</Box>
}
export default function DeferredSpotlightContent({ guest, ...props }: { guest: boolean; initialClip: ForYouClip | null; initialError?: boolean; discover?: boolean; onSound: SoundReporter }) {
 return guest ? <GuestForYouAllowance home><SpotlightContent {...props}/></GuestForYouAllowance> : <SpotlightContent {...props}/>
}
