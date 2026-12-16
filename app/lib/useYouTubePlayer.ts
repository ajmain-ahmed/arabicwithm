'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import {createPlayerSoundIntent} from './playerSoundIntent'
import { getYouTubeEmbedUrl, normalizeYouTubeId } from './cartoons'

/* ─────────────────────────────────────────────
   YouTube IFrame API Types
───────────────────────────────────────────── */
interface YTPlayer {
  getDuration?(): number
  getCurrentTime(): number
  seekTo(seconds: number, allowSeekAhead: boolean): void
  playVideo(): void
  pauseVideo(): void
  mute(): void
  unMute(): void
  isMuted(): boolean
  getVolume(): number
  setVolume(volume: number): void
  getAvailablePlaybackRates?(): number[]
  getPlaybackRate?(): number
  setPlaybackRate?(rate: number): void
  destroy(): void
}

/* Volume at 0 is silent even when the mute flag is off (the user dragged
   YouTube's own slider to zero), so treat it as muted everywhere. */
function readEffectiveMuted(player: YTPlayer | null, fallback = false): boolean {
  if (player?.isMuted == null && player?.getVolume == null) return fallback
  return (player?.isMuted?.() ?? false) || (player?.getVolume?.() ?? 100) === 0
}

declare global {
  interface Window {
    YT: {
      Player: new (element: HTMLElement, options: Record<string, unknown>) => YTPlayer
      PlayerState: { ENDED: number; PLAYING: number }
    }
    onYouTubeIframeAPIReady: (() => void) | undefined
    __ytApiReady?: boolean
  }
}

interface YouTubePlayerOptions {
  verifySoundState?: boolean
  autoplay?: boolean
  muted?: boolean
  mutedAutoplayFallback?: boolean
  audibleAutoplay?: boolean
  onEnded?: () => void
  reloadKey?: string | number
  endAt?: number
  onError?: (code: number) => void
  inspectNativeSeeks?: boolean
  onSeekOutsideClip?: (outside:boolean)=>void
  requireTimeUpdates?: boolean
  replayClipOnNativePlay?: boolean
  onNativeMuteChange?: (muted:boolean)=>void
}

let youtubeApiPromise: Promise<void> | null = null

function ensureYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve()
  if (youtubeApiPromise) return youtubeApiPromise

  youtubeApiPromise = new Promise<void>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady
    let tag = document.getElementById('youtube-iframe-api') as HTMLScriptElement | null
    const fail = () => {
      window.clearTimeout(timeout)
      tag?.remove()
      youtubeApiPromise = null
      reject(new Error('Unable to load the YouTube player API'))
    }
    const timeout = window.setTimeout(fail, 15000)
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout)
      window.__ytApiReady = true
      resolve()
      previousReady?.()
    }
    if (!tag) {
      tag = document.createElement('script')
      tag.id = 'youtube-iframe-api'
      tag.src = 'https://www.youtube.com/iframe_api'
      tag.addEventListener('error', fail, { once: true })
      document.head.appendChild(tag)
    } else tag.addEventListener('error', fail, { once: true })
  })

  return youtubeApiPromise
}

export default function useYouTubePlayer(
  videoId: string | undefined,
  onTimeUpdate?: (time: number) => void,
  startAt?: number,
  options: YouTubePlayerOptions = {}
) {
  const playerRef = useRef<YTPlayer | null>(null)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const segmentPollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const segmentSafetyRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onTimeUpdateRef = useRef(onTimeUpdate)
  const onEndedRef = useRef(options.onEnded)
  const onErrorRef = useRef(options.onError)
  const seekOutsideRef=useRef(options.onSeekOutsideClip)
  const nativeMuteRef=useRef(options.onNativeMuteChange)
  const syncSoundRef=useRef<(()=>void)|null>(null)
  const requestSoundRef=useRef<(()=>void)|null>(null)
  const mutedRef = useRef(options.muted === true)
  const startAtRef = useRef(startAt)
  const [isReady, setIsReady] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(options.muted === true)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)
  const [errorCode, setErrorCode] = useState<number | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)
  const [playbackRate, setPlaybackRateValue] = useState(1)
  const autoplay = options.autoplay === true
  const normalizedVideoId = normalizeYouTubeId(videoId)

  useEffect(() => { onTimeUpdateRef.current = onTimeUpdate }, [onTimeUpdate])
  useEffect(() => { onEndedRef.current = options.onEnded }, [options.onEnded])
  useEffect(() => { onErrorRef.current = options.onError }, [options.onError])
  useEffect(()=>{seekOutsideRef.current=options.onSeekOutsideClip},[options.onSeekOutsideClip])
  useEffect(()=>{nativeMuteRef.current=options.onNativeMuteChange},[options.onNativeMuteChange])
  useEffect(() => { mutedRef.current = options.muted === true }, [options.muted])
  useEffect(() => {
    startAtRef.current = startAt
    if (autoplay && isReady && typeof startAt === 'number' && Number.isFinite(startAt) && startAt >= 0) playerRef.current?.seekTo?.(startAt, true)
  }, [startAt, isReady, autoplay])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!normalizedVideoId || !wrap) return

    let cancelled = false
    let triedMutedFallback = false
    let clipEnded = false
    let playbackRunning = false
    let inspectingSeek = false
    let lastSample:{time:number;at:number}|null=null
    const soundIntent=createPlayerSoundIntent()
    requestSoundRef.current=()=>{
      soundIntent.requestSound()
      // A mobile recovery gesture starts a new audible attempt. If it is
      // rejected, fall back once again without persisting an explicit mute.
      if(nativeMuteRef.current)triedMutedFallback=false
    }
    const reportSound=()=>{
      const muted=readEffectiveMuted(playerRef.current,mutedRef.current)
      setIsMuted(muted)
      const intent=soundIntent.observe(muted,playerRef.current?.getVolume?.()??100)
      if(intent!==null)nativeMuteRef.current?.(intent==='muted')
    }
    syncSoundRef.current=reportSound
    const reportTime = () => {
      const time = playerRef.current?.getCurrentTime?.()
      if (typeof time !== 'number'||!Number.isFinite(time)) return
      const now=performance.now(),previous=lastSample
      lastSample={time,at:now}
      // A jump exceeds the time normal playback could cover between samples.
      // Native YouTube seeks have no dedicated API event, including while paused.
      const allowance=previous?(playbackRunning?Math.max(1,(now-previous.at)/1000*(playerRef.current?.getPlaybackRate?.()??1)+.75):.001):Infinity
      if(options.inspectNativeSeeks&&previous&&Math.abs(time-previous.time)>allowance){
        inspectingSeek=time<(startAtRef.current??0)||(options.endAt!=null&&time>=options.endAt)
        seekOutsideRef.current?.(inspectingSeek)
        clipEnded=false
      }
      reportSound()
      onTimeUpdateRef.current?.(time)
      if (options.endAt != null && !inspectingSeek && time >= options.endAt && !clipEnded) {
        clipEnded = true
        playerRef.current?.pauseVideo?.()
        onEndedRef.current?.()
      } else if (options.endAt != null && time >= (startAtRef.current ?? 0) && time < options.endAt) clipEnded = false
    }

    const clearWrap = (el: HTMLDivElement) => {
      el.replaceChildren()
    }

    const mountFallbackEmbed = () => {
      if (cancelled || !wrap.isConnected) return
      // A plain iframe cannot report seeks or playback time to a transcript.
      if (options.requireTimeUpdates) { setErrorCode(153); onErrorRef.current?.(153); return }

      if (intervalRef.current) clearInterval(intervalRef.current)
      intervalRef.current = null
      const failedPlayer = playerRef.current
      playerRef.current = null
      try {
        failedPlayer?.destroy?.()
      } catch {}

      const embedUrl = getYouTubeEmbedUrl(normalizedVideoId, {
        autoplay,
        // The native fallback cannot observe an autoplay rejection to retry.
        // Start it muted so playback is allowed without a prior gesture.
        muted: autoplay || mutedRef.current,
        startAt: startAtRef.current,
      })
      if (!embedUrl) return

      const iframe = document.createElement('iframe')
      iframe.src = options.endAt != null && Number.isFinite(options.endAt) ? `${embedUrl}&end=${Math.ceil(options.endAt)}` : embedUrl
      iframe.title = 'YouTube video player'
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
      iframe.allowFullscreen = true
      iframe.referrerPolicy = 'strict-origin-when-cross-origin'
      iframe.style.width = '100%'
      iframe.style.height = '100%'
      iframe.style.border = '0'
      clearWrap(wrap)
      wrap.appendChild(iframe)

      // A plain embed avoids the IFrame API failure while retaining native
      // YouTube controls, including a tap-to-play path when autoplay is blocked.
      setIsReady(false)
      setIsPlaying(false)
      setAutoplayBlocked(false)
      setErrorCode(null)
    }

    const initPlayer = () => {
      if (cancelled || !wrap.isConnected || !window.YT?.Player) return
      clearWrap(wrap)
      const inner = document.createElement('div')
      inner.style.width = '100%'
      inner.style.height = '100%'
      wrap.appendChild(inner)
      try {
        playerRef.current = new window.YT.Player(inner, {
          videoId: normalizedVideoId,
          width: '100%',
          height: '100%',
          playerVars: {
            // Apply mute on ready before requesting autoplay.
            autoplay: 0,
            rel: 0,
            enablejsapi: 1,
            playsinline: 1,
            start: startAtRef.current && startAtRef.current > 0 ? Math.floor(startAtRef.current) : undefined,
            end: !options.inspectNativeSeeks && options.endAt != null && Number.isFinite(options.endAt) ? Math.ceil(options.endAt) : undefined,
            origin: typeof window !== 'undefined' ? window.location.origin : undefined,
          },
          events: {
            onReady: () => {
              if (cancelled) return
              setErrorCode(null)
              setAutoplayBlocked(false)
              if (mutedRef.current) playerRef.current?.mute?.()
              else if (options.mutedAutoplayFallback || options.audibleAutoplay) {
                playerRef.current?.unMute?.()
                if ((playerRef.current?.getVolume?.() ?? 100) === 0) playerRef.current?.setVolume?.(100)
              }
              setIsMuted(readEffectiveMuted(playerRef.current, mutedRef.current))
              if (autoplay && startAtRef.current && startAtRef.current > 0) playerRef.current?.seekTo?.(startAtRef.current, true)
              if (autoplay) playerRef.current?.playVideo?.()
              setIsReady(true)
              if(options.inspectNativeSeeks)seekOutsideRef.current?.(false)
              reportTime()
              // The API has no seek event. State changes plus polling while
              // paused keep native timeline seeks tied to actual player time.
              intervalRef.current = setInterval(reportTime, options.requireTimeUpdates ? 100 : 200)
            },
            onStateChange: (event: { data: number }) => {
              if (cancelled) return
              playbackRunning=event.data===window.YT.PlayerState.PLAYING
              if (event.data === window.YT.PlayerState.PLAYING) {
                // YouTube's native Replay may restart at video zero.
                if (clipEnded && !inspectingSeek && options.endAt != null && ((playerRef.current?.getCurrentTime?.() ?? 0) < (startAtRef.current ?? 0) || (options.replayClipOnNativePlay && (playerRef.current?.getCurrentTime?.() ?? 0) >= options.endAt))) {
                  playerRef.current?.seekTo?.(startAtRef.current ?? 0, true)
                  clipEnded = false
                }
                setIsPlaying(true)
                setAutoplayBlocked(false)
                if (!intervalRef.current)
                  intervalRef.current = setInterval(reportTime, options.requireTimeUpdates ? 100 : 200)
              } else {
                setIsPlaying(false)
                if (event.data === window.YT.PlayerState.ENDED) {
                  clipEnded = true
                  onEndedRef.current?.()
                }
              }
              reportTime()
            },
            onPlaybackRateChange: (event: { data: number }) => { if (!cancelled) setPlaybackRateValue(event.data) },
            onError: (e: { data: number }) => {
              if (cancelled) return
              setIsPlaying(false)
              if (options.requireTimeUpdates) {
                setErrorCode(e.data)
                onErrorRef.current?.(e.data)
                return
              }
              if (e.data === 5 || e.data === 153) {
                mountFallbackEmbed()
                return
              }
              setErrorCode(e.data)
              console.error('YT Error:', e.data)
            },
            onAutoplayBlocked: () => {
              if (cancelled) return
              setIsPlaying(false)
              soundIntent.autoplayBlocked()
              if (autoplay && options.mutedAutoplayFallback && !triedMutedFallback) {
                triedMutedFallback = true
                playerRef.current?.mute?.()
                setIsMuted(options.verifySoundState ? readEffectiveMuted(playerRef.current, true) : true)
                playerRef.current?.playVideo?.()
              } else setAutoplayBlocked(true)
            },
            onVolumeChange: () => {
              if (cancelled) return
              reportSound()
            },
          },
        })
      } catch (e) {
        console.error('YT init error:', e)
        mountFallbackEmbed()
      }
    }

    const timer = setTimeout(() => {
      void ensureYouTubeApi().then(initPlayer).catch((error: unknown) => {
        if (!cancelled) {
          console.error('YT API error:', error)
          mountFallbackEmbed()
        }
      })
    }, 50)
    return () => {
      cancelled = true
      requestSoundRef.current=null
      syncSoundRef.current=null
      clearTimeout(timer)
      if (intervalRef.current) clearInterval(intervalRef.current)
      intervalRef.current = null
      if (segmentPollRef.current) clearInterval(segmentPollRef.current)
      segmentPollRef.current = null
      if (segmentSafetyRef.current) clearTimeout(segmentSafetyRef.current)
      segmentSafetyRef.current = null
      const player = playerRef.current
      playerRef.current = null
      try { player?.pauseVideo?.() } catch {}
      try {
        player?.destroy?.()
      } catch {}
      if (!player && wrap.isConnected) clearWrap(wrap)
      setIsReady(false)
      setIsPlaying(false)
    }
  }, [autoplay, normalizedVideoId, options.reloadKey, options.endAt, options.mutedAutoplayFallback, options.audibleAutoplay, options.requireTimeUpdates, options.inspectNativeSeeks, options.verifySoundState, options.replayClipOnNativePlay, retryNonce])

  const seekTo = useCallback((seconds: number) => {
    if (playerRef.current?.seekTo) {
      playerRef.current.seekTo(seconds, true)
      onTimeUpdateRef.current?.(seconds)
      playerRef.current.playVideo?.()
    }
  }, [])

  const seekToOnly = useCallback((seconds: number) => {
    playerRef.current?.seekTo?.(seconds, true)
    onTimeUpdateRef.current?.(seconds)
  }, [])

  const playSegment = useCallback((startSeconds: number, durationSeconds: number) => {
    if (!playerRef.current) return
    const endTime = startSeconds + durationSeconds
    playerRef.current.seekTo(startSeconds, true)
    playerRef.current.playVideo?.()

    if (segmentPollRef.current) clearInterval(segmentPollRef.current)
    if (segmentSafetyRef.current) clearTimeout(segmentSafetyRef.current)

    const poll = setInterval(() => {
      const t = playerRef.current?.getCurrentTime?.()
      if (typeof t === 'number' && t >= endTime) {
        clearInterval(poll)
        segmentPollRef.current = null
        playerRef.current?.pauseVideo?.()
      }
    }, 150)
    segmentPollRef.current = poll

    const safety = setTimeout(() => {
      clearInterval(poll)
      segmentPollRef.current = null
    }, (durationSeconds + 1) * 1000)
    segmentSafetyRef.current = safety
  }, [])

  const playVideo = useCallback(() => {
    playerRef.current?.playVideo?.()
  }, [])

  const pauseVideo = useCallback(() => {
    playerRef.current?.pauseVideo?.()
  }, [])

  const mute = useCallback(() => {
    playerRef.current?.mute?.()
    setIsMuted(options.verifySoundState ? readEffectiveMuted(playerRef.current, true) : true)
  }, [options.verifySoundState])

  const unMute = useCallback(() => {
    requestSoundRef.current?.()
    playerRef.current?.unMute?.()
    if ((playerRef.current?.getVolume?.() ?? 100) === 0) playerRef.current?.setVolume?.(100)
    setIsMuted(options.verifySoundState ? readEffectiveMuted(playerRef.current, true) : false)
  }, [options.verifySoundState])

  const playWithSound = useCallback(() => {
    requestSoundRef.current?.()
    const player = playerRef.current
    player?.unMute?.()
    // A volume of 0 stays silent even unmuted — bring it back so "sound on"
    // actually means sound.
    if ((player?.getVolume?.() ?? 100) === 0) player?.setVolume?.(100)
    player?.playVideo?.()
    setIsMuted(options.verifySoundState ? readEffectiveMuted(playerRef.current, true) : false)
  }, [options.verifySoundState])

  const getSoundMuted = useCallback(() => readEffectiveMuted(playerRef.current, mutedRef.current), [])

  const getCurrentTime = useCallback(() => {
    return playerRef.current?.getCurrentTime?.() ?? 0
  }, [])

  const getDuration = useCallback(() => playerRef.current?.getDuration?.() ?? 0, [])

  const setPlaybackRate = useCallback((rate: number) => {
    const player = playerRef.current
    if (player?.getAvailablePlaybackRates?.().includes(rate)) player.setPlaybackRate?.(rate)
    return player?.getPlaybackRate?.() ?? 1
  }, [])
  const getPlaybackRates = useCallback(() => playerRef.current?.getAvailablePlaybackRates?.() ?? [1], [])

  const syncSoundIntent=useCallback(()=>{syncSoundRef.current?.()},[])

  const retry = useCallback(() => {
    setErrorCode(null)
    setAutoplayBlocked(false)
    setRetryNonce((value) => value + 1)
  }, [])

  return {
    wrapRef,
    seekTo,
    seekToOnly,
    playSegment,
    playVideo,
    pauseVideo,
    mute,
    unMute,
    playWithSound,
    getCurrentTime,
    getSoundMuted,
    syncSoundIntent,
    getDuration,
    getPlaybackRates,
    playbackRate,
    setPlaybackRate,
    isReady,
    isPlaying,
    isMuted,
    autoplayBlocked,
    errorCode,
    retry,
  }
}
