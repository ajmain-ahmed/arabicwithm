'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Box, Button, Dialog, DialogContent, DialogTitle, Menu, MenuItem, useMediaQuery } from '@mui/material'
import { MenuBook } from '@mui/icons-material'
import { UiText, useWebsiteLocale } from '@/app/components/WebsiteLocaleProvider'
import LocalisedContent from '@/app/components/LocalisedContent'
import { bookReaderHref, type BookReaderLanguage } from '@/app/lib/bookReaderSettings'

export type ReaderChapter = { id: string; slug: string; title: string; titleAr?: string; chapterNumber: number }

// Only receive the server-authorised list; never derive publication access here.
export default function ChapterListButton({ bookSlug, chapters, currentChapterSlug, language = 'ar', hasAudio = false, adminPreview = false }: {
  bookSlug: string
  chapters: ReaderChapter[]
  currentChapterSlug: string
  language?: BookReaderLanguage
  hasAudio?: boolean
  adminPreview?: boolean
}) {
  const { t: awmT } = useWebsiteLocale()
  const mobile = useMediaQuery('(max-width:899.95px)')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const open = Boolean(anchor)
  const close = () => setAnchor(null)
  const chapterHref = (chapter: ReaderChapter) => adminPreview
    ? `/admin/books/preview/${chapter.id}`
    : bookReaderHref(bookSlug, chapter.slug, language)

  return <>
    <Button
      onClick={event => setAnchor(event.currentTarget)}
      startIcon={<MenuBook sx={{ fontSize: 17 }} />}
      aria-haspopup={mobile ? 'dialog' : 'menu'}
      aria-expanded={open}
      aria-controls={open ? 'reader-chapters-list' : undefined}
      sx={{ borderRadius: { xs: '9999px 0 0 9999px !important', md: hasAudio ? '0 !important' : '9999px 0 0 9999px !important' }, color: { xs: 'var(--awm-bark)', md: '#fff' }, bgcolor: { xs: 'var(--awm-white)', md: 'transparent' }, borderColor: { xs: 'var(--awm-gold)', md: 'rgba(255,255,255,.25)' }, '&:hover': { bgcolor: { xs: 'var(--awm-white)', md: 'rgba(255,255,255,0.1)' } } }}
    >
      <UiText>Chapters</UiText>
    </Button>
    {mobile ? (
      <Dialog
        open={open}
        onClose={close}
        slotProps={{ paper: { 'aria-label': awmT('Chapters'), sx: {
          width: '100%',
          maxWidth: 480,
          m: 2,
          mb: { xs: 'var(--awm-mobile-bottom-clearance, 96px)', md: 2 },
          maxHeight: { xs: 'calc(100dvh - var(--awm-mobile-bottom-clearance, 96px) - 32px)', md: 'calc(100dvh - 64px)' },
          borderRadius: '16px',
        } } }}
      >
        <DialogTitle><UiText>Chapters</UiText></DialogTitle>
        <DialogContent>
          <Box id="reader-chapters-list" component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.5 }}>
            {chapters.map(chapter => <Box component="li" key={chapter.id}>
              <Button
                component={Link}
                prefetch={false}
                href={chapterHref(chapter)}
                onClick={close}
                aria-current={chapter.slug === currentChapterSlug ? 'page' : undefined}
                fullWidth
                variant="text"
                sx={{ justifyContent: 'flex-start', px: 1.5, py: 1.25, borderRadius: '6px', border: 0, boxShadow: 'none', color: 'var(--awm-bark)', textAlign: 'left', textTransform: 'none', overflowWrap: 'anywhere', '&:focus-visible': { outline: 'none' }, '&[aria-current="page"]': { bgcolor: 'color-mix(in srgb, var(--awm-gold) 15%, transparent)', fontWeight: 700 } }}
              >
                {chapter.chapterNumber}.&nbsp;<LocalisedContent original={chapter.title} arabic={chapter.titleAr} />
              </Button>
            </Box>)}
          </Box>
        </DialogContent>
      </Dialog>
    ) : (
      <Menu
        anchorEl={anchor}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        transformOrigin={{ vertical: 'top', horizontal: 'center' }}
        slotProps={{ paper: { sx: { width: 320, maxWidth: 'calc(100vw - 32px)', maxHeight: 420, mt: 1 } }, list: { id: 'reader-chapters-list' } }}
      >
        {chapters.map(chapter => <MenuItem
          key={chapter.id}
          component={Link}
          prefetch={false}
          href={chapterHref(chapter)}
          onClick={close}
          selected={chapter.slug === currentChapterSlug}
          aria-current={chapter.slug === currentChapterSlug ? 'page' : undefined}
          sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere', py: 1.25, borderRadius: '6px' }}
        >
          {chapter.chapterNumber}.&nbsp;<LocalisedContent original={chapter.title} arabic={chapter.titleAr} />
        </MenuItem>)}
      </Menu>
    )}
  </>
}
