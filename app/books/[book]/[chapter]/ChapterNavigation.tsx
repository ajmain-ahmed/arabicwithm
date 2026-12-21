'use client'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'

import {Box,Button} from '@mui/material'
import {FormatListBulleted} from '@mui/icons-material'
export default function ChapterNavigation({bookSlug}:{bookSlug:string}){
 const {t:awmT}=useWebsiteLocale()
return (
        <Box component="nav" aria-label={awmT("Chapter navigation")} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,280px)', justifyContent: 'center', alignItems: 'stretch', gap: { xs: 1, sm: 1.5 }, mt: 3, '& .MuiButton-root': { minHeight: 48, px: {xs: 1, sm: 2}, fontSize: {xs: 13, sm: 15} } }}>
          <Button href={`/books/${encodeURIComponent(bookSlug)}`} startIcon={<FormatListBulleted />} variant="outlined" sx={{ color: 'var(--awm-muted)', borderColor: 'rgba(122,110,101,0.3)', textTransform: 'none', fontFamily: 'var(--font-sans), sans-serif' }}>
              <UiText>{"All Chapters"}</UiText></Button>
        </Box>
)}
