'use client'
import { MEMBERSHIP_ENABLED } from '@/supabase/functions/_shared/membership'

import { useState } from 'react'
import { Button } from '@mui/material'
import { OndemandVideo } from '@mui/icons-material'
import { useAuth } from '@/app/AuthContext'
import { getPremiumStatus } from '@/app/lib/premiumStatusCache'
import { usePremiumStatus } from '@/app/lib/usePremiumStatus'
import PremiumPrompt from '@/app/components/PremiumPrompt'
import { useWebsiteLocale } from '@/app/components/WebsiteLocaleProvider'
import VideoImportDialog from './VideoImportDialog'

export default function VideoImportButton() {
  const { t: awmT } = useWebsiteLocale()
  const { user, loading } = useAuth()
  const status = usePremiumStatus(user?.id)
  const [importOpen, setImportOpen] = useState(false)
  const [upgrade, setUpgrade] = useState(false)
  const [checking, setChecking] = useState(false)

  async function openImport() {
    if (!MEMBERSHIP_ENABLED) {
      if (user) setImportOpen(true)
      else window.dispatchEvent(new CustomEvent('open-auth-dialog',{detail:{mode:'signin'}}))
      return
    }
    if (checking) return
    if (status?.signedIn) {
      setImportOpen(true)
      return
    }
    if (status || !user) {
      setUpgrade(true)
      return
    }
    setChecking(true)
    try {
      const current = await getPremiumStatus(user.id)
      if (current.signedIn) setImportOpen(true)
      else setUpgrade(true)
    } catch {
      setUpgrade(true)
    } finally {
      setChecking(false)
    }
  }

  return <>
    <Button
      variant="contained"
      startIcon={<OndemandVideo sx={{ fontSize: 19 }} />}
      disabled={checking || loading}
      onClick={() => void openImport()}
      sx={{
        width: { xs: '100%', sm: 'auto' },
        minHeight: 42,
        px: 1.5,
        borderRadius: '8px',
        borderColor: 'var(--awm-forest)',
        bgcolor: 'var(--awm-forest)',
        color: '#fff',
        fontFamily: 'var(--font-sans), sans-serif',
        fontSize: 14,
        fontWeight: 500,
        textTransform: 'none',
        whiteSpace: 'nowrap',
        '&:hover': { borderColor: '#173f2d', bgcolor: '#173f2d' },
      }}
    >{checking ? awmT('Loading…') : awmT('Import your video')}</Button>
    <VideoImportDialog open={importOpen} signedIn={!MEMBERSHIP_ENABLED ? Boolean(user) : status?.signedIn ?? false} premium={status?.premium ?? false} onClose={() => setImportOpen(false)} onUpgrade={() => { setImportOpen(false); setUpgrade(true) }} />
    <PremiumPrompt open={upgrade} onClose={() => setUpgrade(false)} reason={awmT('Generate private Arabic transcripts from public YouTube videos. Sign in to use the free allowance, or upgrade for higher limits.')} />
  </>
}
