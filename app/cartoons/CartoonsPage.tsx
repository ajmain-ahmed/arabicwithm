'use client'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import {UiText} from '@/app/components/WebsiteLocaleProvider'


import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  Box,
  Breadcrumbs,
  Button,
  IconButton,
  InputAdornment,
  Pagination,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import {
  Clear,
  Delete,
  Edit,
  Movie,
  NavigateNext,
  PlayArrow,
  School,
  Search,
  VideoLibrary,
} from '@mui/icons-material'
import type { EpisodeMeta, ShowMeta } from '@/app/lib/cartoons'
import { WATCH_LEVELS } from '@/app/lib/cartoons'
import { CatalogueLayout, ContentCard, FilterSidebar } from '@/app/components/content-grid'
import { deleteShow } from '@/app/actions/admin'
import { useIsAdmin } from '@/app/lib/useIsAdmin'
import { errorMessage } from '@/app/lib/errors'
import VideoImportButton from '@/app/components/video-import/VideoImportButton'

const BARK = 'var(--awm-bark)'
const GOLD = 'var(--awm-gold)'
const MUTED = 'var(--awm-muted)'
const ShowEditDialog = dynamic(() => import('./components/ShowEditDialog'), { ssr: false })

export interface WatchEpisode extends EpisodeMeta {
  showId: string
  showSlug: string
  showTitle: string
  showTitleAr?: string
  showCategory?: string
}

type WatchView = 'episodes' | 'shows'
type WatchControl = WatchView

export interface WatchFilters {
  category: string
  level: string
}

export default function CartoonsPage({
  shows,
  episodes,
  showAdditionalTags,
  episodeCounts,
  availableCategories,
  disabledCategories,
  disabledLevels,
  filters,
  page,
  episodePageCount,
  showPageCount,
  totalEpisodes,
  totalShows,
  query = '',
}: {
  shows: ShowMeta[]
  episodes: WatchEpisode[]
  showAdditionalTags: Record<string, string[]>
  episodeCounts: Record<string, number>
  availableCategories: string[]
  disabledCategories: string[]
  disabledLevels: string[]
  filters: WatchFilters
  page: number
  episodePageCount: number
  showPageCount: number
  totalEpisodes: number
  totalShows: number
  query?: string
}) {
 const {t:awmT}=useWebsiteLocale()

  const isAdmin = useIsAdmin()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  /* The view is owned by the URL (?view=shows) so external links and
     back/forward navigation always agree with what is on screen; the toggle
     creates a history entry so Back also restores the previous view. */
  const view: WatchView = searchParams.get('view') === 'shows' ? 'shows' : 'episodes'
  const setView = (next: WatchView) => {
    const params = new URLSearchParams(searchParams.toString())
    if (next === 'shows') params.set('view', 'shows')
    else params.delete('view')
    params.delete('page')
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingShow, setEditingShow] = useState<ShowMeta | undefined>()
  const [deletingId, setDeletingId] = useState<string | null>(null)

  /* Search: local state edits freely; the URL (and server filter) follows
     debounced, and external navigations (back/forward, cleared filters)
     flow back into the field. */
  const urlQuery = searchParams.get('q') ?? ''
  const [searchInput, setSearchInput] = useState(urlQuery)
  const [lastUrlQuery, setLastUrlQuery] = useState(urlQuery)
  if (urlQuery !== lastUrlQuery) {
    setLastUrlQuery(urlQuery)
    setSearchInput(urlQuery)
  }
  /* The debounced search fires into a timeout; read the freshest params there
     (via a ref updated every render) so a filter click in the same window is
     never clobbered by the pending replace. */
  const searchParamsRef = useRef(searchParams.toString())
  useEffect(() => { searchParamsRef.current = searchParams.toString() }, [searchParams])
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (searchTimer.current) clearTimeout(searchTimer.current)
  }, [])
  const applySearch = (value: string) => {
    if (searchTimer.current) clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => {
      const params = new URLSearchParams(searchParamsRef.current)
      const trimmed = value.trim()
      if (trimmed) params.set('q', trimmed)
      else params.delete('q')
      params.delete('page')
      const query = params.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    }, 250)
  }

  const activeCategory = filters.category || 'All Categories'
  const activeLevel = filters.level

  /* Filter changes reset pagination and sync to the URL, so the server can
     slice the matching page. */
  const updateFilters = (mutate: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(searchParams.toString())
    mutate(params)
    params.delete('page')
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }
  const setActiveCategory = (category: string) => updateFilters((params) => {
    if (!category || category === 'All Categories') params.delete('category')
    else params.set('category', category)
  })
  const setActiveLevel = (level: string) => updateFilters((params) => {
    if (!level) params.delete('level')
    else params.set('level', level)
  })
  const goToPage = (nextPage: number) => {
    const params = new URLSearchParams(searchParams.toString())
    if (nextPage <= 1) params.delete('page')
    else params.set('page', String(nextPage))
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }
  const resetFilters = () => router.push(pathname)

  const visibleItems = view === 'episodes' ? episodes : shows
  const pageCount = view === 'episodes' ? episodePageCount : showPageCount
  const totalItems = view === 'episodes' ? totalEpisodes : totalShows
  const activeFilterCount = (filters.category ? 1 : 0) + (filters.level ? 1 : 0)

  const handleDeleteShow = async (id: string) => {
    if (!isAdmin || !confirm('Are you sure you want to delete this show? This cannot be undone.')) return
    setDeletingId(id)
    try {
      await deleteShow(id)
      router.refresh()
    } catch (error: unknown) {
      alert(errorMessage(error) ?? 'Failed to delete show')
    } finally {
      setDeletingId(null)
    }
  }

  const filtersPanel = (
    <FilterSidebar
      categories={availableCategories}
      levels={WATCH_LEVELS}
      activeCategory={activeCategory}
      setActiveCategory={setActiveCategory}
      activeLevel={activeLevel}
      setActiveLevel={setActiveLevel}
      disabledCategories={disabledCategories}
      disabledLevels={disabledLevels}
    />
  )

  return (
    <CatalogueLayout
      breadcrumbs={(
        <Breadcrumbs separator={<NavigateNext sx={{ fontSize: 16, color: 'var(--awm-muted-light)' }} />} sx={{ display: { xs: 'none', md: 'flex' }, mb: 2 }}>
          <Typography onClick={() => router.push('/')} sx={{ color: MUTED, cursor: 'pointer', fontFamily: 'var(--font-sans), sans-serif', '&:hover': { color: GOLD } }}><UiText>{"Home"}</UiText></Typography>
          <Typography sx={{ color: BARK, fontWeight: 600, fontFamily: 'var(--font-sans), sans-serif' }}><UiText>{"Watch"}</UiText></Typography>
        </Breadcrumbs>
      )}
      headerStart={(
        <>
          <Typography component="h1" sx={{ position: 'absolute', width: '1px', height: '1px', p: 0, m: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 }}><UiText>{"Arabic cartoons"}</UiText></Typography>
          <ToggleButtonGroup
            exclusive
            value={view}
            onChange={(_, nextControl: WatchControl | null) => {
              if (nextControl) setView(nextControl)
            }}
            aria-label={awmT("Watch catalogue view")}
            size="small"
            sx={{
              width: { xs: '100%', sm: 'auto' },
              alignSelf: { xs: 'stretch', sm: 'flex-start' },
              ml: { sm: -2 },
              borderRadius: '9999px',
              overflow: 'hidden',
              bgcolor: 'var(--awm-white)',
              border: '1px solid color-mix(in srgb, var(--awm-bark) 14%, transparent)',
              '& .MuiToggleButton-root': {
                flex: { xs: '1 1 0', sm: '0 0 auto' },
                minWidth: 0,
                minHeight: 44,
                px: { xs: 0.75, sm: 2.25 },
                borderRadius: 0,
                color: 'var(--awm-bark)',
                borderColor: 'color-mix(in srgb, var(--awm-bark) 14%, transparent)',
                fontFamily: 'var(--font-sans), sans-serif',
                fontSize: { xs: 12, sm: 14 },
                fontWeight: 700,
                textTransform: 'none',
                '&.Mui-selected': { bgcolor: '#0e2e1f', color: '#fff', '&:hover': { bgcolor: '#173f2d' } },
              },
            }}
          >
            <ToggleButton value="episodes" aria-label={awmT("Show all episodes")}>
              <VideoLibrary sx={{ display: { xs: 'none', sm: 'inline-flex' }, mr: 0.75, fontSize: 19 }} />
              <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}><UiText>{"Episodes"}</UiText></Box>
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}><UiText>{"All Episodes"}</UiText></Box>
            </ToggleButton>
            <ToggleButton value="shows" aria-label={awmT("Show all shows")}>
              <Movie sx={{ display: { xs: 'none', sm: 'inline-flex' }, mr: 0.75, fontSize: 19 }} />
              <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}><UiText>{"Shows"}</UiText></Box>
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}><UiText>{"All Shows"}</UiText></Box>
            </ToggleButton>
          </ToggleButtonGroup>
        </>
      )}
      headerSearch={(
        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'stretch', sm: 'center' }, gap: 1, width: { xs: '100%', sm: 'auto' } }}>
        <VideoImportButton />
        <TextField
          value={searchInput}
          onChange={(event) => { setSearchInput(event.target.value); applySearch(event.target.value) }}
          placeholder={awmT("Search episodes or shows")}
          size="small"
          sx={{
            width: { xs: '100%', sm: 230, md: 260 },
            '& .MuiOutlinedInput-root': {
              minHeight: 42,
              borderRadius: '8px',
              bgcolor: 'var(--awm-white)',
              fontFamily: 'var(--font-sans), sans-serif',
              fontSize: 14,
              '& fieldset': { borderColor: 'color-mix(in srgb, var(--awm-bark) 14%, transparent)' },
              '&:hover fieldset': { borderColor: 'color-mix(in srgb, var(--awm-gold) 40%, transparent)' },
              '&.Mui-focused fieldset': { borderColor: 'var(--awm-gold)', borderWidth: '1px' },
            },
          }}
          slotProps={{
            htmlInput: { 'aria-label': awmT('Search episodes or shows') },
            input: {
              startAdornment: (
                <InputAdornment position="start"><Search sx={{ fontSize: 18, color: MUTED }} /></InputAdornment>
              ),
              endAdornment: searchInput ? (
                <InputAdornment position="end">
                  <IconButton
                    aria-label={awmT("Clear search")}
                    onClick={() => { setSearchInput(''); applySearch('') }}
                    sx={{ width: 28, height: 28, color: MUTED }}
                  >
                    <Clear sx={{ fontSize: 16 }} />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
        />
        </Box>
      )}
      activeFilterCount={activeFilterCount}
      onClearFilters={resetFilters}
      filtersPanel={filtersPanel}
      countLabel={`${totalItems} ${view === 'episodes' ? 'episodes' : 'shows'}`}
    >
      {dialogOpen && <ShowEditDialog open show={editingShow} onClose={() => setDialogOpen(false)} onSaved={() => { setDialogOpen(false); router.refresh() }} />}

      {visibleItems.length === 0 ? (
        <Box sx={{ py: 10, textAlign: 'center' }}>
          <Typography sx={{ color: BARK, fontFamily: 'var(--font-heading)', fontSize: 22 }}>{query ? `No ${view} match "${query}"` : `No ${view} match your filters`}</Typography>
          <Button onClick={resetFilters} sx={{ mt: 1.5, color: GOLD, textTransform: 'none' }}><UiText>{"Reset filters"}</UiText></Button>
        </Box>
      ) : view === 'episodes' ? (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(3,minmax(0,1fr))', sm: 'repeat(2,minmax(0,1fr))', lg: 'repeat(3,minmax(0,1fr))', xl: 'repeat(4,minmax(0,1fr))' }, gap: { xs: 0.75, sm: 1 } }}>
                {episodes.map((episode, index) => (
                  <ContentCard
                    key={episode.id}
                    slug={episode.slug}
                    hrefPrefix={`/cartoons/${episode.showSlug}`}
                    cover={episode.cover ?? ''}
                    title={episode.title}
                    titleAr={episode.titleAr}
                    description={episode.description}
                    descriptionAr={episode.descriptionAr}
                    level={episode.level}
                    tags={episode.tags}
                    showTags={false}
                    aspectRatio="4 / 5"
                    imageFit="cover"
                    imageCrop={episode.coverCrop}
                    eager={index < 4}
                    denseMobileTile
                    mobileAspectRatio="4 / 5"
                    mobileImagePosition="center"
                    mobileTitleSize={10}
                    overlayIcon={<PlayArrow sx={{ fontSize: 20, color: '#1a0f08', ml: 0.3 }} />}
                    metaItems={[{ icon: <Movie sx={{ fontSize: 15, color: 'var(--awm-muted-light)' }} />, label: episode.showTitle,labelAr:episode.showTitleAr }]}
                  />
                ))}
              </Box>
      ) : (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(3,minmax(0,1fr))', sm: 'repeat(2,minmax(0,1fr))', lg: 'repeat(3,minmax(0,1fr))', xl: 'repeat(4,minmax(0,1fr))' }, gap: { xs: 0.75, sm: 1 } }}>
                {shows.map((show, index) => (
                  <Box key={show.id} sx={{ position: 'relative', minWidth: 0 }}>
                    {isAdmin && (
                      <Box sx={{ position: 'absolute', zIndex: 2, top: 8, left: 8, display: { xs: 'none', sm: 'flex' }, gap: 0.5 }}>
                        <IconButton size="small" disabled={deletingId === show.id} onClick={(event) => { event.preventDefault(); setEditingShow(show); setDialogOpen(true) }} sx={{ bgcolor: 'rgba(255,255,255,.92)', color: GOLD }}><Edit fontSize="small" /></IconButton>
                        <IconButton size="small" disabled={deletingId === show.id} onClick={(event) => { event.preventDefault(); void handleDeleteShow(show.id) }} sx={{ bgcolor: 'rgba(255,255,255,.92)', color: '#c0392b' }}><Delete fontSize="small" /></IconButton>
                      </Box>
                    )}
                    <ContentCard
                      slug={show.slug}
                      hrefPrefix="/cartoons"
                      cover={show.cover}
                      title={show.title}
                      titleAr={show.titleAr}
                      description={show.description}
                      descriptionAr={show.descriptionAr}
                      category={show.category}
                      tags={showAdditionalTags[show.slug]}
                      maxVisibleTags={2}
                      level={show.level}
                      aspectRatio="4 / 5"
                      imageFit="cover"
                      imageCrop={show.coverCrop}
                        eager={index < 4}
                        denseMobileTile
                      mobileAspectRatio="4 / 5"
                      mobileImagePosition="center"
                      overlayIcon={<PlayArrow sx={{ fontSize: 20, color: '#1a0f08', ml: 0.3 }} />}
                      metaItems={[{ icon: <School sx={{ fontSize: 14, color: 'var(--awm-muted-light)' }} />, label: `${episodeCounts[show.slug] ?? 0} episodes` }]}
                    />
                  </Box>
                ))}
              </Box>
      )}

            {pageCount > 1 && (
              <Box sx={{ display: 'flex', justifyContent: 'center', mt: { xs: 3, md: 5 } }}>
                <Pagination
                  count={pageCount}
                  page={page}
                  onChange={(_, nextPage) => goToPage(nextPage)}
                  shape="rounded"
                  siblingCount={1}
                  boundaryCount={1}
                  sx={{
                    '& .MuiPaginationItem-root': {
                      fontFamily: 'var(--font-sans), sans-serif',
                      fontWeight: 600,
                      color: MUTED,
                      border: '1px solid rgba(44,26,14,0.12)',
                      borderRadius: '8px',
                      '&:hover': { bgcolor: 'rgba(184,134,11,0.08)' },
                    },
                    '& .MuiPaginationItem-root.Mui-selected': {
                      bgcolor: '#0e2e1f',
                      color: '#fff',
                      borderColor: '#0e2e1f',
                      '&:hover': { bgcolor: '#173f2d' },
                    },
                  }}
                />
              </Box>
            )}
    </CatalogueLayout>
  )
}
