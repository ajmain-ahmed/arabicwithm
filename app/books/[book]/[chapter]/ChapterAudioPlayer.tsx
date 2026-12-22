'use client'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import {Alert,Box,Button,CircularProgress,Collapse,IconButton,Paper,Typography,useMediaQuery} from '@mui/material'
import LtrSlider from '@/app/components/LtrSlider'
import { PauseRounded, PlayArrowRounded, RefreshRounded, VolumeUp } from '@mui/icons-material'
import { requestChapterAudioResult, saveAudioProgress, type ChapterAudioPlayback, type ChapterAudioSummary } from '@/app/actions/audiobooks'
import { type ChapterAudioTimings } from '@/app/lib/chapterAudioTimings'
import PremiumPrompt from '@/app/components/PremiumPrompt'
import { useAuth } from '@/app/AuthContext'
import useYouTubePlayer from '@/app/lib/useYouTubePlayer'
import { BOOK_LANGUAGE_STOP_EVENT } from '@/app/lib/bookReaderSettings'
import { usePlayerStore } from '@/store/playerStore'
import { useAudiobookStore } from '@/store/audiobookStore'
import BilingualAudioPlayer from './BilingualAudioPlayer'

type VideoControls = { play: () => void; pause: () => void; seek: (seconds: number) => void }

function YouTubeAudio({ playback, controlsRef, onPlaying, onTime, onDuration, rate, hideFrame = false }: {
  rate: number
  playback: Extract<ChapterAudioPlayback, { sourceType: 'youtube' }>
  controlsRef: RefObject<VideoControls | null>
  onDuration: (duration: number) => void
  onTime: (time: number) => void
  onPlaying: (playing: boolean) => void
  hideFrame?: boolean
}) {
  const { wrapRef, errorCode, retry, isReady, isPlaying, playWithSound, pauseVideo, seekToOnly, getDuration, setPlaybackRate, getPlaybackRates } = useYouTubePlayer(playback.videoId, onTime, playback.positionSeconds, { autoplay: true })
  useEffect(() => { if (isReady) setPlaybackRate(rate) }, [isReady, rate, setPlaybackRate])
  const unsupportedRate = isReady && !(getPlaybackRates?.() ?? [1]).includes(rate)
  useEffect(() => { controlsRef.current = { play: playWithSound, pause: pauseVideo, seek: seekToOnly }; return () => { controlsRef.current = null } }, [controlsRef, pauseVideo, playWithSound, seekToOnly])
  useEffect(() => { onPlaying(isPlaying) }, [isPlaying, onPlaying])
  useEffect(() => { const timer = setInterval(() => { const duration = getDuration?.() ?? 0; if (duration > 0) onDuration(duration) }, 1000); return () => clearInterval(timer) }, [getDuration, onDuration])
  const message = errorCode === 100 ? 'This YouTube video is private, removed, or unavailable.'
    : errorCode === 101 || errorCode === 150 ? 'The video owner has disabled embedded playback.'
      : 'YouTube could not play this video. Try again.'
  return <>
    <Box ref={wrapRef} sx={{ display: hideFrame ? 'none' : undefined, width: '100%', maxWidth: 480, aspectRatio: '16 / 9', overflow: 'hidden', borderRadius: '10px' }} />
    {errorCode !== null && <Alert severity="warning" action={<Button onClick={retry}><UiText>{"Retry YouTube"}</UiText></Button>}><UiText>{message}</UiText></Alert>}
    {unsupportedRate && <Alert severity="info"><UiText>{"This YouTube source does not support"}</UiText>{' '}{rate}<UiText>{"× playback."}</UiText></Alert>}
  </>
}

interface AudioLayout { button: ReactNode; player: ReactNode }
export interface ChapterAudioSeekRequest { revision: number; seconds: number }
interface Props {
  /* The selected narration summary, or null when the chapter has no audio.
     The component stays mounted either way so the surrounding reader chrome
     (settings dialog included) never remounts on a language switch. */
  audio: ChapterAudioSummary | null
  chapterTitle: string
  label?: string
  render?: (layout: AudioLayout) => ReactNode
  dedicated?: boolean
  bilingual?: boolean
  bilingualAudio?: { arabic: ChapterAudioSummary; english: ChapterAudioSummary }
  onPositionChange?: (seconds: number, timings: ChapterAudioTimings | null) => void
  onActiveChange?: (active: boolean) => void
  controlsRef?: RefObject<{ playPause: () => void } | null>
  seekRequest?: ChapterAudioSeekRequest | null
  pageStarts?: number[]
  blockCount?: number
}

function currentEpochMs(): number { return Date.now() }

const CONTROL_BUTTON_SX = {
  width: { xs: 32, md: 36 },
  height: { xs: 32, md: 36 },
  minWidth: { xs: 32, md: 36 },
  p: 0,
  flex: '0 0 auto',
  '& svg': { fontSize: { xs: 17, md: 20 } },
  color: 'inherit',
  border: '1px solid',
  borderColor: 'rgba(184,134,11,0.5)',
  '&.Mui-disabled': { color: 'inherit', opacity: 0.45 },
} as const

/** One media element owned by the reader; presentation never owns playback. */
export default function ChapterAudioPlayer({ audio, chapterTitle, label = 'Play Audio', render, dedicated, bilingual, bilingualAudio, onPositionChange, onActiveChange, controlsRef, seekRequest, pageStarts, blockCount }: Props) {
  const { user, loading: authLoading } = useAuth()
  const authKey = user?.id ?? 'signed-out'
  /* The reader session key intentionally excludes the narration language: a
     language switch resets playback via BOOK_LANGUAGE_STOP_EVENT without
     remounting the surrounding reader chrome. Dedicated Listen controls do
     not emit that event, so their session key includes language. */
  if (bilingual && bilingualAudio) return <BilingualAudioPlayer arabic={bilingualAudio.arabic} english={bilingualAudio.english} render={render} onPositionChange={onPositionChange} onActiveChange={onActiveChange} controlsRef={controlsRef} seekRequest={seekRequest} pageStarts={pageStarts} blockCount={blockCount} preferredLanguage={audio?.language ?? 'ar'} />
  if (!audio) return render ? render({ button: null, player: null }) : null
  return <AudioSession key={`${authKey}:${audio.chapterId}${dedicated ? `:${audio.language}` : ''}`} audio={audio} chapterTitle={chapterTitle} label={label} render={render} dedicated={dedicated} onPositionChange={onPositionChange} onActiveChange={onActiveChange} controlsRef={controlsRef} seekRequest={seekRequest} pageStarts={pageStarts} blockCount={blockCount} authKey={authKey} signedIn={Boolean(user)} authLoading={Boolean(authLoading)} />
}

function AudioSession({ audio, chapterTitle, label, render, dedicated, onPositionChange, onActiveChange, controlsRef, seekRequest, authKey, signedIn, authLoading }: Omit<Props, 'audio'> & { audio: ChapterAudioSummary; authKey: string; signedIn: boolean; authLoading: boolean }) {
 const {t:awmT}=useWebsiteLocale()
  const desktop = useMediaQuery('(min-width:900px)')
  const [expanded, setExpanded] = useState(false)

  const rate = usePlayerStore(state => state.audiobookRate)
  const cachePlayback = useAudiobookStore(state => state.cachePlayback)
  const readCachedPlayback = useAudiobookStore(state => state.readCachedPlayback)
  const recordProgress = useAudiobookStore(state => state.recordProgress)
  const markProgressSynced = useAudiobookStore(state => state.markProgressSynced)
  const flushProgressOutbox = useAudiobookStore(state => state.flushProgressOutbox)
  const [source, setSource] = useState<{ authKey: string; playback: ChapterAudioPlayback; expiresAt: number | null } | null>(null)
  const playback = source?.authKey === authKey ? source.playback : null
  const [position, setPosition] = useState(0)
  const audioDurationKey = `${audio.language}:${audio.durationSeconds ?? ''}`
  const [durationState, setDurationState] = useState({ key: audioDurationKey, value: audio.durationSeconds ?? 0 })
  const duration = durationState.key === audioDurationKey ? durationState.value : audio.durationSeconds ?? 0
  const setDuration = (value: number) => setDurationState({ key: audioDurationKey, value })
  const [loading, setLoading] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const [upgrade, setUpgrade] = useState(false)
  const audioRef = useRef<HTMLAudioElement>(null)
  const videoRef = useRef<VideoControls | null>(null)
  const lastSavedRef = useRef(0)
  const resumeRef = useRef<number | null>(null)
  const pendingSeekRef = useRef<number | null>(null)
  const playRequestedRef = useRef(false)
  const requestRef = useRef({ revision: 0 })
  const busyRef = useRef(false)
  const loadPlaybackRef = useRef<() => Promise<void>>(async () => {})
  const seekToRef = useRef<(seconds: number) => void>(() => {})
  const persistSeekRef = useRef<(seconds: number) => void>(() => {})
  const progressQueueRef = useRef<Promise<void>>(Promise.resolve())
  const queueProgressRef = useRef<(seconds: number, completed?: boolean) => void>(() => {})

  useEffect(() => {
    if (authKey === 'signed-out') return
    const flush = () => { void flushProgressOutbox(authKey) }
    flush()
    window.addEventListener('online', flush)
    return () => window.removeEventListener('online', flush)
  }, [authKey, flushProgressOutbox])

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate
  }, [rate, playback])

  useEffect(() => {
    const request = requestRef.current
    return () => { request.revision++; busyRef.current = false; playRequestedRef.current = false; pendingSeekRef.current = null }
  }, [authKey, audio.chapterId, audio.language])

  useEffect(() => {
    const element = audioRef.current
    return () => {
      if (!element) return
      element.pause()
      queueProgressRef.current(element.currentTime, false)
    }
  }, [authKey, audio.chapterId, audio.language, playback?.sourceType])

  useEffect(()=>{
    const stop=()=>{
      requestRef.current.revision++
      playRequestedRef.current=false;busyRef.current=false;resumeRef.current=null;pendingSeekRef.current=null
      audioRef.current?.pause();videoRef.current?.pause()
      setPlaying(false);setLoading(false);setSource(null);setPosition(0);onPositionChange?.(0,null)
      if('mediaSession' in navigator) navigator.mediaSession.playbackState='paused'
    }
    window.addEventListener(BOOK_LANGUAGE_STOP_EVENT,stop)
    return()=>window.removeEventListener(BOOK_LANGUAGE_STOP_EVENT,stop)
  },[onPositionChange])

  async function startMedia(element: HTMLAudioElement) {
    try { await element.play(); setError('') }
    catch (cause) {
      if (cause instanceof DOMException && cause.name === 'NotAllowedError') setError('Tap the play button to begin listening.')
      else setError('Audio couldn\'t be played. Tap to retry.')
    }
  }

  async function loadPlayback() {
    if (busyRef.current) return
    busyRef.current = true
    const request = ++requestRef.current.revision
    setLoading(true); setError('')
    if (audioRef.current) { resumeRef.current = audioRef.current.currentTime; audioRef.current.pause() }
    try {
      const cached = readCachedPlayback(authKey, audio.chapterId, audio.language)
      if (cached) {
        setSource({ authKey, playback: cached.playback, expiresAt: cached.expiresAt })
        return
      }
      const result = await requestChapterAudioResult(audio.chapterId, audio.language)
      if (request !== requestRef.current.revision) return
      if (result.status === 'upgrade') { playRequestedRef.current = false; setUpgrade(true) }
      else if (result.status === 'error') { playRequestedRef.current = false; setError(result.message) }
      else {
        const expiresAt = result.playback.sourceType === 'supabase_storage' && result.playback.expiresIn > 0 ? currentEpochMs() + result.playback.expiresIn * 1000 - 30_000 : null
        cachePlayback(authKey, audio.chapterId, audio.language, result.playback, expiresAt)
        setSource({ authKey, playback: result.playback, expiresAt })
        // A retry can return the same signed URL; explicitly reload a failed
        // element in that case while retaining the reader's saved position.
        if (result.playback.sourceType === 'supabase_storage' && audioRef.current?.getAttribute('src') === result.playback.url) audioRef.current.load()
      }
    } catch { if (request === requestRef.current.revision) setError('Audio couldn\'t be loaded. Tap to retry.') }
    finally { if (request === requestRef.current.revision) { busyRef.current = false; setLoading(false) } }
  }

  function togglePlayback() {
    if (!signedIn) { setUpgrade(true); return }
    if (playing) { audioRef.current?.pause(); videoRef.current?.pause(); return }
    if (playback?.sourceType === 'youtube') { videoRef.current?.play(); return }
    if (audioRef.current && playback && !audioRef.current.error && (source?.expiresAt == null || currentEpochMs() < source.expiresAt)) {
      void startMedia(audioRef.current)
      return
    }
    playRequestedRef.current = true
    void loadPlayback()
  }

  useEffect(() => { onActiveChange?.(Boolean(playback)) }, [playback, onActiveChange])
  useEffect(() => {
    if (controlsRef) controlsRef.current = { playPause: togglePlayback }
    return () => { if (controlsRef) controlsRef.current = null }
  }, [controlsRef, playback, playing, togglePlayback])

  function seekTo(seconds: number) {
    if (audioRef.current) audioRef.current.currentTime = seconds
    videoRef.current?.seek(seconds)
    setPosition(seconds)
    onPositionChange?.(seconds, playback?.timings ?? null)
  }

  function queueProgress(seconds: number, completed = false) {
    const updatedAt = recordProgress(authKey, audio.chapterId, audio.language, seconds, completed)
    const request = progressQueueRef.current.catch(() => {}).then(async () => {
      try {
        await saveAudioProgress(audio.chapterId, seconds, completed, audio.language, authKey)
        markProgressSynced(authKey, audio.chapterId, audio.language, updatedAt)
      } catch {
        // The outbox retains the entry for a later online retry.
      }
    })
    progressQueueRef.current = request
    void request.catch(() => {})
  }

  function persistSeek(seconds: number) {
    queueProgress(seconds, false)
  }

  useEffect(() => { loadPlaybackRef.current = loadPlayback; seekToRef.current = seekTo; persistSeekRef.current = persistSeek; queueProgressRef.current = queueProgress })
  useEffect(() => {
    if (!seekRequest) return
    pendingSeekRef.current = seekRequest.seconds
    if (!playback?.timings) {
      pendingSeekRef.current = seekRequest.seconds
      if (!busyRef.current) void loadPlaybackRef.current()
      return
    }
    let active = true
    queueMicrotask(() => { if (active) { seekToRef.current(seekRequest.seconds); persistSeekRef.current(seekRequest.seconds) } })
    return () => { active = false }
  }, [seekRequest, playback?.timings])

  useEffect(() => {
    if (!playback || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return
    const metadata = new MediaMetadata({ title: chapterTitle, artist: audio.narrator ?? 'ArabicWithM', album: 'ArabicWithM Audiobooks' })
    navigator.mediaSession.metadata = metadata
    return () => { if (navigator.mediaSession.metadata === metadata) navigator.mediaSession.metadata = null }
  }, [audio.narrator, chapterTitle, playback])

  const savePosition = (completed = false) => {
    const element = audioRef.current
    if (!element) return
    queueProgress(completed ? 0 : element.currentTime, completed)
  }

  function formatTime(seconds: number) { return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` }

  const button = dedicated
    ? <Button data-reader-audio-trigger disabled={loading || authLoading} onClick={togglePlayback}
        startIcon={playing ? <PauseRounded /> : <PlayArrowRounded />}
        sx={{ minHeight: 44, width: '100%', px: 2, color: 'var(--awm-white)', bgcolor: 'var(--awm-forest)', textTransform: 'none', fontFamily: 'var(--font-sans), sans-serif' }}>
        {authLoading ? awmT("Checking account…") : loading ? awmT("Preparing audio…") : playing ? awmT("Pause Audio") : label}
      </Button>
    : <Button data-reader-audio-trigger aria-expanded={expanded} aria-controls="reader-audio-panel" disabled={loading || authLoading} onClick={() => setExpanded(value => !value)}
        startIcon={<VolumeUp />}
        sx={{
          display: { xs: 'none', md: 'inline-flex' }, borderRadius: '9999px 0 0 9999px !important', minHeight: 44, px: 2,
          color: expanded ? '#fff' : '#fff',
          bgcolor: expanded ? '#b8860b' : 'rgba(255,255,255,.08)',
          border: '1px solid',
          borderColor: expanded ? '#b8860b' : 'rgba(255,255,255,.25)',
          textTransform: 'none', fontFamily: 'var(--font-sans), sans-serif',
        }}>
        {authLoading ? awmT("Checking account…") : awmT("Audio")}
      </Button>

  const mediaAudio = playback?.sourceType === 'supabase_storage'
    ? <audio ref={audioRef} controls={false} preload="metadata" src={playback.url}
        onLoadedMetadata={event => {
          const element = event.currentTarget
          element.playbackRate = rate
          const pendingSeek = pendingSeekRef.current
          const position = pendingSeek ?? resumeRef.current ?? playback.positionSeconds
          if (Number.isFinite(element.duration)) element.currentTime = Math.min(position, Math.max(0, element.duration - 1))
          setDuration(Number.isFinite(element.duration) ? element.duration : audio.durationSeconds ?? 0)
          setPosition(element.currentTime)
          onPositionChange?.(element.currentTime, playback.timings)
          if (pendingSeek !== null) { pendingSeekRef.current = null; persistSeekRef.current(element.currentTime) }
          resumeRef.current = null
          lastSavedRef.current = Math.floor(element.currentTime)
          if (playRequestedRef.current) { playRequestedRef.current = false; void startMedia(element) }
        }}
        onPlay={() => setPlaying(true)}
        onTimeUpdate={event => { const time = event.currentTarget.currentTime; setPosition(time); onPositionChange?.(time, playback.timings); const second = Math.floor(time); if (Math.abs(second - lastSavedRef.current) >= 10) { lastSavedRef.current = second; savePosition() } }}
        onPause={() => { setPlaying(false); savePosition() }} onEnded={() => { setPlaying(false); savePosition(true) }}
        onError={() => { setPlaying(false); setError('Audio couldn\'t be loaded. Tap to retry.') }} style={{ display: 'none' }} />
    : null
  const mediaYouTube = playback?.sourceType === 'youtube'
    ? <YouTubeAudio playback={playback} rate={rate} hideFrame={!dedicated} controlsRef={videoRef} onPlaying={setPlaying} onDuration={setDuration} onTime={time => {
        setPosition(time)
        onPositionChange?.(time, playback.timings)
        if (Math.abs(time - lastSavedRef.current) >= 10) { lastSavedRef.current = time; queueProgress(time, false) }
      }} />
    : null

  const player = dedicated
    ? (playback || error) ? <Paper component="section" aria-label={awmT("Chapter audio")} elevation={0} sx={{ p: 1.5, minWidth: 0, borderRadius: 0, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'var(--awm-white)' }}>
        {mediaAudio}
        {mediaYouTube}
        {dedicated && <Box sx={{ px: 1, pt: 1 }}>
          <LtrSlider aria-label={awmT("Audiobook position")} min={0} max={duration || 1} step={1} value={Math.min(position, duration || 1)} disabled={!playback || !duration} onChange={(_, value) => {
            seekTo(value as number)
          }} onChangeCommitted={(_, value) => persistSeek(value as number)} sx={{ color: 'var(--awm-gold)', py: 2 }} />
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><Typography sx={{ fontSize: 13 }}>{formatTime(position)}</Typography><Typography sx={{ fontSize: 13 }}>{formatTime(duration)}</Typography></Box>
        </Box>}
        {error && <Alert severity="info" action={<Button startIcon={<RefreshRounded />} onClick={() => { playRequestedRef.current = true; void loadPlayback() }}><UiText>{"Retry audio"}</UiText></Button>}><UiText>{error}</UiText></Alert>}
      </Paper> : null
    : <Collapse in={!desktop || expanded} timeout={260} unmountOnExit={false}>
      <Box
        id="reader-audio-panel"
        component="section"
        aria-label={awmT("Chapter audio")}
        sx={{
          position: { xs: 'fixed', md: 'static' }, transform: { xs: 'none', md: 'translateY(4px)' }, left: { xs: 0, md: 'auto' }, right: { xs: 0, md: 'auto' }, bottom: { xs: 0, md: 'auto' }, zIndex: 1201,
          mt: { xs: 0, md: 1.5 }, mb: { xs: 0, md: 0.25 }, mx: { xs: 0, md: 1.5 },
          px: { xs: 1.5, sm: 3, md: 3 }, pt: { xs: 1, md: 1 },
          pb: { xs: 'calc(8px + env(safe-area-inset-bottom))', md: 1 },
          color: 'var(--awm-bark)', bgcolor: 'var(--awm-white)',
          backgroundImage: { xs: 'none', md: `url("data:image/svg+xml,%3Csvg width='6' height='6' viewBox='0 0 6 6' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M5 0h1L0 6V5zM6 5v1H5z' fill='%23d4a843' fill-opacity='.08'/%3E%3C/svg%3E")` },
          borderTop: { xs: '1px solid color-mix(in srgb, var(--awm-gold) 28%, transparent)', md: 0 },
          borderRadius: { xs: 0, md: '9999px' },
          boxShadow: { xs: '0 -8px 30px rgba(44,26,14,0.12)', md: 'none' },
        }}
      >
        <Box sx={{ width: '100%', maxWidth: 'none', mx: 'auto', display: 'flex', alignItems: 'center', gap: { xs: 1.5, md: 2.5 }, minWidth: 0 }}>
          <IconButton aria-label={playing ? awmT("Pause audio") : awmT("Play audio")} onClick={togglePlayback} disabled={loading || authLoading} sx={{ ...CONTROL_BUTTON_SX, width: { xs: 32, md: 40 }, height: { xs: 32, md: 40 }, minWidth: { xs: 32, md: 40 } }}>
            {loading ? <CircularProgress size={16} sx={{ color: 'currentColor' }} /> : playing ? <PauseRounded /> : <PlayArrowRounded />}
          </IconButton>
          <Box sx={{ position: 'relative', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', height: { xs: 32, md: 40 } }}>
            <LtrSlider
              aria-label={awmT("Audio position")}
              min={0}
              max={duration || 1}
              step={1}
                value={Math.min(position, duration || 1)}
              disabled={!playback || !duration}
              onChange={(_, value) => seekTo(value as number)}
              onChangeCommitted={(_, value) => persistSeek(value as number)}
              sx={{ width: '100%', minWidth: 60, height: 8, py: 0, alignSelf: 'center', marginBottom: 0, color: '#b8860b', '& .MuiSlider-thumb': { width: 14, height: 14 }, '& .MuiSlider-track, & .MuiSlider-rail': { height: 4 } }}
            />
            <Typography sx={{ display: 'block', position: 'absolute', right: 0, top: 'calc(50% + 6px)', fontFamily: 'var(--font-sans), sans-serif', fontSize: { xs: 9, md: 12 }, lineHeight: 1, color: 'var(--awm-muted)', whiteSpace: 'nowrap' }}>
              {formatTime(position)} / {formatTime(duration)}
            </Typography>
          </Box>
        </Box>
        {error && <Box sx={{ position: 'absolute', left: { xs: 1, md: 2 }, right: { xs: 1, md: 2 }, bottom: '100%' }}>
          <Alert severity="info" sx={{ py: 0, alignItems: 'center' }} action={<Button startIcon={<RefreshRounded />} onClick={() => { playRequestedRef.current = true; void loadPlayback() }}><UiText>{"Retry audio"}</UiText></Button>}><UiText>{error}</UiText></Alert>
        </Box>}
        {mediaAudio}
        {mediaYouTube}
      </Box>
    </Collapse>
  return <>
    {render ? render({ button, player }) : <Box>{button}{player}</Box>}
    <PremiumPrompt key={authKey} open={upgrade} onClose={() => setUpgrade(false)} reason="Audiobook playback is available with AWM+." />
  </>
}
