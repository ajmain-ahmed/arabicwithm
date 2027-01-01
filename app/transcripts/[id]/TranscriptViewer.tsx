'use client'
import LocalisedContent from '@/app/components/LocalisedContent'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'

import AwmPageError from '@/app/components/AwmPageError'
import {boundedRead} from '@/app/lib/readRecovery'
import EnglishForYouSegment from '@/app/explore/EnglishForYouSegment'
import {sourceLanguage} from '@/app/lib/transcriptSourceLanguage'
import {useState} from 'react'
import Link from 'next/link'
import {Alert,Box,Button,Container,Stack,Typography,IconButton} from '@mui/material'
import {SettingsOutlined} from '@mui/icons-material'
import PlayerSettingsPopover from '@/app/components/settings-controls/PlayerSettingsPopover'
import {useVideoTextSizes} from '@/app/lib/videoTextPreferences'
import {TEXT_SCALES} from '@/app/components/settings-controls/TextSizeControl'
import useYouTubePlayer from '@/app/lib/useYouTubePlayer'
import {downloadAdminTranscriptJson,loadAdminTranscript,loadPublicTranscript,loadUserTranscript,type TranscriptRow,type TranscriptSegment} from '@/app/actions/transcripts'
import {transcriptReturn,transcriptTime,type TranscriptOrigin} from '@/app/lib/transcriptNavigation'
export default function TranscriptViewer({video,initialSegments,start,origin='search'}:{video:TranscriptRow;initialSegments:TranscriptSegment[];start:number;origin?:TranscriptOrigin}){
 const {t:awmT}=useWebsiteLocale()
 const sizes=useVideoTextSizes()
 const [settingsAnchor,setSettingsAnchor]=useState<HTMLElement|null>(null)

 const englishSource=sourceLanguage(video.source_language)==='en'
 const [downloading,setDownloading]=useState(false)
 const back=transcriptReturn(origin),loader=origin==='admin'?loadAdminTranscript:origin==='imports'?loadUserTranscript:loadPublicTranscript
 const [segments,setSegments]=useState(initialSegments),[time,setTime]=useState(start),[busy,setBusy]=useState(false),[error,setError]=useState(''),[more,setMore]=useState(initialSegments.length===100)
 const [previousInitialSegments,setPreviousInitialSegments]=useState(initialSegments)
 if(previousInitialSegments!==initialSegments){setPreviousInitialSegments(initialSegments);setSegments(initialSegments);setMore(initialSegments.length===100)}
 const {wrapRef,seekTo,isReady,errorCode,retry}=useYouTubePlayer(video.youtube_id,setTime,start,{autoplay:false})
 async function loadEarlier(){setBusy(true);setError('');try{const first=segments[0]?.position??0;const data=await boundedRead(loader(video.id,Math.max(0,first-100)-1));if(!data)throw new Error('Transcript is no longer available.');setSegments(previous=>[...data.segments.filter(segment=>segment.position<first),...previous])}catch(e){console.error('[transcript read]',e);setError('Unable to load earlier transcript. Please retry.')}finally{setBusy(false)}}
 async function loadMore(){setBusy(true);setError('');try{const data=await boundedRead(loader(video.id,segments.at(-1)?.position??-1));if(!data)throw new Error('Transcript is no longer available.');setSegments(previous=>[...previous,...data.segments]);setMore(data.segments.length===100)}catch(e){console.error('[transcript read]',e);setError('Unable to load more transcript. Please retry.')}finally{setBusy(false)}}
 async function download(){setDownloading(true);setError('');try{
  const result=await downloadAdminTranscriptJson(video.id)
  const url=URL.createObjectURL(new Blob([result.json],{type:'application/json;charset=utf-8'}))
  const link=document.createElement('a');link.href=url;link.download=result.filename;document.body.appendChild(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
 }catch(e){console.error('[transcript download]',e);setError('Unable to download transcript. Please retry.')}finally{setDownloading(false)}}
 return <Container maxWidth="md" sx={{py:4}}><Stack spacing={2}><Button component={Link} href={back.href} sx={{alignSelf:'flex-start'}}><UiText>{back.label}</UiText></Button><Typography component="h1" variant="h4"><LocalisedContent original={video.title} arabic={video.titleAr}/></Typography>{origin==='admin'&&<Button disabled={downloading} onClick={()=>void download()} sx={{alignSelf:'flex-start'}}>{downloading?awmT("Downloading..."):awmT("Download JSON")}</Button>}<Typography>{video.channel}</Typography>
 <Box ref={wrapRef} sx={{width:'100%',aspectRatio:'16/9'}}/>{errorCode&&<Alert severity="warning" action={<Button onClick={retry}><UiText>{"Retry"}</UiText></Button>}><UiText>{"Unable to load YouTube playback."}</UiText></Alert>}
 <IconButton data-player-settings aria-label={awmT('Settings')} aria-expanded={!!settingsAnchor} onClick={event=>setSettingsAnchor(event.currentTarget)} sx={{alignSelf:'flex-end',width:44,height:44}}><SettingsOutlined/></IconButton>
 <PlayerSettingsPopover anchorEl={settingsAnchor} onClose={()=>setSettingsAnchor(null)}/>
 <Typography variant="body2">{awmT(englishSource?'Arabic translation:':'English translation:')}{' '}{awmT(video.translation_status)}</Typography>
 {origin==='imports'&&<Alert severity="info"><UiText>This is an AI-generated draft. Review the Arabic, translation, diacritics and estimated timestamps before relying on them.</UiText></Alert>}
 {video.quality_notes?.length?<Box component="details"><Typography component="summary" sx={{cursor:'pointer',fontWeight:600}}><UiText>Flags / Quality Notes</UiText> ({video.quality_notes.length})</Typography><Stack component="ul" sx={{pl:3}}>{video.quality_notes.map((note,index)=><Typography component="li" key={`${index}-${note}`} variant="body2">{note}</Typography>)}</Stack></Box>:null}
 {(segments[0]?.position??0)>0&&<Button disabled={busy} onClick={()=>void loadEarlier()}><UiText>{"Load earlier transcript"}</UiText></Button>}
 {segments.map(segment=>{const startMs=segment.start_ms??Math.round(segment.start_seconds*1000),endMs=segment.end_seconds===null?null:segment.end_ms??Math.round(segment.end_seconds*1000);return <Box key={segment.id} sx={{p:2,borderRadius:2,bgcolor:Math.round(time*1000)>=startMs&&(endMs===null?segment.position===segments.filter(s=>s.start_seconds<=time).at(-1)?.position:Math.round(time*1000)<endMs)?'var(--awm-cream)':'transparent'}}>
 <Button disabled={!isReady} onClick={()=>seekTo(startMs/1000)}>{transcriptTime(startMs)}</Button>{englishSource?<EnglishForYouSegment line={{tokens:segment.tokens??[],translation:segment.translation}} settings={{...sizes,meanings:true,sentence:true}} time={time}/>:<>{segment.tokens?.length?<EnglishForYouSegment arabicFirst line={{tokens:segment.tokens,original_text:segment.original_text,english_text:segment.english_text,translation:segment.english_text}} settings={{...sizes,meanings:true,sentence:false}} time={time}/>:<Typography dir="rtl" sx={{fontSize:`${1.5*TEXT_SCALES[sizes.arabicSize]}rem`,whiteSpace:'pre-wrap'}}>{segment.original_text}</Typography>}{segment.english_text&&<Typography lang="en" dir="ltr" sx={{whiteSpace:'pre-wrap',fontSize:`${TEXT_SCALES[sizes.englishSize]}rem`}}>{segment.english_text}</Typography>}</>}
 </Box>})}{error&&<AwmPageError/>}{more&&<Button disabled={busy} onClick={()=>void loadMore()}>{busy?awmT("Loading..."):awmT("Load more transcript")}</Button>}
 </Stack></Container>
}
