'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Alert, Box, Button, Card, CardContent, CircularProgress, Container, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, Stack, Typography } from '@mui/material'
import { useAuth } from '@/app/AuthContext'
import { listVideoImports, removeVideoImport, submitVideoImport } from '@/app/actions/videoImports'
import PremiumPrompt from '@/app/components/PremiumPrompt'
import SignInRequired from '@/app/components/SignInRequired'
import VideoImportForm from '@/app/components/video-import/VideoImportForm'
import { UiText, useWebsiteLocale } from '@/app/components/WebsiteLocaleProvider'
import { usePremiumStatus } from '@/app/lib/usePremiumStatus'
import { canRetryVideoImport, videoImportActive, videoImportStatus, type VideoImport } from '@/app/lib/videoImports'

export default function VideoImportsPage() {
  const { t: awmT } = useWebsiteLocale()
  const { user, loading: authLoading } = useAuth()
  const userId = user?.id
  const membership = usePremiumStatus(userId)
  const premium = membership?.premium ?? false
  const [videos, setVideos] = useState<VideoImport[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [upgrade, setUpgrade] = useState(false)
  const [error, setError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [removing, setRemoving] = useState<VideoImport | null>(null)
  const [removeBusy, setRemoveBusy] = useState(false)
  const generation = useRef(0)
  const submittingRef = useRef(false)

  const refresh = useCallback(async (initial = false) => {
    if (!userId || submittingRef.current) return
    const request = ++generation.current
    if (initial) setLoading(true)
    try {
      const imports = await listVideoImports()
      if (request !== generation.current) return
      setVideos(imports)
      setError('')
    } catch {
      if (request === generation.current) setError('Your imports could not load. Tap refresh to retry.')
    } finally {
      if (request === generation.current) setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    const request = ++generation.current
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setVideos([])
      setError('')
      setLoading(Boolean(userId))
      if (!userId) return
      void listVideoImports().then((imports) => {
        if (!active || request !== generation.current) return
        setVideos(imports)
      }).catch(() => {
        if (active && request === generation.current) setError('Your imports could not load. Tap refresh to retry.')
      }).finally(() => {
        if (active && request === generation.current) setLoading(false)
      })
    })
    return () => { active = false }
  }, [userId])

  useEffect(() => {
    if (!videos.some(videoImportActive)) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 10000)
    return () => window.clearInterval(timer)
  }, [videos, refresh])

  async function submit(input: string): Promise<boolean> {
    if (submittingRef.current) return false
    submittingRef.current = true
    setSubmitting(true)
    setSubmitError('')
    const result = await submitVideoImport(input)
    submittingRef.current = false
    setSubmitting(false)
    if (!result.ok) {
      setSubmitError(result.error)
      return false
    }
    setVideos((current) => [result.video, ...current.filter((video) => video.id !== result.video.id)])
    return true
  }

  async function confirmRemove() {
    if (!removing || removeBusy) return
    setRemoveBusy(true)
    const result = await removeVideoImport(removing.id)
    if (result.ok) {
      setVideos((current) => current.filter((video) => video.id !== removing.id))
      setRemoving(null)
    } else setError(result.error)
    setRemoveBusy(false)
  }

  return <Container maxWidth="md" sx={{ py: { xs: 3, md: 5 } }}>
    {!authLoading && !user && <SignInRequired title={awmT('Sign in to import YouTube videos')} />}
    <Stack spacing={3}>
      <Box>
        <Typography component="h1" variant="h4" sx={{ mb: 1 }}><UiText>Import Video</UiText></Typography>
        <Typography color="text.secondary"><UiText>Create a private Arabic learning transcript from a public YouTube video. Imports made here also appear in the app.</UiText></Typography>
      </Box>
      <Card variant="outlined">
        <CardContent>
          <VideoImportForm premium={premium} signedIn={Boolean(userId)} submitting={submitting} error={submitError} onSubmit={submit} onUpgrade={() => setUpgrade(true)} />
        </CardContent>
      </Card>
      {(loading || submitting) && <LinearProgress aria-label={awmT('Loading imports')} />}
      {error && <Alert severity="error" action={<Button onClick={() => void refresh(true)}><UiText>Refresh</UiText></Button>}><UiText>{error}</UiText></Alert>}
      <Box>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
          <Typography component="h2" variant="h6"><UiText>Your imports</UiText></Typography>
          <Button disabled={loading || submitting || !userId} onClick={() => void refresh(true)}><UiText>Refresh</UiText></Button>
        </Stack>
        {!loading && userId && !videos.length && <Typography color="text.secondary"><UiText>No imported videos yet.</UiText></Typography>}
        <Stack spacing={2}>
          {videos.map((video) => <Card key={video.id} variant="outlined">
            <CardContent>
              <Stack spacing={1}>
                <Typography variant="h6">{video.title}</Typography>
                {video.channel && <Typography variant="body2" color="text.secondary">{video.channel}</Typography>}
                <Typography role="status" variant="body2"><UiText>{videoImportStatus(video)}</UiText></Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  {video.status === 'ready' && <Button component={Link} href={`/transcripts/${video.id}?from=imports`} variant="contained"><UiText>Open transcript</UiText></Button>}
                  {video.status === 'failed' && canRetryVideoImport(video.errorCode) && <Button disabled={submitting} onClick={() => void submit(`https://www.youtube.com/watch?v=${video.youtubeId}`)}><UiText>Retry</UiText></Button>}
                  <Button color="error" disabled={submitting || removeBusy} onClick={() => setRemoving(video)}><UiText>Remove</UiText></Button>
                </Stack>
              </Stack>
            </CardContent>
          </Card>)}
        </Stack>
      </Box>
      {loading && <CircularProgress aria-label={awmT('Loading your imports')} sx={{ alignSelf: 'center' }} />}
    </Stack>
    <PremiumPrompt open={upgrade} onClose={() => setUpgrade(false)} reason={awmT('Generate private Arabic transcripts from public YouTube videos. Sign in to use the free allowance, or upgrade for higher limits.')} />
    <Dialog open={Boolean(removing)} onClose={() => { if (!removeBusy) setRemoving(null) }} aria-labelledby="remove-import-title">
      <DialogTitle id="remove-import-title"><UiText>Remove this import?</UiText></DialogTitle>
      <DialogContent><Typography>{removing && videoImportActive(removing) ? <UiText>This removes it from your imports. Transcript generation and its provider cost will continue.</UiText> : <UiText>This only removes it from your imports.</UiText>}</Typography></DialogContent>
      <DialogActions>
        <Button disabled={removeBusy} onClick={() => setRemoving(null)}><UiText>Cancel</UiText></Button>
        <Button color="error" disabled={removeBusy} onClick={() => void confirmRemove()}>{removeBusy ? <UiText>Removing…</UiText> : <UiText>Remove</UiText>}</Button>
      </DialogActions>
    </Dialog>
  </Container>
}
