'use client'
import { MEMBERSHIP_ENABLED } from '@/supabase/functions/_shared/membership'

import { useState } from 'react'
import { Alert, Button, LinearProgress, Stack, TextField, Typography } from '@mui/material'
import { UiText, useWebsiteLocale } from '@/app/components/WebsiteLocaleProvider'

interface VideoImportFormProps {
  premium: boolean
  signedIn: boolean
  submitting: boolean
  error?: string
  onSubmit: (url: string) => Promise<boolean>
  onUpgrade: () => void
}

export default function VideoImportForm({ premium, signedIn, submitting, error = '', onSubmit, onUpgrade }: VideoImportFormProps) {
  const { t: awmT } = useWebsiteLocale()
  const [url, setUrl] = useState('')

  async function submit() {
    if (!signedIn) {
      onUpgrade()
      return
    }
    if (await onSubmit(url)) setUrl('')
  }

  return <Stack spacing={2}>
    <Typography color="text.secondary"><UiText>Create a private Arabic learning transcript from a public YouTube video. Imports made here also appear in the app.</UiText></Typography>
    <Alert severity="info" icon={false}><UiText>AI transcription, translation, diacritics and timestamps can contain mistakes. Shorter videos with clear Arabic speech work best. Review the transcript and quality notes before relying on them.</UiText></Alert>
    <TextField
      fullWidth
      label={awmT('YouTube URL')}
      placeholder="https://www.youtube.com/watch?v=…"
      value={url}
      onChange={(event) => setUrl(event.target.value)}
      disabled={submitting}
      slotProps={{ htmlInput: { inputMode: 'url', maxLength: 2048 } }}
    />
    {error && <Alert severity="error"><UiText>{error}</UiText></Alert>}
    {submitting && <LinearProgress aria-label={awmT('Generating transcript')} />}
    <Button variant="contained" disabled={submitting || (signedIn && !url.trim())} onClick={() => void submit()}>
      {submitting ? <UiText>Generating Transcript…</UiText> : signedIn ? <UiText>Generate Transcript</UiText> : <UiText>Sign in to import</UiText>}
    </Button>
    <Typography variant="body2" color="text.secondary">{!MEMBERSHIP_ENABLED ? <UiText>Up to 3 videos or 30 video-minutes per day, with a maximum of 12 minutes per video.</UiText> : premium ? <UiText>AWM+: up to 3 videos or 30 video-minutes per day, with a maximum of 12 minutes per video.</UiText> : <UiText>Free accounts: 1 video per day, up to 5 minutes. AWM+ increases these limits. Existing imports remain available to you.</UiText>}</Typography>
  </Stack>
}
