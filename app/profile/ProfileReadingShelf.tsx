'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Box, Button, Skeleton, Typography } from '@mui/material'
import type { PublicProfile } from '@/app/actions/profiles'
import { UiText, useWebsiteLocale } from '@/app/components/WebsiteLocaleProvider'

export default function ProfileReadingShelf({ userId }: { userId: string }) {
  const { locale, t } = useWebsiteLocale()
  const [items, setItems] = useState<PublicProfile['shelf'] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    let active = true
    void fetch(`/api/profile/${encodeURIComponent(userId)}/shelf`, { cache: 'no-store', signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Shelf unavailable'); return response.json() as Promise<PublicProfile['shelf']> })
      .then(value => { if (active) setItems(value) })
      .catch(() => { if (active) setFailed(true) })
      .finally(() => clearTimeout(timer))
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [userId, attempt])
  return <Box component="section" aria-label={t('Reading Shelf')} sx={{ mt: 4 }}>
    <Typography component="h2" sx={{ fontFamily: 'var(--font-heading)', fontSize: 22, mb: 1.5 }}><UiText>Reading Shelf</UiText></Typography>
    {failed ? <Box role="status"><Typography><UiText>Reading Shelf could not be loaded.</UiText></Typography><Button onClick={() => { setFailed(false); setItems(null); setAttempt(value => value + 1) }}><UiText>Try again</UiText></Button></Box>
      : items === null ? <Box role="status" aria-label={t('Loading Reading Shelf')}><Skeleton variant="rounded" height={56} /></Box>
        : items.length === 0 ? <Typography color="text.secondary"><UiText>Your Reading Shelf is empty.</UiText></Typography>
          : <Box sx={{ display: 'grid', gap: 1 }}>{items.map(book => <Box key={book.slug} component={Link} href={book.href} prefetch={false} sx={{ p: 2, borderRadius: '4px', border: '1px solid rgba(184,134,11,0.18)', bgcolor: 'var(--awm-white)', color: 'var(--awm-bark)', textDecoration: 'none' }}>
            <Typography sx={{ fontFamily: 'var(--font-heading)', fontSize: 20 }}>{locale === 'ar' ? book.titleAr || book.title : book.title}</Typography>
            <Typography sx={{ fontSize: 13, color: 'var(--awm-muted)' }}>{locale === 'ar' ? book.chapterAr || book.chapter : book.chapter} · {book.position}/{book.total}</Typography>
          </Box>)}</Box>}
  </Box>
}
