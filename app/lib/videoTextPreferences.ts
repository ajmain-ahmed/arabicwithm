'use client'

import {useSyncExternalStore} from 'react'
import {TEXT_SCALES} from '@/app/components/settings-controls/TextSizeControl'

export const VIDEO_TEXT_KEY = 'awm-video-text-sizes'
type Sizes = {arabicSize: number; englishSize: number}
export const DEFAULT_VIDEO_TEXT: Readonly<Sizes> = Object.freeze({arabicSize: 0, englishSize: 0})
const eventName = 'awm-video-text-sizes-changed'
let cachedKey = '', cached: Sizes = DEFAULT_VIDEO_TEXT
let volatile: Sizes | undefined
export function safeVideoTextSize(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < TEXT_SCALES.length ? value : 0
}
function parse(raw: string | null): Partial<Sizes> {
  try { const value = JSON.parse(raw ?? '{}'); return value && typeof value === 'object' ? value : {} } catch { return {} }
}
export function getVideoTextSizes(): Sizes {
  if (typeof window === 'undefined') return DEFAULT_VIDEO_TEXT
  if (volatile) return volatile
  try {
    const raw = localStorage.getItem(VIDEO_TEXT_KEY), legacy = localStorage.getItem('awm-for-you-settings')
    const key = JSON.stringify([raw, legacy])
    if (key !== cachedKey) {
      const saved = parse(raw), previous = parse(legacy)
      const read = (name: keyof Sizes) => safeVideoTextSize(saved[name] ?? previous[name])
      cached = {arabicSize: read('arabicSize'), englishSize: read('englishSize')}
      cachedKey = key
    }
    return cached
  } catch { return volatile ?? DEFAULT_VIDEO_TEXT }
}
export function setVideoTextSizes(patch: Partial<Sizes>) {
  const previous = getVideoTextSizes()
  const next = {...previous, ...Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, safeVideoTextSize(value)]))}
  try { localStorage.setItem(VIDEO_TEXT_KEY, JSON.stringify(next)); cachedKey = ''; volatile = undefined } catch { volatile = next }
  window.dispatchEvent(new Event(eventName))
}
function subscribe(listener: () => void) {
  const storage = (event: StorageEvent) => { if (!event.key || [VIDEO_TEXT_KEY, 'awm-for-you-settings'].includes(event.key)) {volatile = undefined; listener()} }
  window.addEventListener('storage', storage); window.addEventListener(eventName, listener)
  return () => { window.removeEventListener('storage', storage); window.removeEventListener(eventName, listener) }
}
export function useVideoTextSizes() {
  return useSyncExternalStore(subscribe, getVideoTextSizes, () => DEFAULT_VIDEO_TEXT)
}
