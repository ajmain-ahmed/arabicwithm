'use client'
import {cleanExploreGroups} from '@/app/lib/exploreGroupFilters'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import EnglishForYouSegment from './EnglishForYouSegment'
import { boundedRead } from '@/app/lib/readRecovery'

import { useEffect, useRef, useState, useCallback, useSyncExternalStore, type ReactNode } from 'react'
import { Alert, Box, Button, CircularProgress, IconButton, Skeleton, Typography, Popover, FormControlLabel, Switch, useMediaQuery } from '@mui/material'
import { FilterList, KeyboardArrowDown, KeyboardArrowUp, SettingsOutlined, VolumeOff, VolumeUp } from '@mui/icons-material'
import { fetchForYouClips, fetchForYouTranscript } from '@/app/actions/forYou'
import { displayArabic } from '@/app/lib/displayArabic'
import { segmentAtTime } from '@/app/lib/forYou'
import type { ForYouClip, ForYouToken, ForYouSegment } from '@/app/lib/forYou'
import { useForYouCache } from '@/store/forYouStore'
import useYouTubePlayer from '@/app/lib/useYouTubePlayer'
import { getExploreSoundPreference, subscribeToExploreSoundPreference, setExploreSoundPreference } from '@/app/lib/explore'

import { blockedForYouSources, excludeForYouSource } from '@/app/lib/forYouPlayback'
import TextSizeControl, { safeTextSize, TEXT_SCALES } from '@/app/components/settings-controls/TextSizeControl'
import {useForYouAdvance,useForYouMeter} from './ForYouMeterContext'
import MobileClipNavigator from './MobileClipNavigator'
import ShortFullSwitch from './ShortFullSwitch'
import {toolbarControlSx,toolbarRowSx} from './toolbarStyles'
import DesktopPlayerResize from './DesktopPlayerResize'
import MobileForYouPanel from './MobileForYouPanel'
import ForYouGroupFilter from './ForYouGroupFilter'

const sourceTranscripts = new Map<string, Promise<ForYouSegment[]>>()
export function clearForYouTranscripts(){sourceTranscripts.clear()}
const MAX_RETAINED_CLIPS = 60
// Match the reference's wide player while leaving space for transcript cards.
const MOBILE_PLAYER_HEIGHT = 'max(96px, min(56.25vw, 44dvh, calc(100dvh - var(--awm-navbar-height) - env(safe-area-inset-bottom, 0px) - 230px)))'

function prepareTranscript(source: string) {
  if (!sourceTranscripts.has(source)) {
    if (sourceTranscripts.size >= 20) sourceTranscripts.delete(sourceTranscripts.keys().next().value!)
    sourceTranscripts.set(source, boundedRead(fetchForYouTranscript(source)).catch(error => {
      sourceTranscripts.delete(source)
      throw error
    }))
  }
  return sourceTranscripts.get(source)!
}

interface TranscriptSettings { tashkeel: boolean; meanings: boolean; sentence: boolean; arabicSize?: number; englishSize?: number }
const DEFAULT_SETTINGS: TranscriptSettings = { tashkeel: true, meanings: true, sentence: true }

export function ForYouWords({ tokens, settings = DEFAULT_SETTINGS, time }: { tokens: ForYouToken[]; settings?: TranscriptSettings; time?:number }) {
  return <Box dir="rtl" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 2, py: 1 }}>
    {tokens.map((token, index) => <Box component="span" key={index} data-active-token={time !== undefined && token.start_seconds !== undefined && token.end_seconds !== undefined && token.start_seconds <= time && time < token.end_seconds ? 'true' : undefined} sx={{ minWidth:0,maxWidth:'100%',overflowWrap:'anywhere',borderRadius: 1, '&[data-active-token="true"]': { bgcolor: 'color-mix(in srgb, var(--awm-gold) 25%, transparent)' }, display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}>
      <Typography component="span" lang="ar" sx={{ color: 'inherit', fontFamily: 'var(--font-serif)', fontSize: { xs: `${1.8 * TEXT_SCALES[safeTextSize(settings.arabicSize)]}rem`, md: `${2.2 * TEXT_SCALES[safeTextSize(settings.arabicSize)]}rem` } }}>{displayArabic(token.arabic, settings.tashkeel)}</Typography>
      {settings.meanings && token.english && <Typography component="span" lang="en" dir="ltr" sx={{ color: 'inherit', opacity: .75, fontSize: `${.9 * TEXT_SCALES[safeTextSize(settings.englishSize)]}rem`, textAlign: 'center', overflowWrap: 'anywhere' }}>{token.english}</Typography>}
    </Box>)}
  </Box>
}

export function ClipPlayer({ clip, language = 'ar', desktopLanguageControl, mobileViewControl, leftControls, rightControls, mobileToolbar, mobileSwitcher, filterControl, navigation, settings, onUnavailable, full = false, suppliedSegments, modeControl, mobileModeControl, onComplete }: { language?:'ar'|'en'; desktopLanguageControl?:ReactNode; mobileViewControl?:ReactNode; onComplete?:()=>void; full?: boolean; suppliedSegments?: ForYouSegment[]; modeControl?: ReactNode; mobileModeControl?: ReactNode; navigation?: React.ComponentProps<typeof MobileForYouPanel>['navigation']; mobileSwitcher?: ReactNode; filterControl?: ReactNode; mobileToolbar?: ReactNode; settings: TranscriptSettings; clip: ForYouClip; leftControls?: ReactNode; rightControls?: ReactNode; onUnavailable:(source:string,code:number)=>void }) {
 const {t:awmT}=useWebsiteLocale()

  const samplePlayback=useForYouMeter()
  const canAdvance=useForYouAdvance()
  const inspectingSeek=useRef(false)
  const [followingSeek,setFollowingSeek]=useState(false)
  const completed=useRef(false)
  const isPhone = useMediaQuery('(max-width:899.95px)')
  const playerSizeRef=useRef<HTMLDivElement>(null)
  const [playerWidth,setPlayerWidth]=useState<number|null>(null)
  const [modeStart,setModeStart]=useState({full,start:clip.clip_start_ms/1000})
  const [time, setTime] = useState(clip.clip_start_ms / 1000)
  const [fetchedSegments,setSegments]=useState(clip.segments)
  const segments=suppliedSegments??fetchedSegments
  const [ended,setEnded]=useState(false)
  const [transcriptError,setTranscriptError]=useState('')
  useEffect(()=>{
    let active=true
    if(suppliedSegments||(!full&&!followingSeek&&(language!=='en'||clip.segments.every(line=>line.translation))))return
    void prepareTranscript(clip.video.id).then(rows=>{if(active&&rows.length)setSegments(rows)}).catch(()=>{if(active)setTranscriptError('Unable to load the full transcript. Reload this source to retry.')})
    return()=>{active=false}
  },[clip.video.id,clip.segments,suppliedSegments,full,language,followingSeek])
  const soundEnabled = useSyncExternalStore(subscribeToExploreSoundPreference, getExploreSoundPreference, () => true)
  if(modeStart.full!==full)setModeStart({full,start:full?time:Math.min(Math.max(time,clip.clip_start_ms/1000),clip.clip_end_ms/1000-.1)})
  const { wrapRef, isReady, isMuted, isPlaying, autoplayBlocked, playWithSound, mute, seekTo, seekToOnly, playVideo, pauseVideo, playbackRate, setPlaybackRate, getPlaybackRates, getSoundMuted, syncSoundIntent } = useYouTubePlayer(clip.video.youtube_id, updateTime, modeStart.start, { verifySoundState: isPhone, onNativeMuteChange:isPhone?muted=>setExploreSoundPreference(!muted):undefined, autoplay: true, muted: !soundEnabled, audibleAutoplay: true, mutedAutoplayFallback: true, endAt: full ? undefined : clip.clip_end_ms / 1000, requireTimeUpdates:true, inspectNativeSeeks:true, onSeekOutsideClip:outside=>{inspectingSeek.current=outside;setFollowingSeek(outside)}, onEnded:()=>{if(full)setEnded(true);else finishShort()}, onError:code=>onUnavailable(clip.video.youtube_id,code) })
  function updateTime(seconds:number){
    setTime(seconds)
    // Charge the final playback sample before deciding whether another clip may start.
    samplePlayback?.({time:seconds,playing:isReady&&isPlaying,rate:playbackRate??1,pause:pauseVideo})
    if(!full && !inspectingSeek.current && seconds>=clip.clip_end_ms/1000-.025)finishShort()
    if(seconds>=clip.clip_start_ms/1000 && seconds<clip.clip_end_ms/1000)setEnded(false)
  }
  function finishShort(){
    if(full||!onComplete){setEnded(true);return}
    if(completed.current||canAdvance?.()===false)return
    completed.current=true
    pauseVideo()
    onComplete()
  }
  useEffect(() => { if (!soundEnabled) mute() }, [soundEnabled, mute])
  const lastSoundGesture=useRef(-Infinity)
  const transcriptAudio=useCallback(()=>{
    if(!isPhone||!isReady)return
    syncSoundIntent?.()
    if(!getExploreSoundPreference()||(!autoplayBlocked&&!getSoundMuted()))return
    const now=performance.now();if(now-lastSoundGesture.current<100)return
    lastSoundGesture.current=now;playWithSound()
  },[isPhone,isReady,autoplayBlocked,getSoundMuted,playWithSound,syncSoundIntent])
  useEffect(()=>{
    if(!isPhone)return
    const enable=(event:Event)=>{
      if(!event.isTrusted||(event.target instanceof Element&&event.target.closest('button,a,input,textarea,select,[role="slider"],[contenteditable="true"]')))return
      transcriptAudio()
    }
    const events=['pointerdown','touchstart','touchmove','wheel','keydown'] as const
    for(const event of events)document.addEventListener(event,enable,{passive:true})
    return()=>{for(const event of events)document.removeEventListener(event,enable)}
  },[isPhone,transcriptAudio])
  useEffect(()=>{samplePlayback?.({time,playing:isReady&&isPlaying,rate:playbackRate??1,pause:pauseVideo})},[time,isReady,isPlaying,playbackRate,pauseVideo,samplePlayback])
  useEffect(()=>()=>{samplePlayback?.({time:0,playing:false,rate:1,pause:pauseVideo})},[samplePlayback,pauseVideo])
  const visibleClip = full||followingSeek ? {...clip,clip_start_ms:0,clip_end_ms:Math.max(...segments.map(s=>s.end_seconds),clip.clip_end_ms/1000)*1000} : clip
  const active = full || followingSeek || (time>=clip.clip_start_ms/1000 && time<clip.clip_end_ms/1000) ? segmentAtTime(segments,time) : undefined
  const rates=getPlaybackRates?.()??[1],rate=playbackRate??1
  const nextRate=rates[(Math.max(0,rates.indexOf(rate))+1)%rates.length]??1
  const sound=()=>{const muted=getSoundMuted?.()??isMuted;setExploreSoundPreference(muted);if(muted)playWithSound();else mute()}
  return <Box data-for-you-source={clip.video.youtube_id} sx={{ display: navigation?'flex':{xs:'flex',md:'block'}, flexDirection: 'column', flex: navigation?1:{xs:1,md:'initial'}, minHeight: 0 }}>

    {(full||followingSeek||language==='en')&&transcriptError&&<Alert severity="error">{transcriptError}</Alert>}
    {/* Outer box = positioning context for the out-of-frame controls. */}
    <Box ref={playerSizeRef} data-for-you-player sx={{ position: 'relative',mx:'auto', width:{xs:'100%',md:playerWidth===null?'min(100%, calc(max(270px, 100dvh - var(--awm-navbar-height) - 240px) * 16 / 9))':`min(100%, ${playerWidth}px, calc(max(270px, 100dvh - var(--awm-navbar-height) - 240px) * 16 / 9))`}, aspectRatio: { xs: 'auto', md: '16 / 9' }, height: { xs: MOBILE_PLAYER_HEIGHT, md: 'auto' }, flexShrink: 0 }}>
      <Box sx={{ position: 'relative', width: '100%', height: '100%', bgcolor: '#000', borderRadius: { xs: 0, md: '16px' }, overflow: 'hidden', border: { md: '1px solid rgba(255,255,255,0.08)' }, boxShadow: { md: '0 30px 80px rgba(0,0,0,0.55)' } }}>
        <Box ref={wrapRef} sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      </Box>
      {/* Cross-origin iframe events cannot bubble to the feed. Keep its header and
          timeline exposed; the middle surface supports navigation and play/pause. */}
      {navigation&&<Box data-feed-gesture-surface role="button" tabIndex={0} aria-label={awmT(isPlaying?'Pause video':'Play video')} onClick={()=>isPlaying?pauseVideo():playVideo()} onKeyDown={event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();if(isPlaying)pauseVideo();else playVideo()}}} sx={{position:'absolute',inset:'56px 0 38%',zIndex:1,touchAction:'pinch-zoom',cursor:'pointer','&:focus-visible':{outline:'2px solid var(--awm-gold)',outlineOffset:-2}}}/>}

      {navigation&&<Box sx={{display:{xs:'block',md:'none'},position:'absolute',inset:0,pointerEvents:'none',zIndex:2}}>
        <IconButton data-feed-nav aria-label={awmT('Previous video')} disabled={navigation.previousDisabled} onClick={navigation.previous} sx={{position:'absolute',top:'50%',left:8,transform:'translateY(-50%)',pointerEvents:'auto',width:44,height:44,color:'#fff',bgcolor:'rgba(0,0,0,.36)'}}><KeyboardArrowUp/></IconButton>
        <IconButton data-feed-nav aria-label={awmT('Next video')} disabled={navigation.nextDisabled} onClick={navigation.next} sx={{position:'absolute',top:'50%',right:8,transform:'translateY(-50%)',pointerEvents:'auto',width:44,height:44,color:'#fff',bgcolor:'rgba(0,0,0,.36)'}}><KeyboardArrowDown/></IconButton>
      </Box>}
      {leftControls}
      {rightControls}
    </Box>
    {isPhone&&autoplayBlocked&&soundEnabled&&<Typography role="status" sx={{color:"inherit",px:2,py:1,fontSize:13}}><UiText>{"Tap the video to play with sound."}</UiText></Typography>}
    {ended && <Box sx={{display:{xs:'none',md:'flex'},justifyContent:'center',mt:1}}><Button onClick={()=>{setEnded(false);seekTo(clip.clip_start_ms/1000)}} sx={{color:{md:'var(--awm-gold-light)'}}}><UiText>{"Replay clip"}</UiText></Button></Box>}
    <Box sx={{display:{xs:'none',md:'flex'},justifyContent:'center',alignItems:'center',position:'relative',minHeight:52}}>
      <Box sx={{position:'absolute',left:0,display:'flex',gap:.5}}>{desktopLanguageControl}{navigation&&<><IconButton aria-label={awmT('Previous video')} disabled={navigation.previousDisabled} onClick={navigation.previous} sx={{color:'#fff'}}><KeyboardArrowUp/></IconButton><IconButton aria-label={awmT('Next video')} disabled={navigation.nextDisabled} onClick={navigation.next} sx={{color:'#fff'}}><KeyboardArrowDown/></IconButton></>}</Box>
      <Box data-desktop-for-you-toolbar role="toolbar" aria-label={awmT('For You playback')} sx={{...toolbarRowSx,borderRadius:'16px'}}>
        {mobileSwitcher}{modeControl}{filterControl}
        <Button aria-label={awmT('Playback speed')} disabled={!isReady||rates.length<2} onClick={()=>setPlaybackRate(nextRate)} sx={{...toolbarControlSx,width:44,fontVariantNumeric:'tabular-nums'}}>{rate}{'\u00d7'}</Button>
        {mobileToolbar}
      </Box>
      <Box sx={{position:'absolute',right:0,display:'flex',alignItems:'center'}}><IconButton aria-label={isMuted?awmT('Unmute clip'):awmT('Mute clip')} disabled={!isReady} onClick={sound} sx={{color:'#fff'}}>{isMuted?<VolumeOff/>:<VolumeUp/>}</IconButton>{!isPhone&&<DesktopPlayerResize playerRef={playerSizeRef} onResize={setPlayerWidth}/>}</Box>
    </Box>
    <MobileForYouPanel language={language} onTranscriptInteraction={transcriptAudio} activeOnly={full||followingSeek} activeSegment={active} modeControl={mobileModeControl} clip={visibleClip} segments={segments} time={time} settings={settings} navigation={navigation} settingsButton={mobileToolbar} switcher={mobileViewControl??mobileSwitcher} filterControl={filterControl} muted={isMuted} onSound={() => { const actualMuted = getSoundMuted?.() ?? isMuted; setExploreSoundPreference(actualMuted); if(actualMuted) playWithSound(); else mute() }} ready={isReady} playing={isPlaying} onPlay={() => { if (!full && (time < clip.clip_start_ms / 1000 || time >= clip.clip_end_ms / 1000)) seekTo(clip.clip_start_ms / 1000); else playVideo() }} onPause={pauseVideo} onSeek={seekToOnly} rates={getPlaybackRates?.() ?? [1]} rate={playbackRate ?? 1} onRate={setPlaybackRate} />
    <Box data-desktop-clip-transcript data-feed-transcript sx={{display:{xs:'none',md:'block'},color:'#f5ede0',mt:2,minHeight:navigation?0:124,flex:navigation?1:undefined,overflowY:navigation?'auto':'visible',overscrollBehavior:'contain'}}>
      {(active ? [active] : []).map(line=><Box key={line.id} data-clip-line={line.id} data-active-segment={active?.id===line.id} sx={{p:1.5,mb:1,borderRadius:2,bgcolor:'rgba(212,168,67,.14)'}}>
        {language==='en'?<EnglishForYouSegment explore line={line} settings={settings} time={time}/>:<>
        {line.tokens.length?<ForYouWords tokens={line.tokens} settings={settings} time={time}/>:<Typography lang="ar" dir="rtl" sx={{color:'inherit',textAlign:'center',fontFamily:'var(--font-serif)',fontSize:`${2.2 * TEXT_SCALES[safeTextSize(settings.arabicSize)]}rem`}}>{displayArabic(line.original_text,settings.tashkeel)}</Typography>}
        {settings.sentence&&line.english_text&&<Typography lang="en" sx={{color:'inherit',textAlign:'center',fontSize:`${TEXT_SCALES[safeTextSize(settings.englishSize)]}rem`}}>{line.english_text}</Typography>}
        </>}

      </Box>)}
    </Box>
  </Box>
}

function ChevronNav({ onUp, onDown, upDisabled, downDisabled, hidden, sx }: { onUp: () => void; onDown: () => void; upDisabled: boolean; downDisabled: boolean; hidden?: 'mobile' | 'desktop'; sx?: object }) {
 const {t:awmT}=useWebsiteLocale()

  const button = (label: string, onClick: () => void, disabled: boolean, icon: ReactNode) => (
    <IconButton
      onClick={onClick}
      aria-label={awmT(label)}
      disabled={disabled}
      sx={{
        width: { xs: 44, md: 50 }, height: { xs: 44, md: 50 },
        color: { xs: 'var(--awm-gold)', md: '#fff' },
        bgcolor: { xs: 'rgba(184,134,11,0.12)', md: 'rgba(255,255,255,0.14)' },
        '&:hover': { bgcolor: { xs: 'rgba(184,134,11,0.22)', md: 'rgba(255,255,255,0.24)' } },
        '&:disabled': { color: { xs: 'var(--awm-muted-light)', md: 'rgba(255,255,255,0.3)' }, bgcolor: { xs: 'transparent', md: 'rgba(255,255,255,0.06)' } },
      }}
    >
      {icon}
    </IconButton>
  )
  return (
    <Box sx={{ display: hidden === 'mobile' ? { xs: 'none', md: 'flex' } : { xs: 'flex', md: 'none' }, flexDirection: 'column', gap: { xs: 0.75, md: 1.25 }, alignItems: 'center', flexShrink: 0, ...(sx ?? {}) }}>
      {button('Previous clip', onUp, upDisabled, <KeyboardArrowUp />)}
      {button('Next clip', onDown, downDisabled, <KeyboardArrowDown />)}
    </Box>
  )
}

/** Determinate loading state shown in place of the first clip: same page
    structure, with a skeleton video area and a 0-100% progress circle. The
    controls sit beside the skeleton exactly where they land once loaded. */
function ForYouLoading({ progress, leftControls, rightControls, mobileControls }: { progress: number; leftControls?: ReactNode; rightControls?: ReactNode; mobileControls?: ReactNode }) {
  return <Box>
    <Box sx={{ width: { xs: '100%', md: 'min(100%, 1800px)' }, mx: { md: 'auto' }, height: { xs: '100%', md: 'auto' }, position: 'relative', left:0 }}>
      <Box sx={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', bgcolor: '#000', borderRadius: { xs: 0, md: '16px' }, overflow: 'hidden', border: { md: '1px solid rgba(255,255,255,0.08)' } }}>
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          <Box sx={{ textAlign: 'center' }}>
            <CircularProgress variant="determinate" value={progress} size={58} sx={{ color: '#d4a843' }} />
            <Typography sx={{ mt: 1.25, fontFamily: 'var(--font-sans), sans-serif', fontSize: 12, fontWeight: 700, color: { xs: 'var(--awm-muted)', md: 'rgba(255,255,255,0.72)' } }}>{Math.round(progress)}%</Typography>
          </Box>
        </Box>
      </Box>
      {leftControls}
      {rightControls}
    </Box>
    <Box sx={{ mt: { xs: 2, md: 3 }, display: 'flex', justifyContent: 'center', gap: 3 }}>
      <Skeleton variant="text" width={180} height={30} />
      <Skeleton variant="text" width={120} height={30} />
    </Box>
    {mobileControls && <Box sx={{ mt: { xs: 3 }, display: { xs: 'flex', md: 'none' }, justifyContent: 'center', alignItems: 'center', gap: 1.5 }}>{mobileControls}</Box>}
  </Box>
}

export function Feed({ previewSegments, initialClips, railSwitcher, desktopControls, mobileSwitcher, filterControl, languageControl, mobileViewControl, groups = [], language = 'ar' }: { previewSegments?: ForYouSegment[]; mobileSwitcher?: ReactNode; filterControl?: ReactNode; groups?: string[]; languageControl?:ReactNode; mobileViewControl?:ReactNode; language?:'ar'|'en'; initialClips?: ForYouClip[]; switcher?: ReactNode; railSwitcher?: ReactNode; desktopControls?: (settings: ReactNode) => ReactNode }) {
 const {t:awmT}=useWebsiteLocale()

  const canAdvance=useForYouAdvance()
  const [full,setFull]=useState(false)
  const [movement,setMovement]=useState<1|-1>(1)
  useEffect(()=>{
    if(previewSegments)return
    const html=document.documentElement,previous=html.style.overflow
    html.style.overflow='hidden'
    return()=>{html.style.overflow=previous}
  },[previewSegments])
  const modeControl=()=> <ShortFullSwitch full={full} onChange={setFull}/>
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [settingsAnchor, setSettingsAnchor] = useState<HTMLElement|null>(null)
  useEffect(() => {
    let active = true
    queueMicrotask(() => { if (!active) return; try {
      const saved = JSON.parse(localStorage.getItem('awm-for-you-settings') ?? '{}')
      setSettings({ ...Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([key, value]) => [key, typeof saved[key] === 'boolean' ? saved[key] : value])), arabicSize:safeTextSize(saved.arabicSize),englishSize:safeTextSize(saved.englishSize) } as unknown as TranscriptSettings)
    } catch {} })
    return () => { active = false }
  }, [])
  function toggleSetting(key: 'tashkeel'|'meanings'|'sentence') {
    const next = { ...settings, [key]: !settings[key] }
    setSettings(next)
    try { localStorage.setItem('awm-for-you-settings', JSON.stringify(next)) } catch {}
  }
  function resizeText(key:'arabicSize'|'englishSize',value:number){ const next={...settings,[key]:safeTextSize(value)};setSettings(next);try{localStorage.setItem('awm-for-you-settings',JSON.stringify(next))}catch{} }
  /* Session cache: view switches restore clips, position, and exclusions. */
  const cachedClips = useForYouCache((state) => state.clips)
  const cachedIndex = useForYouCache((state) => state.index)
  const cachedExcluded = useForYouCache((state) => state.excluded)
  const setCache = useForYouCache((state) => state.setAll)
  const initial=(initialClips??(language==='ar'&&useForYouCache.getState().language==='en'?[]:cachedClips)).filter(clip=>!blockedForYouSources().has(clip.video.youtube_id)&&(previewSegments||language!=='ar'||clip.video.source_language!=='en'))
  const [clips, setClips] = useState<ForYouClip[]>(()=>initial)
  const loadStarted = useRef(initial.length>0)
  const [index, setIndex] = useState(()=>Math.min(cachedIndex,Math.max(0,initial.length-1))), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [excluded, setExcluded] = useState<number[]>(()=>[...new Set([...cachedExcluded,...clips.flatMap(clip=>clip.segments.map(segment=>segment.id))])])
  const [progress, setProgress] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const seenSources=useRef(new Set([...useForYouCache.getState().seenSources,...clips.map(clip=>clip.video.id)]))
  const seed=useRef(useForYouCache.getState().seed||crypto.randomUUID())
  const feedRef = useRef({ clips, index })
  useEffect(() => { feedRef.current = { clips, index } }, [clips, index])
  const advanceAfterLoad = useRef(false)

  useEffect(() => {
    if(!previewSegments){setCache(clips, index, excluded);useForYouCache.setState({seed:seed.current,seenSources:[...seenSources.current]})}
  }, [clips, index, excluded, setCache,previewSegments])
  // Clips are fetched lazily: the explore feed is the default view, so this
  // data is only requested the first time someone opens the For You view.
  useEffect(() => {
    if (loadStarted.current) return
    loadStarted.current = true
    void loadMore()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Ease the progress bar toward 90% while the initial request is in flight.
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => {
      setProgress((value) => Math.min(90, value + Math.max(0.6, (90 - value) * 0.07)))
    }, 120)
    return () => clearInterval(timer)
  }, [busy])

  const loadingRef=useRef(false)
  async function loadMore(advance = false) {
    if(previewSegments||canAdvance?.()===false)return
    if (advance) advanceAfterLoad.current = true
    if (loadingRef.current) return
    loadingRef.current=true
    setBusy(true); setError('')
    if (clips.length === 0) setProgress(0)
    const seen = new Set(excluded)
    try {
      // Fetch five results, excluding every buffered clip as well as history.
      const blocked=blockedForYouSources()
      let next:ForYouClip[]=[]
      // A cached first batch may contain only blocked sources. Exclude those
      // segment IDs and ask for another batch, with a finite retry budget.
      for(let attempt=0;attempt<8;attempt++){
        if(canAdvance?.()===false)return
        const batch=await boundedRead(fetchForYouClips(seed.current,[...seen].slice(-10000),[...seenSources.current].reverse().slice(0,10000),groups,language))
        if(canAdvance?.()===false)return
        next=batch.filter(clip=>!blocked.has(clip.video.youtube_id))
        if(next.length||!batch.length)break
        const before=seen.size
        batch.forEach(clip=>clip.segments.forEach(segment=>seen.add(segment.id)))
        if(seen.size===before)break
      }
      if(canAdvance?.()===false)return
      // Navigation can continue while this request is in flight. Preserve the
      // latest active clip, rather than jumping to the newly appended batch.
      const latest = feedRef.current
      const activeClip = latest.clips[latest.index]
      const usable=latest.clips.filter(clip=>!blockedForYouSources().has(clip.video.youtube_id))
      next = next.filter(clip => !blockedForYouSources().has(clip.video.youtube_id) && !usable.some(existing => existing.video.id === clip.video.id && existing.clip_start_ms === clip.clip_start_ms))
      setHasMore(next.length > 0)
      if (next.length) {
        next.forEach(clip=>seenSources.current.add(clip.video.id))
        next.forEach(clip=>clip.segments.forEach(segment=>seen.add(segment.id)))
        const merged = [...usable, ...next]
        const activeIndex = Math.max(0, usable.indexOf(activeClip))
        const target = advanceAfterLoad.current ? Math.min(activeIndex + 1, merged.length - 1) : activeIndex
        const trim = Math.min(target, Math.max(0, merged.length - MAX_RETAINED_CLIPS))
        setClips(merged.slice(trim))
        setIndex(target - trim)
      }
      setExcluded([...seen].slice(-10000))
      setProgress(100)
    } catch { setError('For You couldn’t load. Please try again.') } finally { advanceAfterLoad.current=false; loadingRef.current=false; setBusy(false) }
  }

  useEffect(() => {
    if (clips.length && index > 0 && index >= clips.length - 2 && hasMore) void loadMore()
    // A failed/empty request is retried by the next deliberate navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, clips.length, hasMore])

  function step(offset: 1 | -1) {
    if(canAdvance?.()===false)return
    setMovement(offset)
    setFull(false)
    if (offset === -1) {
      advanceAfterLoad.current = false
      setIndex((value) => Math.max(0, value - 1))
      return
    }
    if (index < clips.length - 1) setIndex(index + 1)
    else if(hasMore) void loadMore(true)
  }

  function unavailable(source:string,code:number){
    if(previewSegments){setError(`Preview player error ${code}: the video may be restricted or unavailable. Check the source URL and embedding permissions.`);return}
    setSettingsAnchor(null)
    excludeForYouSource(source,code)
    const remaining=clips.filter(clip=>clip.video.youtube_id!==source)
    const before=clips.slice(0,index).filter(clip=>clip.video.youtube_id!==source).length
    setClips(remaining);setIndex(Math.max(0,Math.min(before,remaining.length-1)))
    if(!remaining.length)void loadMore()
  }
  const settingsButton=<IconButton data-player-settings aria-label={awmT('Settings')} aria-expanded={!!settingsAnchor} onClick={event=>setSettingsAnchor(event.currentTarget)} sx={toolbarControlSx}><SettingsOutlined/></IconButton>
  const mobileSettingsButton=settingsButton
  const desktopRail=<Box sx={{display:{xs:'none',md:'flex'},flexDirection:'column',alignItems:'center',gap:1}}>{languageControl}{desktopControls?.(settingsButton)??<>{railSwitcher}{settingsButton}</>}{modeControl()}</Box>
  const initialLoading = clips.length === 0 && busy

  return <Box component="div" sx={{ minHeight: { md: 'calc(100dvh - var(--awm-navbar-height))' }, bgcolor: { xs: '#111d18', md: '#0a0c0b' }, pt: { xs: 0, md: 3 }, height: {xs:'calc(100dvh - var(--awm-navbar-height) - env(safe-area-inset-bottom, 0px))',md:previewSegments?'auto':'calc(100dvh - var(--awm-navbar-height) - env(safe-area-inset-bottom, 0px))'}, overflow:previewSegments?'visible':'hidden', pb: { xs: 0, md: 5 } }}>
    <Box sx={{ maxWidth: 2400, mx: 'auto', height: {xs:'100%',md:previewSegments?'auto':'100%'}, px: { xs: 0, sm: 0, md: 3 } }}>
      <Popover open={Boolean(settingsAnchor)} anchorEl={settingsAnchor} onClose={()=>setSettingsAnchor(null)} anchorOrigin={{vertical:'bottom',horizontal:'right'}} transformOrigin={{vertical:'top',horizontal:'right'}} slotProps={{paper:{sx:{p:2,width:'max-content',maxWidth:'calc(100vw - 32px)',borderRadius:'12px'}}}}>
        <Typography component="h2" sx={{fontWeight:600,mb:1}}><UiText>{"Settings"}</UiText></Typography>
        <TextSizeControl label={awmT("Arabic text size")} value={safeTextSize(settings.arabicSize)} onChange={value=>resizeText('arabicSize',value)}/>
        <TextSizeControl label={awmT("English text size")} value={safeTextSize(settings.englishSize)} onChange={value=>resizeText('englishSize',value)}/>
        <Box sx={{display:'flex',flexDirection:'column'}}>
          {([['tashkeel','Tashkīl'],['meanings','Inline word meanings'],['sentence','English sentence']] as const).map(([key,label])=><FormControlLabel key={key} label={label} control={<Switch checked={settings[key]} onChange={()=>toggleSetting(key)}/>}/>)}
        </Box>
        <Button onClick={()=>setSettingsAnchor(null)}><UiText>{"Done"}</UiText></Button>
      </Popover>
      <Box sx={{ mt: { xs: 0, md: .5 }, height: {xs:'100%',md:previewSegments?'auto':'100%'} }}>
        {error && <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" disabled={busy} onClick={()=>{seed.current=crypto.randomUUID();setHasMore(true);void loadMore()}}><UiText>{"Retry"}</UiText></Button>}><UiText>{error}</UiText></Alert>}
        {initialLoading
          ? <ForYouLoading
              mobileControls={mobileViewControl}
              progress={progress}
              leftControls={<ChevronNav hidden="mobile" onUp={() => undefined} onDown={() => undefined} upDisabled downDisabled sx={{ position: 'absolute', left: -66, top: '50%', transform: 'translateY(-50%)' }} />}

            />
          : clips[index]
            ? <Box sx={{ minWidth: 0, width: { xs: '100%', md: 'min(100%, 1800px)' }, mx: { md: 'auto' }, height: {xs:'100%',md:previewSegments?'auto':'100%'}, position: 'relative', left:0 }}>
                <MobileClipNavigator clipKey={`${clips[index].video.id}:${clips[index].clip_start_ms}`} movement={movement} disabled={!!previewSegments} canPrevious={index>0} canNext={index<clips.length-1||hasMore} busy={busy && index >= clips.length - 1} step={step}><ClipPlayer
                  key={`${index}:${clips[index].video.id}:${clips[index].clip_start_ms}`}
                  onComplete={previewSegments?undefined:()=>step(1)} full={full} suppliedSegments={previewSegments} modeControl={modeControl()} mobileModeControl={modeControl()} clip={clips[index]}
                  language={language} desktopLanguageControl={languageControl} onUnavailable={unavailable}
                  settings={settings}
                  navigation={previewSegments ? undefined : {previous:()=>step(-1),next:()=>step(1),previousDisabled:index===0,nextDisabled:(busy||!hasMore)&&index>=clips.length-1}}
                  mobileToolbar={mobileSettingsButton}
                  mobileSwitcher={mobileSwitcher} mobileViewControl={mobileViewControl} filterControl={filterControl}


                /></MobileClipNavigator>
              </Box>
            : <Box><Typography sx={{ textAlign: 'center', color: 'text.secondary' }}>{busy ? awmT("Loading clips…") : awmT("No more clips available.")}</Typography><Box sx={{display:{xs:"flex",md:"none"},justifyContent:"center",alignItems:"center",gap:1,pt:2}}>{mobileViewControl??mobileSwitcher}{filterControl}</Box></Box>}
      </Box>
      {!initialLoading && !clips[index] && <Box sx={{ display: { xs: 'none', md: 'flex' }, justifyContent: 'center', mt: 2 }}>{desktopRail}</Box>}

    </Box>
  </Box>
}

export default function ForYouFeed({guest=false,...props}: React.ComponentProps<typeof Feed>&{guest?:boolean}) {
 const {t}=useWebsiteLocale()
 const [groups,setGroups]=useState<string[]>(()=>cleanExploreGroups(useForYouCache.getState().groups))
 useEffect(()=>{const saved=useForYouCache.getState().groups,cleaned=cleanExploreGroups(saved);if(cleaned.length!==saved.length)useForYouCache.setState({groups:cleaned})},[])
 const [version,setVersion]=useState(0)
 return <Feed {...props} key={`${props.language??'ar'}:${version}`} groups={groups} filterControl={guest?<IconButton disabled aria-label={t('Filter content')} title={t('Sign in')} sx={toolbarControlSx}><FilterList/></IconButton>:<ForYouGroupFilter value={groups} onApply={value=>{useForYouCache.setState({clips:[],index:0,excluded:[],seenSources:[],seed:'',groups:value});setGroups(value);setVersion(v=>v+1)}}/>}/>
}
