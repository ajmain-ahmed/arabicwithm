'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Accordion, AccordionSummary, AccordionDetails, Box, Typography, useMediaQuery } from '@mui/material'
import { ExpandMore } from '@mui/icons-material'
import { UiText } from '@/app/components/WebsiteLocaleProvider'
import LocalisedContent from '@/app/components/LocalisedContent'

type Chapter = { id: string; slug: string; title: string; titleAr?: string; chapterNumber: number }

// Only receive the server-authorised list; never derive publication access here.
export default function ChapterListAccordion({ bookSlug, chapters, currentChapterId, adminPreview = false }: {
  bookSlug: string; chapters: Chapter[]; currentChapterId: string; adminPreview?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  return <Accordion expanded={expanded} onChange={(_, value) => setExpanded(value)} disableGutters elevation={0}
    slotProps={{ transition: { timeout: reduceMotion ? 0 : 180 } }}
    sx={{ mb: 3, bgcolor: 'var(--awm-white)', border: '1px solid color-mix(in srgb, var(--awm-muted) 20%, transparent)', borderRadius: '10px', '&:before': { display: 'none' } }}>
    <AccordionSummary expandIcon={<ExpandMore sx={{ color: 'var(--awm-muted)' }} />} id="reader-chapters-heading" aria-controls="reader-chapters-list">
      <Typography component="span" sx={{ fontFamily: 'var(--font-sans)', fontSize: 16 }}><UiText>All Chapters</UiText> ({chapters.length})</Typography>
    </AccordionSummary>
    <AccordionDetails>
      <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.5 }}>
        {chapters.map(chapter => <Box component="li" key={chapter.id}>
          <Box component={Link} href={adminPreview ? `/admin/books/preview/${chapter.id}` : `/books/${encodeURIComponent(bookSlug)}/${encodeURIComponent(chapter.slug)}`}
            aria-current={chapter.id === currentChapterId ? 'page' : undefined}
            sx={{ display: 'block', p: 1.25, borderRadius: '8px', color: 'var(--awm-bark)', textDecoration: 'none', overflowWrap: 'anywhere', '&[aria-current="page"]': { bgcolor: 'color-mix(in srgb, var(--awm-gold) 15%, transparent)', fontWeight: 700 }, '&:hover': { color: 'var(--awm-gold)' } }}>
            {chapter.chapterNumber}. <LocalisedContent original={chapter.title} arabic={chapter.titleAr} />
          </Box>
        </Box>)}
      </Box>
    </AccordionDetails>
  </Accordion>
}
