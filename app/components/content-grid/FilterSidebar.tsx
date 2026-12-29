'use client'
import { getCefrPalette } from '@/app/lib/cefr'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import React from 'react'
import { Box, Typography, Button, Divider, OutlinedInput, InputAdornment } from '@mui/material'
import { Search } from '@mui/icons-material'

/* ── Palette ── */
const BARK = 'var(--awm-bark)'
const GOLD = 'var(--awm-gold)'
const WARM_WHITE = 'var(--awm-cream-light)'
const MUTED = 'var(--awm-muted)'

/* ═══════════════════════════════════════════════
   Filter Sidebar (shared desktop + drawer)
   ═══════════════════════════════════════════════ */
export interface FilterSidebarProps {
  categories: string[]
  levels: string[]
  genres?: string[]
  languages?: string[]
  activeCategory: string
  setActiveCategory: (c: string) => void
  activeLevel: string
  setActiveLevel: (l: string) => void
  activeGenre?: string
  setActiveGenre?: (g: string) => void
  activeLanguage?: string
  setActiveLanguage?: (lang: string) => void
  /* Optional client-side text filter. Only rendered when onSearchChange is
     provided, so pages without search are unaffected. */
  searchQuery?: string
  onSearchChange?: (q: string) => void
  searchPlaceholder?: string
  disabledCategories?: string[]
  disabledLevels?: string[]
  onMobileClose?: () => void
  hideTitle?: boolean
}

function FilterButtonGroup({
  options,
  active,
  onChange,
  onMobileClose,
  disabledOptions,
}: {
  options: string[]
  active: string
  onChange: (v: string) => void
  onMobileClose?: () => void
  disabledOptions?: string[]
}) {
  const {t}=useWebsiteLocale()
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      {options.map((opt) => {
        /* Options that would yield zero results are greyed out, unless the
           option is currently active (it stays tappable so it can be toggled
           off, e.g. when arriving via a stale URL). */
        const disabled = Boolean(disabledOptions?.includes(opt)) && active !== opt
        return (
          <Button
            key={opt}
            disabled={disabled}
            onClick={() => {
              onChange(active === opt ? '' : opt)
              onMobileClose?.()
            }}
            sx={{
              justifyContent: 'flex-start',
              height: 40,
              px: 1.5,
              borderRadius: '6px',
              fontFamily: 'var(--font-sans), system-ui, sans-serif',
              fontSize: 13,
              fontWeight: 500,
              textTransform: 'none',
              color: active === opt ? BARK : MUTED,
              backgroundColor: active === opt ? 'rgba(184,134,11,0.06)' : WARM_WHITE,
              border: `1px solid ${active === opt ? GOLD : 'rgba(44,26,14,0.1)'}`,
              borderInlineStart: active === opt ? `3px solid ${GOLD}` : `1px solid rgba(44,26,14,0.1)`,
              '&:hover': { backgroundColor: 'rgba(184,134,11,0.04)' },
              '&:disabled': {
                color: 'color-mix(in srgb, var(--awm-muted) 55%, transparent)',
                backgroundColor: 'transparent',
                border: '1px solid rgba(44,26,14,0.06)',
                cursor: 'not-allowed',
              },
              transition: 'all 0.15s',
            }}
          >
            {t(opt)}
          </Button>
        )
      })}
    </Box>
  )
}

function FilterSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Box sx={{ mb: 3 }}>
      <Typography
        sx={{
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: GOLD,
          mb: 1.5,
        }}
      >
        {label}
      </Typography>
      {children}
    </Box>
  )
}

export default function FilterSidebar({
  categories,
  levels,
  genres,
  languages,
  activeCategory,
  setActiveCategory,
  activeLevel,
  setActiveLevel,
  activeGenre,
  setActiveGenre,
  activeLanguage,
  setActiveLanguage,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  disabledCategories,
  disabledLevels,
  onMobileClose,
  hideTitle,
}: FilterSidebarProps) {
 const {t:awmT}=useWebsiteLocale()

  const hasFilters = Boolean((activeCategory && activeCategory !== categories[0]) || activeLevel || activeGenre || activeLanguage || searchQuery)
  const clearAll = () => {
    /* Route through the setters: on /cartoons they navigate (clearing the
       URL params server-side); on client-filtered pages they update state.
       Raw history.replaceState rewrites the URL without re-rendering. */
    setActiveCategory(categories[0] ?? '')
    setActiveLevel(''); setActiveGenre?.(''); setActiveLanguage?.('')
    onSearchChange?.('')
    onMobileClose?.()
  }
  return (
    <Box>
      {hasFilters && <Button variant="outlined" fullWidth onClick={clearAll} sx={{ mb: 2 }}><UiText>{"Clear all"}</UiText></Button>}
      {!hideTitle && (
        <>
          <Typography
            sx={{
              fontFamily: 'var(--font-heading)',
              fontSize: 20,
              color: BARK,
              mb: 1.5,
            }}
          >
            <UiText>{"Filters"}</UiText></Typography>
          <Divider sx={{ borderColor: 'rgba(184,134,11,0.2)', mb: 2.5 }} />
        </>
      )}

      {/* ── Search ── */}
      {onSearchChange && (
        <FilterSection label={awmT("Search")}>
          <OutlinedInput
            fullWidth
            type="search"
            value={searchQuery ?? ''}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={awmT(searchPlaceholder ?? "Search")}
            aria-label={awmT(searchPlaceholder ?? "Search")}
            startAdornment={
              <InputAdornment position="start">
                <Search sx={{ fontSize: 18, color: MUTED }} />
              </InputAdornment>
            }
            sx={{
              height: 40,
              fontSize: 13,
              fontFamily: 'var(--font-sans), system-ui, sans-serif',
              borderRadius: '6px',
              backgroundColor: WARM_WHITE,
              '& fieldset': { borderColor: 'rgba(44,26,14,0.1)' },
              '&:hover fieldset': { borderColor: 'rgba(44,26,14,0.2)' },
              '&.Mui-focused fieldset': { borderColor: GOLD },
            }}
          />
        </FilterSection>
      )}

      {/* ── Category ── */}
      {categories.length > 1 && (
        <FilterSection label={awmT("Category")}>
          <FilterButtonGroup
            options={categories}
            active={activeCategory}
            onChange={(v) => setActiveCategory(v || categories[0] || '')}
            onMobileClose={onMobileClose}
            disabledOptions={disabledCategories}
          />
        </FilterSection>
      )}

      {/* ── Genre ── */}
      {genres && genres.length > 0 && (
        <FilterSection label={awmT("Genre")}>
          <FilterButtonGroup
            options={genres}
            active={activeGenre ?? ''}
            onChange={(v) => setActiveGenre?.(v)}
            onMobileClose={onMobileClose}
          />
        </FilterSection>
      )}

      {/* ── Level ── */}
      <FilterSection label={awmT("Level")}>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.75 }}>
          {levels.map((lvl) => {
            const palette=getCefrPalette(lvl)
            const disabled = Boolean(disabledLevels?.includes(lvl)) && activeLevel !== lvl
            return (
              <Button
                key={lvl}
                disabled={disabled}
                onClick={() => {
                  setActiveLevel(activeLevel === lvl ? '' : lvl)
                  onMobileClose?.()
                }}
                sx={{
                  height: 36,
                  borderRadius: '6px',
                  fontFamily: 'var(--font-sans), system-ui, sans-serif',
                  fontSize: 12,
                  fontWeight: 600,
                  textTransform: 'none',
                  color: palette.foreground,
                  backgroundColor: palette.background,
                  border: `1px solid ${palette.border}`,
                  outline: activeLevel === lvl ? '2px solid currentColor' : undefined,
                  outlineOffset: -3,
                  '&:hover': {
                    backgroundColor: palette.background,
                  },
                  '&:disabled': {
                    color: 'color-mix(in srgb, var(--awm-muted) 55%, transparent)',
                    backgroundColor: 'transparent',
                    border: '1px solid rgba(44,26,14,0.06)',
                    cursor: 'not-allowed',
                  },
                  transition: 'all 0.15s',
                }}
              >
                {lvl}
              </Button>
            )
          })}
        </Box>
      </FilterSection>

      {/* ── Language ── */}
      {languages && languages.length > 0 && (
        <FilterSection label={awmT("Language")}>
          <FilterButtonGroup
            options={languages}
            active={activeLanguage ?? ''}
            onChange={(v) => setActiveLanguage?.(v)}
            onMobileClose={onMobileClose}
          />
        </FilterSection>
      )}

      {/* ── Reset ── */}
      <Button
        fullWidth
        onClick={clearAll}
        sx={{
          height: 40,
          borderRadius: '6px',
          fontFamily: 'var(--font-sans), system-ui, sans-serif',
          fontSize: 13,
          fontWeight: 500,
          textTransform: 'none',
          color: BARK,
          border: '1px solid rgba(44,26,14,0.15)',
          backgroundColor: 'transparent',
          '&:hover': { backgroundColor: 'rgba(44,26,14,0.04)' },
        }}
      >
        <UiText>{"Reset Filters"}</UiText></Button>
    </Box>
  )
}
