'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, useMediaQuery } from '@mui/material'
import { submitVideoImport } from '@/app/actions/videoImports'
import { videoImportStatus, type VideoImport } from '@/app/lib/videoImports'
import { UiText, useWebsiteLocale } from '@/app/components/WebsiteLocaleProvider'
import VideoImportForm from './VideoImportForm'

interface VideoImportDialogProps {
  open: boolean
  premium: boolean
  signedIn: boolean
  onClose: () => void
  onUpgrade: () => void
}

export default function VideoImportDialog({ open, premium, signedIn, onClose, onUpgrade }: VideoImportDialogProps) {
  const { t: awmT } = useWebsiteLocale()
  const fullScreen = useMediaQuery('(max-width:599.95px)')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [queued, setQueued] = useState<VideoImport | null>(null)

  async function submit(url: string): Promise<boolean> {
    if (submitting) return false
    setSubmitting(true)
    setError('')
    setQueued(null)
    const result = await submitVideoImport(url)
    setSubmitting(false)
    if (!result.ok) {
      setError(result.error)
      return false
    }
    setQueued(result.video)
    return true
  }

  return <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" fullScreen={fullScreen} aria-label={awmT('Import your video')}>
    <DialogTitle><UiText>Import your video</UiText></DialogTitle>
    <DialogContent dividers>
      <VideoImportForm premium={premium} signedIn={signedIn} submitting={submitting} error={error} onSubmit={submit} onUpgrade={onUpgrade} />
      {queued && <Alert severity="success" sx={{ mt: 2 }}>{queued.title}: <UiText>{videoImportStatus(queued)}</UiText>. <UiText>Track progress in your imports.</UiText></Alert>}
    </DialogContent>
    <DialogActions>
      <Button component={Link} href="/imports" onClick={onClose}><UiText>View your imports</UiText></Button>
      <Button onClick={onClose}><UiText>Close</UiText></Button>
    </DialogActions>
  </Dialog>
}
