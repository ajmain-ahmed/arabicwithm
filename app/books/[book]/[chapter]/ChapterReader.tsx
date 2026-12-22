'use client'
import LocalisedContent from '@/app/components/LocalisedContent'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type CSSProperties } from 'react'
import { Box, Button, ButtonGroup, IconButton, Paper, Typography, useMediaQuery } from '@mui/material'
import { ChevronLeft, ChevronRight, Settings } from '@mui/icons-material'
import { HtmlTooltip, MobileDefinitionSheet, WordTooltip, type VocabEntry } from '@/app/components/vocab-tooltip'
import type { PublicBookBlock, PublicBookToken } from '@/app/actions/books'
import { groupChapterBlocks } from '@/app/lib/bookParagraphs'
import { useAuth } from '@/app/AuthContext'
import { dispatchWordLookup } from '@/app/lib/activity'
import { paginateParagraphs,readerPageForBlock,READER_BLOCKS_PER_PAGE,DESKTOP_READER_BLOCKS_PER_PAGE } from '@/app/lib/readingPagination'
import { setBookInMyList } from '@/app/lib/bookMyList'
import { useReadingProgressStore } from '@/store/readingProgressStore'
import { usePlayerStore } from '@/store/playerStore'
import {
  DEFAULT_BOOK_READER_FONT,
  DEFAULT_BOOK_READER_LANGUAGE,
  DEFAULT_BOOK_TEXT_SCALE,
  normalizeBookReaderFont,
  normalizeBookReaderLanguage,
  normalizeBookTextScale,
  type BookReaderFont,
  type BookReaderLanguage,
} from '@/app/lib/bookReaderSettings'
import {useContentPageTop} from '@/app/lib/useContentPageTop'
import ChapterNavigation from './ChapterNavigation'
import BookReaderSettingsDialog from './BookReaderSettingsDialog'
import ChapterListButton, { type ReaderChapter } from './ChapterListButton'
import ChapterAudioPlayer, { type ChapterAudioSeekRequest } from './ChapterAudioPlayer'
import TranscriptBlock from '@/app/components/transcript/TranscriptBlock'
import { BOOK_READER_FONT_FAMILIES as READER_FONT_FAMILIES, BOOK_LANGUAGE_STOP_EVENT } from '@/app/lib/bookReaderSettings'
import { chapterAudioBlockAtTime, chapterAudioSegmentForPage, type ChapterAudioTimings } from '@/app/lib/chapterAudioTimings'
import type { ChapterAudioSummary } from '@/app/actions/audiobooks'

type ReaderView = 'lines' | 'book'
const READER_VIEW_STORAGE_KEY = 'awm-book-reader-view'
const READER_VIEW_CHANGE_EVENT = 'awm-book-reader-view-change'
const TEXT_SCALE_STORAGE_KEY = 'awm-book-reader-text-scale'
const TEXT_SCALE_CHANGE_EVENT = 'awm-book-reader-text-scale-change'
const READER_FONT_STORAGE_KEY = 'awm-book-reader-font'
const READER_FONT_CHANGE_EVENT = 'awm-book-reader-font-change'
const READER_LANGUAGE_STORAGE_KEY = 'awm-book-reader-language'
const READER_LANGUAGE_CHANGE_EVENT = 'awm-book-reader-language-change'


function paginationItems(current: number, total: number): Array<number | string> {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  const pages = [...new Set([1, total, current - 1, current, current + 1])]
    .filter(value => value >= 1 && value <= total)
    .sort((a, b) => a - b)
  return pages.flatMap((value, index) => index > 0 && value - pages[index - 1] > 1
    ? [`gap-${pages[index - 1]}-${value}`, value]
    : [value])
}

function isReaderView(value: string | null): value is ReaderView {
  return value === 'lines' || value === 'book'
}

function getReaderViewSnapshot(): ReaderView {
  try {
    const savedView = window.localStorage.getItem(READER_VIEW_STORAGE_KEY)
    return isReaderView(savedView) ? savedView : 'lines'
  } catch {
    return 'lines'
  }
}

function subscribeToReaderView(onStoreChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === READER_VIEW_STORAGE_KEY) onStoreChange()
  }
  window.addEventListener('storage', handleStorage)
  window.addEventListener(READER_VIEW_CHANGE_EVENT, onStoreChange)
  return () => {
    window.removeEventListener('storage', handleStorage)
    window.removeEventListener(READER_VIEW_CHANGE_EVENT, onStoreChange)
  }
}

function getTextScaleSnapshot(): number {
  try {
    return normalizeBookTextScale(window.localStorage.getItem(TEXT_SCALE_STORAGE_KEY))
  } catch {
    return DEFAULT_BOOK_TEXT_SCALE
  }
}

function subscribeToTextScale(onStoreChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === TEXT_SCALE_STORAGE_KEY) onStoreChange()
  }
  window.addEventListener('storage', handleStorage)
  window.addEventListener(TEXT_SCALE_CHANGE_EVENT, onStoreChange)
  return () => {
    window.removeEventListener('storage', handleStorage)
    window.removeEventListener(TEXT_SCALE_CHANGE_EVENT, onStoreChange)
  }
}

function getReaderFontSnapshot(): BookReaderFont {
  try {
    return normalizeBookReaderFont(window.localStorage.getItem(READER_FONT_STORAGE_KEY))
  } catch {
    return DEFAULT_BOOK_READER_FONT
  }
}

function subscribeToReaderFont(onStoreChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === READER_FONT_STORAGE_KEY) onStoreChange()
  }
  window.addEventListener('storage', handleStorage)
  window.addEventListener(READER_FONT_CHANGE_EVENT, onStoreChange)
  return () => {
    window.removeEventListener('storage', handleStorage)
    window.removeEventListener(READER_FONT_CHANGE_EVENT, onStoreChange)
  }
}

function getReaderLanguageSnapshot(): BookReaderLanguage {
  try {
    return normalizeBookReaderLanguage(window.localStorage.getItem(READER_LANGUAGE_STORAGE_KEY))
  } catch {
    return DEFAULT_BOOK_READER_LANGUAGE
  }
}

function subscribeToReaderLanguage(onStoreChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === READER_LANGUAGE_STORAGE_KEY) onStoreChange()
  }
  window.addEventListener('storage', handleStorage)
  window.addEventListener(READER_LANGUAGE_CHANGE_EVENT, onStoreChange)
  return () => {
    window.removeEventListener('storage', handleStorage)
    window.removeEventListener(READER_LANGUAGE_CHANGE_EVENT, onStoreChange)
  }
}

function dictionaryEntry(token: PublicBookToken): VocabEntry {
  return {
    arabic: token.arabic,
    headword: token.headword,
    transliteration: token.transliteration ?? '',
    english: token.english ?? '',
    cefr: token.cefr,
    pos: token.pos,
    grammatical_case: token.grammatical_case,
    entry_type: token.entryType,
  }
}

function DictionaryWord({
  token,
  mobile,
  onMobileOpen,
}: {
  token: PublicBookToken
  mobile: boolean
  onMobileOpen: (entry: VocabEntry, anchor: HTMLElement) => void
}) {
  const entry = dictionaryEntry(token)
  const word = (
    <Box
      component="span"
      tabIndex={0}
      role={mobile ? 'button' : undefined}
      aria-haspopup={mobile ? 'dialog' : undefined}
      onPointerDown={mobile ? (event) => event.stopPropagation() : undefined}
      onClick={mobile ? (event) => {
        event.preventDefault()
        event.stopPropagation()
        onMobileOpen(entry, event.currentTarget)
      } : undefined}
      onKeyDown={mobile ? (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        event.stopPropagation()
        onMobileOpen(entry, event.currentTarget)
      } : undefined}
      sx={{
        display: 'inline',
        cursor: 'help',
        borderBottom: '2px dotted #b8860b',
        transition: 'background-color 0.15s ease',
        '&:hover, &:focus': { bgcolor: 'rgba(184,134,11,0.12)', outline: 'none' },
      }}
    >
      {token.arabic}
    </Box>
  )

  if (mobile) return word
  return (
    <HtmlTooltip
      title={
        <Box sx={{ p: 2.5 }}>
          <WordTooltip entry={entry} />
        </Box>
      }
      arrow
      placement="bottom"
      enterDelay={120}
      enterTouchDelay={0}
      leaveTouchDelay={5000}
      onOpen={dispatchWordLookup}
    >
      {word}
    </HtmlTooltip>
  )
}

function ArabicTokens({
  tokens,
  punctuation,
  wordHelp,
  mobile,
  onMobileOpen,
}: {
  tokens: PublicBookToken[]
  wordHelp: boolean
  punctuation?: string
  mobile: boolean
  onMobileOpen: (entry: VocabEntry, anchor: HTMLElement) => void
}) {
  return (
    <>
      {tokens.map((token, index) => (
        <span key={`${token.headword ?? token.arabic}-${index}`}>
          {index > 0 ? ' ' : ''}{token.prefix}{wordHelp ? <DictionaryWord token={token} mobile={mobile} onMobileOpen={onMobileOpen} /> : token.arabic}{token.suffix}
        </span>
      ))}
      {punctuation && <span aria-hidden="true">{punctuation}</span>}
    </>
  )
}

export default function ChapterReader({
  bookSlug,
  bookTitle,
  bookTitleAr,
  chapterTitle,
  chapterTitleAr,
  chapterSlug,
  content,
  structuredPages,
  initialLanguage,
  initialPage,
  initialBlock,
  adminPreview = false,
  audio = [],
  chapters = [],
}: {
  bookSlug: string
  bookTitle: string
  bookTitleAr?: string
  chapterTitle: string
  chapterTitleAr?: string
  chapterSlug: string
  content: PublicBookBlock[]
  structuredPages?: ReactNode[]
  initialLanguage?: BookReaderLanguage
  initialPage?: number
  initialBlock?: number
  previousChapterSlug?: string
  nextChapterSlug?: string
  adminPreview?: boolean
  audio?: ChapterAudioSummary[]
  chapters?: ReaderChapter[]
}) {
 const {t:awmT}=useWebsiteLocale()

  const { user } = useAuth()
  const audioRate = usePlayerStore(state => state.audiobookRate)
  const setAudioRate = usePlayerStore(state => state.setAudiobookRate)
  useEffect(() => {
    if (!adminPreview && user?.id) void setBookInMyList(user.id, bookSlug, true).catch(error => console.error('Unable to save started book:', error))
  }, [user?.id, bookSlug, adminPreview])
  const mobileWordPopup = useMediaQuery('(max-width:899.95px)')
  const [selectedDefinition, setSelectedDefinition] = useState<{ entry: VocabEntry; anchor: HTMLElement } | null>(null)
  const [definitionOpen, setDefinitionOpen] = useState(false)
  const closeDefinition = useCallback(() => setDefinitionOpen(false), [])
  const clearDefinition = useCallback(() => setSelectedDefinition(null), [])
  const openDefinition = useCallback((entry: VocabEntry, anchor: HTMLElement) => {
    dispatchWordLookup()
    setSelectedDefinition({ entry, anchor })
    setDefinitionOpen(true)
  }, [])
  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width:899.95px)')
    const handleChange = (event: MediaQueryListEvent) => {
      if (!event.matches) closeDefinition()
    }
    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [closeDefinition])
  const wordHelp = true
  const [settingsOpen, setSettingsOpen] = useState(false)
  const view = useSyncExternalStore(subscribeToReaderView, getReaderViewSnapshot, () => 'lines' as ReaderView)
  const textScale = useSyncExternalStore(subscribeToTextScale, getTextScaleSnapshot, () => DEFAULT_BOOK_TEXT_SCALE)
  const readerFont = useSyncExternalStore(subscribeToReaderFont, getReaderFontSnapshot, () => DEFAULT_BOOK_READER_FONT)
  const language = useSyncExternalStore(subscribeToReaderLanguage, getReaderLanguageSnapshot, () => initialLanguage ?? DEFAULT_BOOK_READER_LANGUAGE)
  const paragraphs = useMemo(() => groupChapterBlocks(chapterSlug, content), [chapterSlug, content])
  const blockIndexByBlock = useMemo(() => new Map(content.map((block, index) => [block, index])), [content])

  /* Shared, responsive pagination for both reader presentations. */
  const desktopPages=useMediaQuery('(min-width:900px)')
  const pages=useMemo(()=>paginateParagraphs(paragraphs,desktopPages?DESKTOP_READER_BLOCKS_PER_PAGE:READER_BLOCKS_PER_PAGE),[paragraphs,desktopPages])
  const totalPages=structuredPages?.length ?? pages.length
  const sourceLength=structuredPages?.length ?? content.length
  const pageStarts=useMemo(()=>structuredPages ? structuredPages.map((_, index)=>index) : pages.map(items=>blockIndexByBlock.get(items[0]?.[0])??0),[structuredPages,pages,blockIndexByBlock])
  const incoming=`${chapterSlug}:${initialPage}:${initialBlock}`
  const initialOffset=()=>Math.min(Math.max(0,initialBlock??pageStarts[Math.min(Math.max(1,initialPage??1),totalPages)-1]??0),Math.max(0,sourceLength-1))
  const [position,setPosition]=useState(()=>({incoming,block:initialOffset()}))
  const [activeAudioBlock,setActiveAudioBlock]=useState<number|null>(null)
  const [audioActive,setAudioActive]=useState(false)
  const audioControlsRef=useRef<{playPause:()=>void}|null>(null)
  const audioPositionRef=useRef(0)
  const [audioSeek,setAudioSeek]=useState<ChapterAudioSeekRequest|null>(null)
  const audioTimingsRef=useRef<ChapterAudioTimings|null>(null)
  if(position.incoming!==incoming)setPosition({incoming,block:initialOffset()})
  const page=readerPageForBlock(pageStarts,position.block)
  const visibleParagraphs=pages[page-1]??[]
  const {ref:contentRef,requestScroll}=useContentPageTop(`${chapterSlug}:${page}`,true)
  const followAudio=useCallback((seconds:number,timings:ChapterAudioTimings|null)=>{
    audioPositionRef.current=seconds
    audioTimingsRef.current=timings
    const block=chapterAudioBlockAtTime(timings,seconds)
    setActiveAudioBlock(block)
    if(block===null||block===position.block)return
    const nextPage=readerPageForBlock(pageStarts,block)
    if(nextPage!==page)requestScroll()
    setPosition({incoming,block})
  },[incoming,page,pageStarts,position.block,requestScroll])
  useEffect(()=>{
    if(activeAudioBlock===null)return
    const frame=window.requestAnimationFrame(()=>{
      const sentence=document.getElementById(`sentence-${activeAudioBlock}`)
      if(!sentence)return
      const rect=sentence.getBoundingClientRect(),heading=document.querySelector('[data-reader-heading]')?.getBoundingClientRect()
      const navbar=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--awm-navbar-height'))||0
      const topOffset=desktopPages?(heading?.bottom??navbar)+12:navbar+12
      const player=document.getElementById('reader-audio-panel')
      const playerTop=player&&getComputedStyle(player).position==='fixed'?player.getBoundingClientRect().top:window.innerHeight
      const bottomOffset=desktopPages?24:12
      const bottomBound=(desktopPages?window.innerHeight:playerTop)-bottomOffset
      if(rect.top>=topOffset&&rect.bottom<=bottomBound)return
      const available=Math.max(120,bottomBound-topOffset)
      const top=window.scrollY+rect.top-topOffset-Math.max(0,(available-rect.height)/2)
      const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({top:Math.max(0,top),behavior:reduce?'instant':'smooth'})
    })
    return()=>window.cancelAnimationFrame(frame)
  },[activeAudioBlock,desktopPages])
  const trackProgress = useReadingProgressStore((state) => state.track)
  useEffect(() => {
    if (user) useReadingProgressStore.getState().hydrateFromMetadata(user.user_metadata)
  }, [user])
  useEffect(()=>{
    if (!adminPreview) trackProgress(bookSlug,chapterSlug,page,totalPages,position.block,language)
    const url=new URL(window.location.href)
    if(page>=2)url.searchParams.set('page',String(page));else url.searchParams.delete('page')
    url.searchParams.set('block',String(position.block))
    window.history.replaceState(window.history.state,'',url)
  /* language intentionally excluded: the visible block indexes belong to the
     previously rendered language, so recording them against the new one would
     be wrong — and re-running this effect on a language flip needlessly
     rewrites the URL. The language is recorded on the next genuine
     page/block change instead. */
  },[bookSlug,chapterSlug,page,totalPages,position.block,trackProgress,adminPreview])
  useEffect(() => () => { if (!adminPreview) void useReadingProgressStore.getState().flush() }, [bookSlug, chapterSlug, adminPreview])
  const [audioMode,setAudioMode] = useState<'single'|'bilingual'>('single')
  const canBilingual = view === 'lines' && audio.length > 1 && audio.every(item => item.timings)
  const effectiveAudioMode = canBilingual ? audioMode : 'single'
  const selectedAudio = audio.find(item => item.language === language) ?? (view === 'book' ? undefined : audio[0])
  const audioStartByBlock=useMemo(()=>new Map((selectedAudio?.timings?.segments??[]).map(segment=>[segment.blockIndex,segment.startMs/1000])),[selectedAudio?.timings])
  const goToPage=useCallback((next:number)=>{
    const target=Math.min(Math.max(1,Math.trunc(next)||1),totalPages)
    const block=pageStarts[target-1]??0
    const segment=chapterAudioSegmentForPage(audioTimingsRef.current,pageStarts,target,sourceLength)
    if(segment)setAudioSeek(current=>({revision:(current?.revision??0)+1,seconds:segment.startMs/1000}))
    setPosition({incoming,block})
    const url=new URL(window.location.href)
    if(/^#sentence-/.test(url.hash)){url.hash='';window.history.replaceState(window.history.state,'',url)}
    closeDefinition();requestScroll()
  },[totalPages,pageStarts,sourceLength,incoming,requestScroll,closeDefinition])
  const seekAudioToBlock=useCallback((blockIndex:number)=>{
    const segment=audioTimingsRef.current?.segments.find(item=>item.blockIndex===blockIndex)
    const seconds=segment?segment.startMs/1000:audioStartByBlock.get(blockIndex)
    if(seconds===undefined)return
    setAudioSeek(current=>({revision:(current?.revision??0)+1,seconds}))
  },[audioStartByBlock])
  const stepAudio=useCallback((direction:-1|1)=>{
    if(!audioActive)return
    const segments=audioTimingsRef.current?.segments??selectedAudio?.timings?.segments??[]
    const seconds=audioPositionRef.current
    const segment=direction>0
      ? segments.find(item=>item.startMs/1000>seconds+0.25)
      : [...segments].reverse().find(item=>item.startMs/1000<seconds-0.25)
    if(segment)seekAudioToBlock(segment.blockIndex)
  },[audioActive,seekAudioToBlock,selectedAudio?.timings])
  useEffect(()=>{
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight'&&event.key!==' ')return
      if(structuredPages && (event.target as HTMLElement|null)?.closest('[role=region],summary'))return
      if((event.target as HTMLElement|null)?.closest('button,a,input,textarea,select,[role=dialog],[contenteditable="true"]'))return
      if(event.key===' '&&audioActive){event.preventDefault();audioControlsRef.current?.playPause();return}
      if(event.key===' ')return
      if(audioActive){event.preventDefault();stepAudio(event.key==='ArrowRight'?1:-1);return}
      event.preventDefault();goToPage(page+(event.key==='ArrowRight'?1:-1))
    }
    window.addEventListener('keydown',onKeyDown)
    return()=>window.removeEventListener('keydown',onKeyDown)
  },[page,goToPage,structuredPages,audioActive,stepAudio])

  useEffect(() => {
    if (!initialLanguage) return
    try {
      window.localStorage.setItem(READER_LANGUAGE_STORAGE_KEY, initialLanguage)
      window.dispatchEvent(new Event(READER_LANGUAGE_CHANGE_EVENT))
    } catch {
      // The reader remains usable with the URL-selected language.
    }
  }, [initialLanguage])

  useEffect(()=>{
    const match=window.location.hash.match(/^#sentence-(\d+)$/)
    if(!match&&initialBlock===undefined)return
    const block=Math.min(match?Number(match[1]):initialBlock!,Math.max(0,sourceLength-1))
    const frame=window.requestAnimationFrame(()=>{
      setPosition({incoming,block})
      window.requestAnimationFrame(()=>document.getElementById(`sentence-${block}`)?.scrollIntoView({block:'center',behavior:'instant'}))
    })
    return()=>window.cancelAnimationFrame(frame)
  },[incoming,sourceLength,initialBlock])

  const selectView = (nextView: ReaderView) => {
    try {
      window.localStorage.setItem(READER_VIEW_STORAGE_KEY, nextView)
      window.dispatchEvent(new Event(READER_VIEW_CHANGE_EVENT))
    } catch {
      // Keep the current view when browser storage is unavailable.
    }
  }

  const setReaderTextScale = (value: number) => {
    const nextScale = normalizeBookTextScale(value)
    try {
      window.localStorage.setItem(TEXT_SCALE_STORAGE_KEY, String(nextScale))
      window.dispatchEvent(new Event(TEXT_SCALE_CHANGE_EVENT))
    } catch {
      // Keep the current size when browser storage is unavailable.
    }
  }

  const selectReaderFont = (nextFont: unknown) => {
    const normalizedFont = normalizeBookReaderFont(nextFont)
    try {
      window.localStorage.setItem(READER_FONT_STORAGE_KEY, normalizedFont)
      window.dispatchEvent(new Event(READER_FONT_CHANGE_EVENT))
    } catch {
      // Keep the current font when browser storage is unavailable.
    }
  }

  const selectLanguage = (nextLanguage: BookReaderLanguage) => {
    if(nextLanguage!==language) window.dispatchEvent(new Event(BOOK_LANGUAGE_STOP_EVENT))
    const url=new URL(window.location.href);url.searchParams.set('lang',nextLanguage);window.history.replaceState(window.history.state,'',url)
    try {
      window.localStorage.setItem(READER_LANGUAGE_STORAGE_KEY, nextLanguage)
      window.dispatchEvent(new Event(READER_LANGUAGE_CHANGE_EVENT))
    } catch {
      // Keep the current language when browser storage is unavailable.
    }
  }

  const renderReader = ({ button, player }: { button: ReactNode; player: ReactNode }) => (
    <>
      {/* The settings dialog deliberately lives in ChapterReader's own return
          (outside this render-prop subtree): a dialog mounted inside the audio
          player's changing subtree would unmount/remount (blink) when narration
          becomes unavailable or the reader language changes. */}
      <Paper elevation={0} sx={{ borderRadius: '14px', border: '1px solid rgba(44,26,14,0.08)', bgcolor: 'var(--awm-white)', overflow: { xs: 'hidden', md: 'visible' } }}>
      <Box data-reader-heading sx={{ position: { xs: 'static', md: 'sticky' }, top: { md: 'var(--awm-navbar-height)' }, zIndex: 1100, borderRadius: '14px 14px 0 0', px: { xs: 2, md: 4 }, py: { xs: 2.25, md: 2.75 }, bgcolor: '#0e2e1f', backgroundImage: `url("data:image/svg+xml,%3Csvg width='6' height='6' viewBox='0 0 6 6' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M5 0h1L0 6V5zM6 5v1H5z' fill='%23d4a843' fill-opacity='.08'/%3E%3C/svg%3E")` }}>
        <Box sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 2 }}>
          <Box sx={{ textAlign: 'center', minWidth: 0 }}>
            <Typography sx={{ color: '#d4a843', fontFamily: 'var(--font-sans), sans-serif', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', mb: 0.45 }}>
              <LocalisedContent original={bookTitle} arabic={bookTitleAr}/> · {language === 'ar' ? awmT("Arabic") : awmT("English")}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 1.5 }}>
            <Typography component="h1" sx={{ color: '#fff', fontFamily: 'var(--font-heading)', fontSize: { xs: 24, md: 31 }, lineHeight: 1.15, fontWeight: 600 }}>
              <LocalisedContent original={chapterTitle} arabic={chapterTitleAr}/>
            </Typography>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 1 }}>
            {/* Audio, Chapters and Settings joined as one pill; the
               reading-view toggle lives in the settings dialog. */}
            <ButtonGroup
              aria-label={awmT("Reader controls")}
              sx={{
                borderRadius: '9999px',
                width: { xs: 'min(100%, 280px)', md: `min(100%, ${chapters.length > 0 ? 420 : 280}px)` },
                maxWidth: '100%',
                '& .MuiButton-root': { flex: '1 1 0%', minWidth: 0, minHeight: 44, px: 2, textTransform: 'none', fontFamily: 'var(--font-sans), sans-serif', fontWeight: 600, whiteSpace: 'nowrap', '& .MuiButton-startIcon': { mr: 0.5, ml: 0 } },
              }}
            >
              {button}
              {chapters.length > 0 && <ChapterListButton bookSlug={bookSlug} chapters={chapters} currentChapterSlug={chapterSlug} language={language} hasAudio={Boolean(selectedAudio)} adminPreview={adminPreview} />}
              <Button
                onClick={() => setSettingsOpen(true)}
                startIcon={<Settings sx={{ fontSize: 17 }} />}
                aria-expanded={settingsOpen}
                sx={{ borderRadius: '0 9999px 9999px 0 !important', color: { xs: 'var(--awm-bark)', md: '#fff' }, bgcolor: { xs: 'var(--awm-white)', md: 'transparent' }, borderColor: { xs: 'var(--awm-gold)', md: 'rgba(255,255,255,.25)' }, '&:hover': { bgcolor: { xs: 'var(--awm-white)', md: 'rgba(255,255,255,0.1)' } } }}
              >
                <UiText>{"Settings"}</UiText></Button>
            </ButtonGroup>

          </Box>
        </Box>
        {player}
      </Box>

      {structuredPages ? (
        <Box ref={contentRef} id="reader-content" data-reader-mode="structured" style={{ '--structured-scale': textScale, '--structured-arabic-font': READER_FONT_FAMILIES[readerFont] } as CSSProperties} sx={{ minWidth: 0, px: { xs: 2, md: 6 }, py: { xs: 3, md: 5 }, scrollMarginTop: '80px' }}>
          <div id={`sentence-${position.block}`} data-reader-block={position.block}>{structuredPages[page - 1]}</div>
        </Box>
      ) : view === 'lines' ? (
        <Box ref={contentRef} id="reader-content" data-reader-mode="lines" sx={{ px: { xs: 2.5, md: 6 }, py: { xs: 3, md: 5 }, scrollMarginTop: '80px' }}>
          {visibleParagraphs.map((paragraph, paragraphIndex) => (
            <Box key={paragraphIndex} sx={{ '& + &': { mt: { xs: 2.5, md: 3.5 } } }}>
              {paragraph.map((block, blockIndex) => {
                const sentenceIndex = blockIndexByBlock.get(block) ?? blockIndex
                return (
                <TranscriptBlock
                  key={sentenceIndex}
                  id={`sentence-${sentenceIndex}`}
                  blockIndex={sentenceIndex}
                  active={activeAudioBlock===sentenceIndex}
                  timestamp={audioStartByBlock.get(sentenceIndex)}
                  interactive={audioActive&&audioStartByBlock.has(sentenceIndex)}
                  onClick={audioActive&&audioStartByBlock.has(sentenceIndex)?event=>{if(!(event.target as HTMLElement).closest('button,a'))seekAudioToBlock(sentenceIndex)}:undefined}
                  onTimestampClick={audioActive&&audioStartByBlock.has(sentenceIndex)?()=>seekAudioToBlock(sentenceIndex):undefined}
                  scrollMarginTop="96px"
                >
                  <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      {language === 'ar' ? (
                        <>
                          <Typography component="div" lang="ar" dir="rtl" sx={{ fontFamily: READER_FONT_FAMILIES[readerFont], fontSize: { xs: 23 * textScale, md: 29 * textScale }, fontWeight: 500, lineHeight: 2.05, color: 'var(--awm-bark)', textAlign: 'right' }}>
                            <ArabicTokens wordHelp={wordHelp} tokens={block.tokens} punctuation={block.punctuation} mobile={mobileWordPopup} onMobileOpen={openDefinition} />
                          </Typography>
                          {block.translation && <Typography lang="en" dir="ltr" sx={{ mt: 2, color: 'var(--awm-muted)', fontFamily: 'var(--font-sans), sans-serif', fontSize: { xs: 14 * textScale, md: 15 * textScale }, lineHeight: 1.7 }}>{block.translation}</Typography>}
                        </>
                      ) : (
                        <>
                          <Typography lang="en" dir="ltr" sx={{ color: 'var(--awm-bark)', fontFamily: 'var(--font-sans), sans-serif', fontSize: { xs: 18 * textScale, md: 20 * textScale }, lineHeight: 1.75 }}>{block.translation}</Typography>
                          <Typography component="div" lang="ar" dir="rtl" sx={{ mt: 2, color: 'var(--awm-muted)', fontFamily: READER_FONT_FAMILIES[readerFont], fontSize: { xs: 18 * textScale, md: 21 * textScale }, lineHeight: 1.8, textAlign: 'right' }}><ArabicTokens wordHelp={wordHelp} tokens={block.tokens} punctuation={block.punctuation} mobile={mobileWordPopup} onMobileOpen={openDefinition} /></Typography>
                        </>
                      )}
                    </Box>
                  </Box>
                </TranscriptBlock>
                )
              })}
            </Box>
          ))}

        </Box>
      ) : (
        <Box ref={contentRef} id="reader-content" data-reader-mode="book" sx={{ scrollMarginTop:'80px', px: { xs: 2.5, md: 7 }, py: { xs: 4, md: 7 }, background: 'var(--awm-white)' }}>
          <Box lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'} sx={{ maxWidth: 1120, mx: 'auto', fontFamily: language === 'ar' ? READER_FONT_FAMILIES[readerFont] : 'var(--font-sans), sans-serif', fontSize: { xs: (language === 'ar' ? 23 : 18) * textScale, md: (language === 'ar' ? 28 : 20) * textScale }, fontWeight: language === 'ar' ? 500 : 400, lineHeight: language === 'ar' ? 2.05 : 1.9, color: 'var(--awm-bark)', textAlign: language === 'ar' ? 'justify' : 'left', textAlignLast: language === 'ar' ? 'right' : 'auto', textJustify: 'inter-word' }}>
            {visibleParagraphs.map((paragraph, paragraphIndex) => (
              <Box component="p" key={paragraphIndex} sx={{ m: 0, '& + &': { mt: { xs: 2.5, md: 3.5 } } }}>
                {language === 'ar'
                  ? paragraph.map((block, blockIndex) => <span key={blockIndex} id={`sentence-${blockIndexByBlock.get(block)}`} data-reader-block={blockIndexByBlock.get(block)} style={{backgroundColor:activeAudioBlock===blockIndexByBlock.get(block)?'rgba(184,134,11,0.18)':'transparent'}}>{blockIndex > 0 ? ' ' : ''}<ArabicTokens wordHelp={wordHelp} tokens={block.tokens} punctuation={block.punctuation} mobile={mobileWordPopup} onMobileOpen={openDefinition} /></span>)
                  : paragraph.map((block,index)=><span key={index} id={`sentence-${blockIndexByBlock.get(block)}`} data-reader-block={blockIndexByBlock.get(block)} style={{backgroundColor:activeAudioBlock===blockIndexByBlock.get(block)?'rgba(184,134,11,0.18)':'transparent'}}>{index>0?' ':''}{block.translation}</span>)}
              </Box>
            ))}
          </Box>
        </Box>
      )}
      <Box sx={{ px: { xs: 2, md: 4 }, pb: { xs: 1, md: 3 } }}>
        {(
          <Box component="nav" aria-label={awmT("Chapter pages")} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: { xs: 1, sm: 2 }, mt: { xs: 2, md: 4 } }}>
            <IconButton
              aria-label={awmT("Previous Page")}
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1}
              sx={{ justifySelf: 'start', width: 36, height: 36, color: 'var(--awm-bark)' }}
            >
              <ChevronLeft />
            </IconButton>
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minWidth: 0 }}>
              {totalPages > 1 && <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 0.25, mt: 0.5 }}>
                {paginationItems(page, totalPages).map(item => typeof item === 'number' ? (
                  <Button
                    key={item}
                    size="small"
                    variant={item === page ? 'contained' : 'text'}
                    aria-label={`${awmT("Page")} ${item}`}
                    aria-current={item === page ? 'page' : undefined}
                    onClick={() => goToPage(item)}
                    sx={{ minWidth: 28, width: 28, height: 28, p: 0, borderRadius: '6px', fontFamily: 'var(--font-sans), sans-serif', fontSize: 12, color: item === page ? '#fff' : 'var(--awm-muted)', bgcolor: item === page ? 'var(--awm-gold)' : 'transparent', '&:hover': { bgcolor: item === page ? 'var(--awm-gold)' : 'color-mix(in srgb, var(--awm-gold) 8%, transparent)' } }}
                  >
                    {item}
                  </Button>
                ) : <Typography key={item} sx={{ px: 0.5, color: 'var(--awm-muted)', fontSize: 12 }}>…</Typography>)}
              </Box>}
            </Box>
            <IconButton
              aria-label={awmT("Next Page")}
              onClick={() => goToPage(page + 1)}
              disabled={page >= totalPages}
              sx={{ justifySelf: 'end', width: 36, height: 36, color: 'var(--awm-bark)' }}
            >
              <ChevronRight />
            </IconButton>
          </Box>
        )}
      </Box>
      </Paper>
      {selectedAudio && <Box aria-hidden="true" data-reader-playback-clearance sx={{ height: { xs: 'calc(60px + env(safe-area-inset-bottom))', md: 0 } }} />}
      {!adminPreview&&page===totalPages&&<ChapterNavigation bookSlug={bookSlug} />}
      <MobileDefinitionSheet
        open={mobileWordPopup && definitionOpen}
        entry={selectedDefinition?.entry ?? null}
        onClose={closeDefinition}
        onExited={clearDefinition}
        textScale={textScale}
      />
    </>
  )
  /* ChapterAudioPlayer stays mounted regardless of whether the current
     language has audio: it owns the reader chrome via the render prop, and
     unmounting it on a language switch would tear down (and blink) the
     settings dialog along with the rest of the reader. The settings dialog
     itself renders here, outside that subtree, so it survives audio wrapper
     swaps. */
  return <>
    <BookReaderSettingsDialog
      structured={structuredPages !== undefined}
      open={settingsOpen}
      onClose={() => setSettingsOpen(false)}
      readerFont={readerFont}
      onReaderFontChange={selectReaderFont}
      textScale={textScale}
      onTextScaleChange={setReaderTextScale}
      view={view}
      onViewChange={selectView}
      language={language}
      onLanguageChange={selectLanguage}
      audioRate={audioRate}
      onAudioRateChange={setAudioRate}
      hasAudio={Boolean(selectedAudio)}
      audioLanguages={audio.map(item => item.language)}
      audioMode={effectiveAudioMode}
      onAudioModeChange={setAudioMode}
      canBilingual={canBilingual}
    />
    <ChapterAudioPlayer
      /* Keyed by chapter only: the narration-language switch happens inside
         the panel, and the expanded Audio control must survive it. */
      key={audio[0]?.chapterId ?? 'no-audio'}
      audio={selectedAudio ?? null}
      chapterTitle={chapterTitle}
      bilingual={effectiveAudioMode === 'bilingual'}
      bilingualAudio={{ arabic: audio.find(item => item.language === 'ar')!, english: audio.find(item => item.language === 'en')! }}
      onPositionChange={followAudio}
      onActiveChange={setAudioActive}
      controlsRef={audioControlsRef}
      seekRequest={audioSeek}
      pageStarts={pageStarts}
      blockCount={sourceLength}
      render={renderReader}
    />
  </>
}
