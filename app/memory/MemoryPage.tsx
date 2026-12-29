'use client'
import { MEMBERSHIP_ENABLED } from '@/supabase/functions/_shared/membership'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'
import LocalisedContent from '@/app/components/LocalisedContent'
import {localisedText} from '@/app/lib/localisation/locale'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import Link from 'next/link'
import LearningSignInGate from '@/app/components/LearningSignInGate'
import { boundedRead } from '@/app/lib/readRecovery'
import InfoOutlined from '@mui/icons-material/InfoOutlined'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { initialPractice, practiceReducer } from '@/app/lib/memorySession'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowForward,
  CheckCircleOutlined,
  PlayCircleOutlineRounded,
  PsychologyOutlined,
  Refresh,
  VisibilityOutlined,
} from '@mui/icons-material'
import { Alert, Autocomplete, Box, Button, Container, LinearProgress, Paper, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import PremiumPrompt from "@/app/components/PremiumPrompt"
import { MemoryPageLoading } from '@/app/components/PageLoading'
import UpgradeButton from '@/app/components/UpgradeButton'
import { MEMORY } from "@/app/lib/entitlements"
import { beginMemorySession, loadMemoryProgress, type SavedMemorySession, submitMemoryReview, type MemoryLibrary, type MemoryShowSource } from '@/app/actions/memory'
import { useAuth } from '@/app/AuthContext'
import type { MemoryDirection, MemoryRating } from '@/app/lib/memory'

const DIRECTION_KEY = 'awm-memory-direction-v1'
const DIRECTION_EVENT = 'awm-memory-direction-change'
const CARD_COUNT_OPTIONS = [5, 10, 15, 20] as const

function getDirectionSnapshot(): MemoryDirection {
  try {
    return window.localStorage.getItem(DIRECTION_KEY) === 'english' ? 'english' : 'arabic'
  } catch {
    return 'arabic'
  }
}

function subscribeToDirection(onChange: () => void): () => void {
  const handleStorage = (event: StorageEvent) => { if (event.key === DIRECTION_KEY) onChange() }
  window.addEventListener('storage', handleStorage)
  window.addEventListener(DIRECTION_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', handleStorage)
    window.removeEventListener(DIRECTION_EVENT, onChange)
  }
}

export default function MemoryPage(props: { library: MemoryLibrary; loadError?: string; embedded?: boolean; onContinue?: () => void }) {
  const { user, loading } = useAuth()
  if (loading) return <MemoryPageLoading />
  if (!user) return props.embedded ? <Alert severity="info"><UiText>{"Sign in to practise Memory."}</UiText>{' '}<Button onClick={()=>window.dispatchEvent(new CustomEvent('open-auth-dialog',{detail:{mode:'signin'}}))}><UiText>{"Sign In"}</UiText></Button></Alert> : <LearningSignInGate activity="Memory" />
  return <MemorySession key={`${user?.id ?? 'guest'}:${props.library.selectedShowId ?? ''}:${props.library.selectedEpisodeId ?? ''}`} {...props} />
}

function MemorySession({ library, loadError, embedded = false, onContinue }: { library: MemoryLibrary; loadError?: string; embedded?: boolean; onContinue?: () => void }) {
 const {t:awmT,locale}=useWebsiteLocale()

  const router = useRouter()
  const { user, loading } = useAuth()
  const direction = useSyncExternalStore<MemoryDirection>(subscribeToDirection, getDirectionSnapshot, () => 'arabic')
  const initialCardCount = library.scope === 'global' ? 10 : Math.min(20, library.recommendedCardCount)
  const [selectedCardCount, setSelectedCardCount] = useState<number>(initialCardCount)
  const [practice, dispatch] = useReducer(practiceReducer, library.cards.slice(0, Math.min(initialCardCount, library.cards.length)), initialPractice)
  const { cards, index, revealed, completed, completionIds, sessionId } = practice
  const started = practice.phase !== 'selection'
  const complete = practice.phase === 'complete'
  const activePractice = practice.phase === 'practice'
  const reducedMotion = useReducedMotion()
  const [navigating, startNavigation] = useTransition()
  const [used, setUsed] = useState(0)
  const [premium, setPremium] = useState(false)
  const [progressReady, setReady] = useState(false)
  const ready = (!user && !loading) || progressReady
  const [progressError, setProgressError] = useState('')
  const [progressLoading, setProgressLoading] = useState(Boolean(user))
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [upgrade, setUpgrade] = useState(false)
  const pendingStart = useRef<SavedMemorySession|null>(null)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  const submitted = useRef(new Set<string>())
  const reviewVersion = useRef(0)
  const progressRequest = useRef(0)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const limited = MEMBERSHIP_ENABLED && !premium && used >= MEMORY.dailyFreeSessions && !activePractice
  useEffect(() => {
    if (loading || !user) return
    let active = true
    const load = () => {
      const version = reviewVersion.current, request = ++progressRequest.current
      void boundedRead(loadMemoryProgress(), 10000).then(result => {
        if (!result.ok) throw new Error(result.error)
        const progress = result.data
        if (!active || version !== reviewVersion.current || request !== progressRequest.current || busyRef.current) return
        setUsed(progress.used); setPremium(progress.premium); setReady(true); setProgressError('')
      }).catch(error => {
        if (active && version === reviewVersion.current && request === progressRequest.current && !busyRef.current) { setReady(false); setProgressError(error instanceof Error ? error.message : 'Unable to load Memory progress.') }
      }).finally(() => { if (active) setProgressLoading(false) })
    }
    load()
    /* Recheck current access while visible, including before a new session. */
    const refresh = () => { if (document.visibilityState === 'visible') load() }
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    window.addEventListener('account-access-changed', refresh)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('account-access-changed', refresh) }
  }, [loading, user, loadAttempt, started])
  const retryProgress = () => { setProgressLoading(true); setProgressError(''); setLoadAttempt(value => value + 1) }
  const card = cards[index]

  const chooseDirection = (next: MemoryDirection) => {
    try { window.localStorage.setItem(DIRECTION_KEY, next) } catch { /* local persistence is optional */ }
    window.dispatchEvent(new Event(DIRECTION_EVENT))
  }

  const finishCard = useCallback(async (rating: MemoryRating) => {
    const completionId = completionIds[index]
    if (!card || !revealed || !completionId || submitted.current.has(completionId) || busyRef.current || navigating || limited || loading || (Boolean(user) && !ready)) return
    busyRef.current = true; setSaving(true); setSaveError(''); reviewVersion.current += 1
    try {
      if (user) {
        const response = await submitMemoryReview(card.id, rating, completionId, { sessionId, cards, index: index + 1, completed: completed + 1, direction, completionIds })
        if (!mounted.current) return
        if (!response.ok) { setSaveError(response.error); return }
        const result = response.data
        setUsed(result.used)
        if (!result.accepted) { setUpgrade(true); return }
      }
      submitted.current.add(completionId)
      dispatch({type:'advance',completionId})
    } catch { if (mounted.current) setSaveError('Unable to save this card. Your place is unchanged; please retry.') }
    finally { reviewVersion.current += 1; busyRef.current = false; if (mounted.current) setSaving(false) }
  }, [card, cards, completed, completionIds, direction, index, limited, sessionId, revealed, user, ready, loading, navigating])

  // Each completed card is committed before navigation is enabled. Exit does
  // not save an unfinished queue for restoration on a later visit.
  const exitPractice = async () => {
    if (busyRef.current || navigating) return
    pendingStart.current=null
    dispatch({type:'exit'})
  }

  useEffect(() => {
    if (!started || saving || limited) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('button, input, textarea, [role=dialog]')) return
      if ((event.key === ' ' || event.key.toLowerCase() === 'r') && !revealed) {
        event.preventDefault()
        dispatch({type:'reveal'})
      } else if (revealed && event.key === '1') {
        void finishCard('again')
      } else if (revealed && (event.key === '2' || event.key === 'ArrowRight')) {
        void finishCard('known')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [finishCard, revealed, started, saving, limited])

  const selectedShow = useMemo(() => library.shows.find((show) => show.id === library.selectedShowId) ?? null, [library.selectedShowId, library.shows])
  const chooseShow = (_: unknown, show: MemoryShowSource | null) => {
    router.push(show ? `/memory?show=${encodeURIComponent(show.id)}` : '/memory')
  }
  const chooseCardCount = (count: typeof CARD_COUNT_OPTIONS[number]) => {
    if (activePractice || busyRef.current) return
    pendingStart.current=null
    setSelectedCardCount(count)
    dispatch({type:'select',cards:library.cards.slice(0, Math.min(count, library.cards.length))})
  }
  const restart = useCallback(async () => {
    if (loading || busyRef.current || navigating || (Boolean(user) && !ready)) return
    if (!user) { window.dispatchEvent(new CustomEvent('open-auth-dialog',{detail:{mode:'signin'}})); return }
    if (limited && !pendingStart.current) { setUpgrade(true); return }
    const deck = library.cards.slice(0, Math.min(selectedCardCount, library.cards.length))
    if (!deck.length) return
    busyRef.current = true; setSaving(true); setSaveError('')
    try {
      const state = pendingStart.current ?? { cards: deck, index: 0, completed: 0, direction, sessionId: crypto.randomUUID(), completionIds: deck.map(() => crypto.randomUUID()) }
      pendingStart.current=state
      if (user) {
        const result = await beginMemorySession(state)
        if (!mounted.current) return
        if(result.status==='upgrade'){pendingStart.current=null;setUpgrade(true);return}
        setUsed(result.used)
        Object.assign(state,result.state)
      }
      pendingStart.current=null; submitted.current.clear(); dispatch({type:'begin',session:state})
    } catch { if (mounted.current) setSaveError('Unable to start your session. Please try again.') }
    finally { busyRef.current = false; if (mounted.current) setSaving(false) }
  }, [loading, navigating, user, ready, limited, library.cards, selectedCardCount, direction])
  const autoStarted = useRef(false)
  useEffect(() => {
    if (!embedded || !ready || loading || !user || started || limited || autoStarted.current) return
    const timer = setTimeout(() => { autoStarted.current = true; void restart() }, 0)
    return () => clearTimeout(timer)
  }, [embedded, ready, loading, user, started, limited, restart])
  const requestNewCards = () => {
    if (busyRef.current || navigating || loading) return
    if (embedded && onContinue) { onContinue(); return }
    const params = new URLSearchParams({ new: '1', deck: crypto.randomUUID() })
    if (library.selectedEpisodeId) params.set('episode', library.selectedEpisodeId)
    else if (library.selectedShowId) params.set('show', library.selectedShowId)
    startNavigation(() => router.push(`/memory?${params.toString()}`, {scroll:false}))
  }
  const skip = () => {
    if (busyRef.current || navigating || limited || loading || (Boolean(user) && !ready)) return
    dispatch({type:'skip',completionId:completionIds[index]}); setSaveError('')
  }

  const empty = cards.length === 0
  const prompt = card ? (direction === 'english' ? card.arabic : card.english) : ''
  const answer = card ? (direction === 'english' ? card.english : card.arabic) : ''
  const promptIsArabic = direction === 'english'

  if (embedded && (limited || upgrade)) return <Alert severity="info"><UiText>{"You have used today's free Memory session."}</UiText>{' '}<Button href="/memory"><UiText>{"Memory options"}</UiText></Button></Alert>

  return (
    <Box component="div" sx={{ minHeight: { xs: 'calc(100vh - 56px)', md: 'calc(100vh - 64px)' }, '@supports (height: 100dvh)': { minHeight: embedded ? 0 : { xs: 'calc(100dvh - 56px)', md: 'calc(100dvh - 64px)' } }, bgcolor: 'var(--awm-cream-light)', pb: { xs: 4, md: 8 }, ...(embedded ? { minHeight: 0, pb: 0, '& > .MuiContainer-root': { p: 0 }, '& h1': { fontSize: 24 } } : {}) }}>
      <Container data-memory-page maxWidth="md" sx={{ pt: activePractice ? {xs:1.5,md:2} : { xs: 2.5, md: 5 }, px: { xs: 2, sm: 3 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ width: 44, height: 44, display: 'grid', placeItems: 'center', borderRadius: '12px', bgcolor: 'color-mix(in srgb, var(--awm-gold) 13%, transparent)', color: 'var(--awm-gold)' }}><PsychologyOutlined /></Box>
          <Box>
            <Typography component="h1" sx={{ fontFamily: 'var(--font-heading)', fontSize: { xs: 32, md: 44 }, fontWeight: 600, color: 'var(--awm-bark)', lineHeight: 1.05 }}><UiText>{"Memory"}</UiText></Typography>
            <Typography sx={{ mt: 0.25, color: 'var(--awm-muted)', fontFamily: 'var(--font-sans), sans-serif', fontSize: { xs: 13, md: 15 } }}><UiText>{"Recall useful phrases from real show transcripts."}</UiText></Typography>
          </Box>
        </Box>

        <AnimatePresence initial={false}>
        {!activePractice && <motion.div key="selection" initial={{opacity:0,height:0}} animate={{opacity:1,height:'auto'}} exit={{opacity:0,height:0}} transition={reducedMotion ? {duration:0} : {opacity:{duration:0.12},height:{duration:0.22,delay:0.12}}} style={{overflow:'hidden'}}>
        <Paper elevation={0} sx={{ mt: 3, p: { xs: 2, sm: 2.5 }, border: '1px solid color-mix(in srgb, var(--awm-bark) 11%, transparent)', borderRadius: '14px', bgcolor: 'var(--awm-white)' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0,1fr) auto' }, alignItems: 'center', gap: 1.5 }}>
            <Autocomplete
              options={library.shows}
              value={selectedShow}
              onChange={chooseShow}
              getOptionLabel={(option) => localisedText(locale,option.title,option.titleAr)}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              renderInput={(params) => <TextField {...params} size="small" label={awmT("Search or choose a show")} />}
            />
            <Button onClick={embedded && onContinue ? onContinue : () => router.push('/memory')} startIcon={<Refresh />} variant={library.scope === 'global' ? 'contained' : 'outlined'} sx={{ minHeight: 40, bgcolor: library.scope === 'global' ? 'var(--awm-forest)' : undefined, color: library.scope === 'global' ? '#fff' : 'var(--awm-forest)', borderRadius: '9px', textTransform: 'none', '&:hover': { bgcolor: library.scope === 'global' ? '#174832' : 'color-mix(in srgb, var(--awm-forest) 7%, transparent)' } }}><UiText>{"Random practice"}</UiText></Button>
          </Box>
          <Box sx={{ mt: 1.75, display: 'flex', alignItems: { xs: 'stretch', sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', gap: 1.5 }}>
            <ToggleButtonGroup exclusive size="small" value={direction} onChange={(_, value: MemoryDirection | null) => value && chooseDirection(value)} aria-label={awmT("Practice direction")} sx={{ '& .MuiToggleButton-root': { minHeight: 40, flex: { xs: 1, sm: 'initial' }, px: 2, borderColor: 'color-mix(in srgb, var(--awm-bark) 16%, transparent)', color: 'var(--awm-muted)', textTransform: 'none', '&.Mui-selected': { bgcolor: 'color-mix(in srgb, var(--awm-gold) 14%, transparent)', color: 'var(--awm-bark)', fontWeight: 700 } } }}>
              <ToggleButton value="arabic"><UiText>{"Practice Arabic"}</UiText></ToggleButton>
              <ToggleButton value="english"><UiText>{"Practice English"}</UiText></ToggleButton>
            </ToggleButtonGroup>
            <Typography sx={{ color: 'var(--awm-muted)', fontFamily: 'var(--font-sans), sans-serif', fontSize: 12 }}><LocalisedContent original={awmT(library.scopeTitle)} arabic={library.scopeTitleAr}/> · {cards.length}{' '}<UiText>{"cards"}</UiText></Typography>
          </Box>
          <Box sx={{ mt: 2, pt: 1.75, borderTop: '1px solid color-mix(in srgb, var(--awm-bark) 9%, transparent)' }}>
            <Typography sx={{ color: 'var(--awm-bark)', fontFamily: 'var(--font-sans), sans-serif', fontSize: 13, fontWeight: 700 }}>
              {library.scope === 'global' ? awmT("How many cards would you like to practise?") : `${library.scope === 'show' ? 'Based on these transcripts' : 'Based on this transcript'}: Recommended ${library.recommendedCardCount} cards`}
            </Typography>
            <Box role="group" aria-label={awmT("Choose Memory card count")} sx={{ mt: 1, display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: { xs: 0.65, sm: 1 } }}>
              {CARD_COUNT_OPTIONS.map((count) => {
                const recommended = library.scope !== 'global' && count === library.recommendedCardCount
                const selected = count === selectedCardCount
                return <Button key={count} onClick={() => chooseCardCount(count)} disabled={activePractice || saving || navigating} variant={selected ? 'contained' : 'outlined'} aria-label={awmT('{count} cards',{count})+(recommended?awmT(', recommended'):'')} aria-pressed={selected} sx={{ minWidth: 0, minHeight: 48, px: 0.5, borderRadius: '9px', borderColor: recommended ? 'var(--awm-gold)' : 'color-mix(in srgb, var(--awm-bark) 18%, transparent)', bgcolor: selected ? 'var(--awm-gold)' : 'transparent', color: selected ? '#fff' : 'var(--awm-bark)', fontWeight: 800, lineHeight: 1.1, display: 'flex', flexDirection: 'column', '&:hover': { bgcolor: selected ? '#946c08' : 'color-mix(in srgb, var(--awm-gold) 8%, transparent)' } }}>{count}{recommended && <Box component="span" sx={{ mt: 0.35, fontSize: 8.5, fontWeight: 700, textTransform: 'none' }}><UiText>{"Recommended"}</UiText></Box>}</Button>
              })}
            </Box>
            {library.availableCardCount < selectedCardCount && <Typography sx={{ mt: 1, color: 'var(--awm-muted)', fontFamily: 'var(--font-sans), sans-serif', fontSize: 11.5, lineHeight: 1.45 }}><UiText>{"This source has"}</UiText>{' '}{library.availableCardCount}{' '}<UiText>{"high-quality"}</UiText>{' '}{library.availableCardCount === 1 ? 'card' : awmT("cards")}<UiText>{", so the deck will use those without padding or duplicates."}</UiText></Typography>}
          </Box>
        </Paper>
        </motion.div>}
        </AnimatePresence>

        <PremiumPrompt open={upgrade} onClose={() => setUpgrade(false)} reason={`You've used today's free Memory session. Upgrade to AWM+ for unlimited Memory sessions.`} />
        {progressLoading && <Box role="status" sx={{ mt: 2 }}><Typography><UiText>{"Loading Memory progress..."}</UiText></Typography><LinearProgress /></Box>}
        {progressError && <Alert severity="error" sx={{ mt: 2 }} action={<Button onClick={retryProgress} disabled={progressLoading}><UiText>{"Retry"}</UiText></Button>}>{progressError}</Alert>}

        {saveError && <Alert severity="error" sx={{ mt: 2 }}>{saveError}</Alert>}
        {limited && <Paper role="status" variant="outlined" sx={{ mt: 2, mx: 'auto', maxWidth: 480, p: {xs: 2, sm: 3}, textAlign: 'center', borderRadius: 3 }}><InfoOutlined sx={{ color: 'var(--awm-gold)', mb: 1 }} /><Typography><UiText>{"You've used today's free Memory session."}</UiText></Typography><Typography sx={{ mt: 1, color: 'text.secondary' }}><UiText>{"Unlock unlimited Memory sessions. Your completed reviews and learning progress are preserved."}</UiText></Typography><UpgradeButton onClick={() => setUpgrade(true)} sx={{ mt: 2, minHeight: 48, fontSize: {xs: 13, sm: 15} }}/></Paper>}
        {loadError && <Alert severity="error" sx={{ mt: 2.5 }}>{loadError}</Alert>}
        {library.missingScope && <Alert severity="warning" sx={{ mt: 2.5 }}><UiText>{"That source is no longer available. Choose a show or switch to Random practice."}</UiText></Alert>}

        <motion.div layout transition={{duration:reducedMotion ? 0 : 0.28}} style={{position:'relative'}}>
        {loadError ? <Box sx={{ mt: 2 }}><Button onClick={() => router.refresh()}><UiText>{"Retry loading Memory cards"}</UiText></Button></Box> : empty ? (
          <Paper elevation={0} sx={{ mt: 3, p: { xs: 4, md: 6 }, textAlign: 'center', borderRadius: '16px', border: '1px solid color-mix(in srgb, var(--awm-gold) 24%, transparent)', bgcolor: 'var(--awm-white)' }}>
            <PsychologyOutlined sx={{ fontSize: 52, color: 'var(--awm-gold)' }} />
            <Typography sx={{ mt: 1, fontFamily: 'var(--font-heading)', fontSize: 28, fontWeight: 600, color: 'var(--awm-bark)' }}>{library.newOnly ? awmT("No new cards available") : awmT("No usable transcript cards here yet")}</Typography>
            <Typography sx={{ mt: 0.75, color: 'var(--awm-muted)', fontFamily: 'var(--font-sans), sans-serif' }}>{library.newOnly ? awmT("You have already reviewed every available card in this selection.") : awmT("Memory needs a transcript segment with both Arabic and English.")}</Typography>
            <Button component={Link} href="/memory" variant="contained" sx={{ mt: 2.5, bgcolor: 'var(--awm-forest)', color: '#fff', borderRadius: '9999px', textTransform: 'none', '&:hover': { bgcolor: '#174832' } }}>{library.newOnly ? awmT("Practise reviewed cards") : awmT("Try Random practice")}</Button>
          </Paper>
        ) : !started ? (
          <Paper data-memory-start elevation={0} sx={{ mt: 3, minHeight: { xs: 330, md: 390 }, p: { xs: 3, md: 5 }, display: 'grid', placeItems: 'center', textAlign: 'center', borderRadius: '18px', border: '1px solid color-mix(in srgb, var(--awm-gold) 28%, transparent)', bgcolor: 'var(--awm-white)', boxShadow: '0 18px 50px color-mix(in srgb, var(--awm-bark) 9%, transparent)' }}>
            <Box><Typography sx={{ color: 'var(--awm-gold)', fontFamily: 'var(--font-sans), sans-serif', fontSize: 11, fontWeight: 800, letterSpacing: '.13em', textTransform: 'uppercase' }}><LocalisedContent original={awmT(library.scopeTitle)} arabic={library.scopeTitleAr}/></Typography><Typography sx={{ mt: 1.25, fontFamily: 'var(--font-heading)', fontSize: { xs: 31, md: 39 }, fontWeight: 600, color: 'var(--awm-bark)' }}><UiText>{"Ready to remember?"}</UiText></Typography><Typography sx={{ mt: 1, maxWidth: 520, color: 'var(--awm-muted)', fontFamily: 'var(--font-sans), sans-serif', lineHeight: 1.65 }}><UiText>{"Read the prompt, say the translation aloud or in your head, then reveal the answer."}</UiText></Typography><Button disabled={loading || (Boolean(user) && (!ready || saving))} onClick={() => void restart()} variant="contained" startIcon={<PlayCircleOutlineRounded />} sx={{ mt: 3, minHeight: 48, px: 4, bgcolor: 'var(--awm-gold)', color: '#fff', borderRadius: '9999px', textTransform: 'none', fontWeight: 800, '&:hover': { bgcolor: '#946c08' }, '&:focus-visible': { outline: '3px solid color-mix(in srgb, var(--awm-gold) 45%, transparent)', outlineOffset: 3 } }}><UiText>{"Start"}</UiText></Button></Box>
          </Paper>
        ) : complete ? (
          <Paper elevation={0} sx={{ mt: 3, p: { xs: 4, md: 6 }, textAlign: 'center', borderRadius: '18px', bgcolor: 'var(--awm-white)', border: '1px solid color-mix(in srgb, var(--awm-gold) 28%, transparent)' }}>
            <CheckCircleOutlined sx={{ color: 'var(--awm-gold)', fontSize: 58 }} /><Typography sx={{ mt: 1, fontFamily: 'var(--font-heading)', fontSize: 34, fontWeight: 600, color: 'var(--awm-bark)' }}><UiText>{"Deck complete"}</UiText></Typography><Typography sx={{ mt: 0.75, color: 'var(--awm-muted)', fontFamily: 'var(--font-sans), sans-serif' }}>{completed}{' '}<UiText>{"cards completed"}</UiText></Typography><Box sx={{ mt: 3, display: 'flex', justifyContent: 'center', gap: 1.25, flexWrap: 'wrap' }}>{embedded && onContinue ? <><Button disabled={saving} onClick={onContinue}><UiText>{"Continue"}</UiText></Button><Button href="/" disabled={saving}><UiText>{"Back to Home"}</UiText></Button></> : <><Button disabled={loading || (Boolean(user) && (!ready || saving))} onClick={() => void restart()} startIcon={<Refresh />} variant="contained" sx={{ bgcolor: 'var(--awm-forest)', color: '#fff', borderRadius: '9999px', textTransform: 'none', '&:hover': { bgcolor: '#174832' } }}><UiText>{"Practise again"}</UiText></Button><Button onClick={requestNewCards} disabled={loading || saving || navigating} variant="outlined" sx={{ borderColor: 'var(--awm-gold)', color: 'var(--awm-bark)', borderRadius: '9999px', textTransform: 'none' }}><UiText>{"New"}</UiText></Button><Button disabled={saving} onClick={()=>void exitPractice()}><UiText>{"Exit Practice"}</UiText></Button></>}</Box>
          </Paper>
        ) : card && (
          <Box sx={{ mt: 1.5 }}>
            <Paper elevation={0} aria-live="polite" sx={{ p: { xs: 2.25, sm: 3.5 }, borderRadius: '18px', border: '1px solid color-mix(in srgb, var(--awm-gold) 28%, transparent)', bgcolor: 'var(--awm-white)', boxShadow: '0 12px 36px color-mix(in srgb, var(--awm-bark) 9%, transparent)' }}>
              <Box sx={{ textAlign: 'center' }}>
                <Typography sx={{ color: 'var(--awm-gold)', fontFamily: 'var(--font-sans), sans-serif', fontSize: 10.5, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase' }}>{promptIsArabic ? awmT("Translate into English") : awmT("Translate into Arabic")}</Typography>
                <Typography lang={promptIsArabic ? 'ar' : 'en'} dir={promptIsArabic ? 'rtl' : 'ltr'} sx={{ mt: { xs: 1.75, sm: 2.25 }, fontFamily: promptIsArabic ? 'var(--font-book-naskh), serif' : 'var(--font-heading)', fontSize: { xs: promptIsArabic ? 30 : 26, md: promptIsArabic ? 40 : 34 }, fontWeight: 600, lineHeight: 1.45, color: 'var(--awm-bark)' }}>{prompt}</Typography>
                <Box
                  aria-hidden={!revealed}
                  sx={{
                    display: 'grid',
                    gridTemplateRows: revealed ? '1fr' : '0fr',
                    opacity: revealed ? 1 : 0,
                    transition: 'grid-template-rows 300ms cubic-bezier(.2,.8,.2,1), opacity 220ms ease 70ms',
                    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                  }}
                >
                  <Box sx={{ minHeight: 0, overflow: 'hidden' }}>
                    <Box sx={{ mt: { xs: 2.25, sm: 3 }, pt: { xs: 2.25, sm: 3 }, borderTop: '1px solid color-mix(in srgb, var(--awm-gold) 28%, transparent)' }}>
                      <Typography sx={{ color: 'var(--awm-muted-light)', fontFamily: 'var(--font-sans), sans-serif', fontSize: 10, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase' }}><UiText>{"Answer"}</UiText></Typography>
                      <Typography lang={promptIsArabic ? 'en' : 'ar'} dir={promptIsArabic ? 'ltr' : 'rtl'} sx={{ mt: 1.1, fontFamily: promptIsArabic ? 'var(--font-heading)' : 'var(--font-book-naskh), serif', fontSize: { xs: promptIsArabic ? 24 : 29, md: promptIsArabic ? 30 : 38 }, fontWeight: 600, lineHeight: 1.5, color: 'var(--awm-forest)' }}>{answer}</Typography>
                    </Box>
                  </Box>
                </Box>
              </Box>
              <Box sx={{ mt: { xs: 2.5, sm: 3 } }}>
                <Typography sx={{ mb: 1.25, textAlign: 'center', color: 'var(--awm-muted-light)', fontFamily: 'var(--font-sans), sans-serif', fontSize: 11 }}><LocalisedContent original={card.showTitle} arabic={library.shows.find(show=>show.id===card.showId)?.titleAr}/> · {card.episodeTitle}</Typography>
                {!revealed ? <Button onClick={() => dispatch({type:'reveal'})} fullWidth variant="contained" startIcon={<VisibilityOutlined />} sx={{ minHeight: 49, bgcolor: 'var(--awm-gold)', color: '#fff', borderRadius: '10px', textTransform: 'none', fontWeight: 800, '&:hover': { bgcolor: '#946c08' }, '&:focus-visible': { outline: '3px solid color-mix(in srgb, var(--awm-gold) 45%, transparent)', outlineOffset: 3 } }}><UiText>{"Reveal"}</UiText></Button> : <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 1.25 }}><Button disabled={(Boolean(user) && !ready) || saving || navigating || limited} onClick={() => void finishCard('again')} variant="outlined" sx={{ minHeight: 48, color: 'var(--awm-bark)', borderColor: 'color-mix(in srgb, var(--awm-bark) 25%, transparent)', borderRadius: '10px', textTransform: 'none', fontWeight: 700 }}><UiText>{"Didn't know"}</UiText></Button><Button disabled={(Boolean(user) && !ready) || saving || navigating || limited} onClick={() => void finishCard('known')} variant="contained" endIcon={<ArrowForward />} sx={{ minHeight: 48, bgcolor: 'var(--awm-forest)', color: '#fff', borderRadius: '10px', textTransform: 'none', fontWeight: 700, '&:hover': { bgcolor: '#174832' } }}><UiText>{"Knew it"}</UiText></Button></Box>}
                <Button component={Link} href={`/cartoons/${encodeURIComponent(card.showSlug)}/${encodeURIComponent(card.episodeSlug)}`} startIcon={<PlayCircleOutlineRounded />} size="small" sx={{ display: 'flex', mx: 'auto', mt: 1.25, color: 'var(--awm-muted)', textTransform: 'none' }}><UiText>{"View source episode"}</UiText></Button>
              </Box>
            </Paper>
            <Box data-memory-actions sx={{display:'flex',justifyContent:'center',alignItems:'center',gap:1,mt:1.5,'& > button':{minHeight:44,textTransform:'none'}}}>
              <Button disabled={(Boolean(user) && !ready) || saving || navigating || limited} onClick={skip}><UiText>{"Skip"}</UiText></Button>
              <Button onClick={requestNewCards} disabled={loading || saving || navigating}><UiText>{"New"}</UiText></Button>
              <Button disabled={saving} onClick={()=>void exitPractice()}><UiText>{"Exit Practice"}</UiText></Button>
            </Box>
            <LinearProgress variant="determinate" value={(index / cards.length) * 100} sx={{ mb: 1.5, height: 6, borderRadius: 99, bgcolor: 'color-mix(in srgb, var(--awm-bark) 8%, transparent)', '& .MuiLinearProgress-bar': { bgcolor: 'var(--awm-gold)', borderRadius: 99 } }} />
            <Box data-memory-progress sx={{ flexWrap:'wrap', mt: 1.25, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 2 }}><Typography sx={{ color: 'var(--awm-muted)', fontFamily: 'var(--font-sans), sans-serif', fontSize: 12 }}><UiText>{"Card"}</UiText>{' '}{index + 1}{' '}<UiText>{"of"}</UiText>{' '}{cards.length}</Typography></Box>
          </Box>
        )}
        </motion.div>
      </Container>
    </Box>
  )
}
