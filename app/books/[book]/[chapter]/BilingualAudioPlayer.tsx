'use client'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import {Alert,Box,Button,Collapse,IconButton,Paper,Typography,useMediaQuery} from '@mui/material'
import LtrSlider from '@/app/components/LtrSlider'
import { PauseRounded, PlayArrowRounded, RefreshRounded, VolumeUp } from '@mui/icons-material'
import { requestChapterAudioResult, saveAudioProgress, type ChapterAudioPlayback, type ChapterAudioSummary } from '@/app/actions/audiobooks'
import { bilingualItemAtTime, bilingualTimelinePosition, buildBilingualTimeline, type BilingualTimelineItem } from '@/app/lib/bilingualAudio'
import { type ChapterAudioTimings } from '@/app/lib/chapterAudioTimings'
import PremiumPrompt from '@/app/components/PremiumPrompt'
import { useAuth } from '@/app/AuthContext'
import { usePlayerStore } from '@/store/playerStore'
import { useAudiobookStore } from '@/store/audiobookStore'

interface AudioLayout { button: ReactNode; player: ReactNode }
type StoragePlayback = Extract<ChapterAudioPlayback, { sourceType: 'supabase_storage' }>

export default function BilingualAudioPlayer({ arabic, english, render, onPositionChange, onActiveChange, controlsRef, seekRequest, preferredLanguage = 'ar' }: {
  arabic: ChapterAudioSummary
  english: ChapterAudioSummary
  render?: (layout: AudioLayout) => ReactNode
  onPositionChange?: (seconds: number, timings: ChapterAudioTimings | null) => void
  onActiveChange?: (active: boolean) => void
  controlsRef?: RefObject<{ playPause: () => void } | null>
  seekRequest?: { revision: number; seconds: number } | null
  pageStarts?: number[]
  blockCount?: number
  preferredLanguage?: 'ar' | 'en'
}) {
 const {t:awmT}=useWebsiteLocale()
  const desktop = useMediaQuery('(min-width:900px)')
  const [expanded, setExpanded] = useState(false)

  const { user, loading: authLoading } = useAuth()
  const authKey = user?.id ?? 'signed-out'
  const signedIn = Boolean(user)
  const rate = usePlayerStore(state => state.audiobookRate)
  const readCachedPlayback = useAudiobookStore(state => state.readCachedPlayback)
  const cachePlayback = useAudiobookStore(state => state.cachePlayback)
  const [sources, setSources] = useState<{ authKey: string; ar: StoragePlayback; en: StoragePlayback } | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [upgrade, setUpgrade] = useState(false)
  const arabicRef = useRef<HTMLAudioElement>(null)
  const englishRef = useRef<HTMLAudioElement>(null)
  const playingRef = useRef(false)
  const playRequestedRef = useRef(false)
  const busyRef = useRef(false)
  const lastSavedRef = useRef(0)
  const timeline = useMemo(() => {
    if (!sources || sources.authKey !== authKey) return null
    return buildBilingualTimeline(sources.ar.timings ?? arabic.timings ?? null, sources.en.timings ?? english.timings ?? null)
  }, [sources, authKey, arabic.timings, english.timings])
  const activeItem = timeline?.items[activeIndex] ?? null
  const activeRef = activeItem?.language === 'en' ? englishRef : arabicRef

  function currentEpochMs(): number { return Date.now() }

  function savePosition(completed = false) {
    if (!signedIn || !activeItem) return
    const element = activeRef.current
    if (!element) return
    void saveAudioProgress(activeItem.language === 'ar' ? arabic.chapterId : english.chapterId, completed ? 0 : element.currentTime, completed, activeItem.language, authKey).catch(() => {})
  }

  function setMediaTime(item: BilingualTimelineItem, mediaSeconds: number) {
    const element = item.language === 'ar' ? arabicRef.current : englishRef.current
    if (!element) return
    if (Math.abs(element.currentTime - mediaSeconds) > 0.05) element.currentTime = mediaSeconds
    const timings = item.language === 'ar' ? sources?.ar.timings ?? arabic.timings ?? null : sources?.en.timings ?? english.timings ?? null
    setPosition(bilingualTimelinePosition(item, mediaSeconds))
    onPositionChange?.(mediaSeconds, timings)
  }

  function advance() {
    if (!timeline || !activeItem) return
    if (activeIndex >= timeline.items.length - 1) {
      playingRef.current = false
      setPlaying(false)
      setPosition(timeline.timings.durationMs / 1000)
      savePosition(true)
      return
    }
    const next = activeIndex + 1
    setActiveIndex(next)
    setMediaTime(timeline.items[next], timeline.items[next].startMs / 1000)
    if (playingRef.current) playRequestedRef.current = true
  }

  useEffect(() => {
    if (!activeItem || !playRequestedRef.current) return
    const element = activeRef.current
    if (!element) return
    playRequestedRef.current = false
    element.currentTime = activeItem.startMs / 1000
    void element.play().catch(() => setError('Audio couldn’t be played. Tap to retry.'))
  }, [activeItem, activeRef])

  useEffect(() => {
    for (const element of [arabicRef.current, englishRef.current]) if (element) element.playbackRate = rate
  }, [rate, sources])

  useEffect(() => {
    if (!seekRequest || !timeline) return
    const index = timeline.items.findIndex(item => item.language === preferredLanguage && item.startMs / 1000 >= seekRequest.seconds - 0.001)
    if (index < 0) return
    queueMicrotask(() => {
      setActiveIndex(index)
      setMediaTime(timeline.items[index], timeline.items[index].startMs / 1000)
      if (playingRef.current) playRequestedRef.current = true
    })
  }, [seekRequest, timeline, preferredLanguage])

  useEffect(() => () => {
    arabicRef.current?.pause()
    englishRef.current?.pause()
    playingRef.current = false
  }, [authKey])

  async function requestSource(summary: ChapterAudioSummary): Promise<StoragePlayback> {
    const cached = readCachedPlayback(authKey, summary.chapterId, summary.language)
    if (cached) return cached.playback as StoragePlayback
    const result = await requestChapterAudioResult(summary.chapterId, summary.language)
    if (result.status === 'upgrade') throw new Error('upgrade')
    if (result.status === 'error') throw new Error(result.message)
    if (result.playback.sourceType !== 'supabase_storage') throw new Error('Bilingual playback requires uploaded MP3 sources.')
    const expiresAt = result.playback.expiresIn > 0 ? currentEpochMs() + result.playback.expiresIn * 1000 - 30_000 : null
    cachePlayback(authKey, summary.chapterId, summary.language, result.playback, expiresAt)
    return result.playback
  }

  async function loadPlayback() {
    if (busyRef.current) return
    busyRef.current = true
    setLoading(true)
    setError('')
    try {
      const [ar, en] = await Promise.all([requestSource(arabic), requestSource(english)])
      setSources({ authKey, ar, en })
      playRequestedRef.current = true
    } catch (cause) {
      playRequestedRef.current = false
      if (cause instanceof Error && cause.message === 'upgrade') setUpgrade(true)
      else setError('Audio couldn’t be loaded. Tap to retry.')
    } finally {
      busyRef.current = false
      setLoading(false)
    }
  }

  function togglePlayback() {
    if (!signedIn) { setUpgrade(true); return }
    if (playingRef.current) {
      arabicRef.current?.pause()
      englishRef.current?.pause()
      playingRef.current = false
      setPlaying(false)
      savePosition()
      return
    }
    if (sources) {
      playRequestedRef.current = true
      const element = activeRef.current
      if (element) {
        playRequestedRef.current = false
        void element.play().catch(() => setError('Audio couldn’t be played. Tap to retry.'))
      }
      return
    }
    void loadPlayback()
  }

  useEffect(() => { onActiveChange?.(Boolean(sources)) }, [sources, onActiveChange])
  useEffect(() => {
    if (controlsRef) controlsRef.current = { playPause: togglePlayback }
    return () => { if (controlsRef) controlsRef.current = null }
  }, [controlsRef, sources, playing, togglePlayback])

  function seekTimeline(seconds: number) {
    if (!timeline) return
    const wasPlaying = playingRef.current
    activeRef.current?.pause()
    const item = bilingualItemAtTime(timeline.items, seconds)
    const index = timeline.items.indexOf(item)
    setActiveIndex(index)
    setMediaTime(item, item.startMs / 1000)
    playingRef.current = wasPlaying
    if (wasPlaying) playRequestedRef.current = true
  }

  function formatTime(seconds: number) { return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` }

  const button = <Button data-reader-audio-trigger aria-expanded={expanded} aria-controls="reader-audio-panel" disabled={loading || authLoading} onClick={() => setExpanded(value => !value)} startIcon={<VolumeUp />} sx={{ display: { xs: 'none', md: 'inline-flex' }, borderRadius: '9999px 0 0 9999px !important', minHeight: 44, px: 2, color: expanded ? '#fff' : '#fff', bgcolor: expanded ? '#b8860b' : 'rgba(255,255,255,.08)', border: '1px solid', borderColor: expanded ? '#b8860b' : 'rgba(255,255,255,.25)', textTransform: 'none', fontFamily: 'var(--font-sans), sans-serif' }}>
    {authLoading ? awmT("Checking account…") : awmT("Audio")}
  </Button>

  const player = (<Collapse in={!desktop || expanded} timeout={260} unmountOnExit={false}>
    <Paper id="reader-audio-panel" component="section" aria-label={awmT("Chapter audio")} elevation={0} sx={{ position: { xs: 'fixed', md: 'static' }, transform: { xs: 'none', md: 'translateY(4px)' }, left: { xs: 0, md: 'auto' }, right: { xs: 0, md: 'auto' }, bottom: { xs: 0, md: 'auto' }, zIndex: 1201, mt: { xs: 0, md: 1.5 }, mb: { xs: 0, md: 0.25 }, mx: { xs: 0, md: 'auto' }, width: '100%', maxWidth: 'none', px: { xs: 1.5, sm: 3, md: 3 }, pt: { xs: 1, md: 1 }, pb: { xs: 'calc(8px + env(safe-area-inset-bottom))', md: 1 }, borderTop: { xs: '1px solid color-mix(in srgb, var(--awm-gold) 28%, transparent)', md: 0 }, borderRadius: { xs: 0, md: '9999px' }, boxShadow: { xs: '0 -8px 30px rgba(44,26,14,0.12)', md: 'none' }, bgcolor: 'var(--awm-white)', backgroundImage: { xs: 'none', md: `url("data:image/svg+xml,%3Csvg width='6' height='6' viewBox='0 0 6 6' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M5 0h1L0 6V5zM6 5v1H5z' fill='%23d4a843' fill-opacity='.08'/%3E%3C/svg%3E")` }, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: { xs: 1.5, md: 2.5 }}}>
      <IconButton aria-label={playing ? awmT("Pause audio") : awmT("Play audio")} onClick={togglePlayback} disabled={loading || authLoading} sx={{ width: { xs: 32, md: 36 }, height: { xs: 32, md: 36 }, minWidth: { xs: 32, md: 36 }, color: 'var(--awm-gold)' }}>
        {loading ? <RefreshRounded /> : playing ? <PauseRounded /> : <PlayArrowRounded />}
      </IconButton>
      <Box sx={{ position: 'relative', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', height: { xs: 32, md: 40 } }}>
        <LtrSlider aria-label={awmT("Audio position")} min={0} max={(timeline?.timings.durationMs ?? 1000) / 1000} step={1} value={Math.min(position, (timeline?.timings.durationMs ?? 1000) / 1000)} disabled={!timeline} onChange={(_, value) => seekTimeline(value as number)} onChangeCommitted={() => savePosition()} sx={{ width: '100%', minWidth: 60, height: 8, py: 0, alignSelf: 'center', marginBottom: 0, color: '#b8860b' }} />
        <Typography sx={{ display: 'block', position: 'absolute', right: 0, top: 'calc(50% + 6px)', fontFamily: 'var(--font-sans), sans-serif', fontSize: { xs: 9, md: 12 }, lineHeight: 1, color: 'var(--awm-muted)', whiteSpace: 'nowrap' }}>{formatTime(position)} / {formatTime((timeline?.timings.durationMs ?? 0) / 1000)}</Typography>
      </Box>
      {error && <Alert severity="info" sx={{ position: 'absolute', left: { xs: 1, md: 2 }, right: { xs: 1, md: 2 }, bottom: '100%' }} action={<Button startIcon={<RefreshRounded />} onClick={() => { playRequestedRef.current = true; void loadPlayback() }}><UiText>{"Retry audio"}</UiText></Button>}><UiText>{error}</UiText></Alert>}
    </Paper>
  </Collapse>)

  return <>
    {render ? render({ button, player }) : <Box>{button}{player}</Box>}
    {sources?.ar.sourceType === 'supabase_storage' && <audio ref={arabicRef} preload="metadata" src={sources.ar.url} onPlay={() => { playingRef.current = true; setPlaying(true) }} onPause={() => { playingRef.current = false; setPlaying(false); savePosition() }} onEnded={advance} onTimeUpdate={event => {
      if (activeItem?.language !== 'ar') return
      const time = event.currentTarget.currentTime
      setMediaTime(activeItem, time)
      if (Math.floor(time) - lastSavedRef.current >= 10) { lastSavedRef.current = Math.floor(time); savePosition() }
      if (time >= activeItem.endMs / 1000 - 0.04) advance()
    }} />}
    {sources?.en.sourceType === 'supabase_storage' && <audio ref={englishRef} preload="metadata" src={sources.en.url} onPlay={() => { playingRef.current = true; setPlaying(true) }} onPause={() => { playingRef.current = false; setPlaying(false); savePosition() }} onEnded={advance} onTimeUpdate={event => {
      if (activeItem?.language !== 'en') return
      const time = event.currentTarget.currentTime
      setMediaTime(activeItem, time)
      if (Math.floor(time) - lastSavedRef.current >= 10) { lastSavedRef.current = Math.floor(time); savePosition() }
      if (time >= activeItem.endMs / 1000 - 0.04) advance()
    }} />}
    <PremiumPrompt key={authKey} open={upgrade} onClose={() => setUpgrade(false)} reason="Audiobook playback is available with AWM+." />
  </>
}
