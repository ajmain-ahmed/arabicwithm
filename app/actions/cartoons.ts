"use server"

import { unstable_cache } from "next/cache"
import {attachSourceWordAlignment} from '@/app/lib/wordAlignment.server'
import {enrichEligibleMetadata} from '@/app/lib/localisation/metadata.server'
import { assertPublicRead } from '@/app/lib/publicRead'
import { createHash } from "node:crypto"
import { serviceClient, hasServiceClientConfig } from "@/app/lib/supabase"
import {
  type ShowMeta,
  type EpisodeMeta,
  type EpisodeFull,
  type CartoonWordEntry,
  type VocabListItem,
  type GrammarPoint,
  type ExploreEpisode,
  type ExploreEpisodeMeta,
  isNewTranscript,
  normalizeNewTranscript,
  normalizeYouTubeId,
  normalizeInstagramId,
  normalizeTikTokId,
  normalizeFacebookId,
  getEpisodeVideoSources,
  canonicalizeCartoonCategory,
} from "@/app/lib/cartoons"
import { normalizeThumbnailCrop } from "@/app/lib/thumbnailCrop"
import { catalogueCoverUrl } from '@/app/lib/catalogueCoverUrl'
import { type ShowRow } from "@/app/actions/admin"
import { guardAdmin } from "@/app/actions/auth"
import { stripDiacritics } from "@/app/lib/arabic"

/* Production catalogue data is refreshed only via updateTag/revalidatePath
   from the admin CMS. In dev, re-fetch every few minutes so content added
   through the live admin (or direct DB edits) surfaces without clearing .next,
   while routine reads stay warm during long editing sessions. */
const publicRevalidate = process.env.NODE_ENV === "development" ? 300 : false

function uniqueTags(values: Array<string | null | undefined>): string[] {
  const tags = new Map<string, string>()
  for (const value of values) {
    const tag = canonicalizeCartoonCategory(value)
    if (!tag) continue
    tags.set(tag.toLowerCase(), tag)
  }
  return Array.from(tags.values())
}

/* ── Shows ─────────────────────────────────────────────────────────── */

export const fetchShowsForPublic = unstable_cache(
  async (): Promise<ShowMeta[]> => {
    if (!hasServiceClientConfig()) {
      console.warn("[fetchShowsForPublic] Supabase service client not configured")
      return []
    }

    // The catalogue and public episode counts do not depend on one another.
    const [{ data: shows, error }, { data: episodes, error: epError }] = await Promise.all([serviceClient
      .from("shows")
      .select("*")
      .order("title", { ascending: true }), serviceClient
      .from("episodes")
      .select("show_id, tags")
      .not("transcript", "is", null)
      .not("transcript", "eq", "[]")])

    if (error) {
      console.error("[fetchShowsForPublic] error:", error.message)
      throw new Error(error.message)
    }

    if (epError) {
      console.error("[fetchShowsForPublic] episodes error:", epError.message)
      throw new Error(epError.message)
    }

    const counts = new Map<string, number>()
    const tagsByShow = new Map<string, string[]>()
    for (const ep of episodes ?? []) {
      const id = String(ep.show_id)
      counts.set(id, (counts.get(id) ?? 0) + 1)
      const episodeTags = Array.isArray(ep.tags) ? ep.tags.map((tag) => String(tag)) : []
      tagsByShow.set(id, [...(tagsByShow.get(id) ?? []), ...episodeTags])
    }

    return enrichEligibleMetadata('show',(shows ?? []).map((row) => ({
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      titleAr: row.title_ar ? String(row.title_ar) : undefined,
      description: row.description ? String(row.description) : undefined,
      cover: catalogueCoverUrl({ kind: 'shows', id: String(row.id), slug: String(row.slug), cover: row.cover }),
      coverCrop: normalizeThumbnailCrop(row.cover_crop),
      level: String(row.level ?? ""),
      category: row.category ? String(row.category) : undefined,
      tags: uniqueTags([
        row.category ? String(row.category) : undefined,
        ...(tagsByShow.get(String(row.id)) ?? []),
      ]),
      episodeCount: counts.get(String(row.id)) ?? 0,
      updatedAt: row.updated_at ? String(row.updated_at) : undefined,
    })))
  },
  ["cartoons", "shows", "public", "catalogue-storage-covers-v4-direct"],
  { revalidate: publicRevalidate, tags: ["cartoons-public"] }
)

export async function fetchShowsForEpisodeEdit(): Promise<ShowRow[]> {
  await guardAdmin()

  const { data, error } = await serviceClient
    .from("shows")
    .select("*")
    .order("title", { ascending: true })

  if (error) {
    console.error("[fetchShowsForEpisodeEdit] error:", error.message)
    throw new Error(error.message)
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    title_ar: row.title_ar ? String(row.title_ar) : null,
    description: row.description ? String(row.description) : null,
    cover: `/api/covers/shows/${row.id}`,
    cover_crop: normalizeThumbnailCrop(row.cover_crop),
    level: String(row.level ?? ""),
    category: row.category ? String(row.category) : null,
  }))
}

export const fetchShowBySlugPublic = unstable_cache(
  async (slug: string): Promise<ShowMeta | null> => {
    if (!hasServiceClientConfig()) {
      console.warn("[fetchShowBySlugPublic] Supabase service client not configured")
      return null
    }

    const { data, error } = await serviceClient
      .from("shows")
      .select("*")
      .eq("slug", slug)
      .limit(1)
      .maybeSingle()

    assertPublicRead(error, 'show detail')
    if (!data) return null

    const { data: episodes, error: episodesError } = await serviceClient
      .from("episodes")
      .select("id, tags")
      .eq("show_id", data.id)
      .not("transcript", "is", null)
      .not("transcript", "eq", "[]")

    assertPublicRead(episodesError, 'show episodes')

    const result:ShowMeta={
      id: String(data.id),
      slug: String(data.slug),
      title: String(data.title),
      titleAr: data.title_ar ? String(data.title_ar) : undefined,
      description: data.description ? String(data.description) : undefined,
      cover: catalogueCoverUrl({ kind: 'shows', id: String(data.id), slug: String(data.slug), cover: data.cover }),
      coverCrop: normalizeThumbnailCrop(data.cover_crop),
      level: String(data.level ?? ""),
      category: data.category ? String(data.category) : undefined,
      tags: uniqueTags([
        data.category ? String(data.category) : undefined,
        ...(episodes ?? []).flatMap((episode) =>
          Array.isArray(episode.tags) ? episode.tags.map((tag) => String(tag)) : []
        ),
      ]),
      episodeCount: episodes?.length ?? 0,
    }
    return (await enrichEligibleMetadata('show',[result]))[0]
  },
  ["cartoons", "show", "catalogue-storage-covers-v4-direct"],
  { revalidate: publicRevalidate, tags: ["cartoons-public"] }
)

/* ── Episodes ──────────────────────────────────────────────────────── */

export const fetchEpisodesForShowPublic = unstable_cache(
  async (showSlug: string): Promise<EpisodeMeta[]> => {
    if (!hasServiceClientConfig()) {
      console.warn("[fetchEpisodesForShowPublic] Supabase service client not configured")
      return []
    }

    const { data: show, error: showError } = await serviceClient
      .from("shows")
      .select("id, slug")
      .eq("slug", showSlug)
      .limit(1)
      .maybeSingle()

    assertPublicRead(showError, 'episode catalogue show')
    if (!show) return []

    const { data, error } = await serviceClient
      .from("episodes")
      .select("id, slug, title, level, tags, description, youtube_id, instagram_id, tiktok_id, facebook_id, cover, cover_crop, created_at")
      .eq("show_id", show.id)
      .not("transcript", "is", null)
      .not("transcript", "eq", "[]")
      .order("created_at", { ascending: false })

    if (error) {
      console.error("[fetchEpisodesForShowPublic] error:", error.message)
      throw new Error(error.message)
    }

    return enrichEligibleMetadata('episode',((data??[]) as unknown as Record<string,unknown>[]).map(row=>mapEpisodeRow(row)))
  },
  ["cartoons", "episodes", "catalogue-storage-covers-v4-direct"],
  { revalidate: publicRevalidate, tags: ["cartoons-public"] }
)

/* ── Every episode in a single query (watch catalogue home). Page code
     groups by show, avoiding one round trip per show. ── */
export const fetchAllEpisodesForPublic = unstable_cache(
  async (): Promise<(EpisodeMeta & { showId: string })[]> => {
    if (!hasServiceClientConfig()) {
      console.warn("[fetchAllEpisodesForPublic] Supabase service client not configured")
      return []
    }

    const { data, error } = await serviceClient
      .from("episodes")
      .select("id, show_id, slug, title, level, tags, description, youtube_id, instagram_id, tiktok_id, facebook_id, cover, cover_crop, created_at, updated_at")
      .not("transcript", "is", null)
      .not("transcript", "eq", "[]")
      .order("created_at", { ascending: false })

    if (error) {
      console.error("[fetchAllEpisodesForPublic] error:", error.message)
      throw new Error(error.message)
    }

    return enrichEligibleMetadata('episode',((data??[]) as unknown as Record<string,unknown>[]).map(row=>({...mapEpisodeRow(row),showId:String(row.show_id)})))
  },
  ["cartoons", "all-episodes", "public", "catalogue-storage-covers-v4-direct"],
  { revalidate: publicRevalidate, tags: ["cartoons-public"] }
)

export const fetchEpisodeForPublic = unstable_cache(
  async (
    showSlug: string,
    episodeSlug: string
  ): Promise<EpisodeFull | null> => {
    if (!hasServiceClientConfig()) {
      console.warn("[fetchEpisodeForPublic] Supabase service client not configured")
      return null
    }

    const { data: show, error: showError } = await serviceClient
      .from("shows")
      .select("id, slug, title")
      .eq("slug", showSlug)
      .limit(1)
      .maybeSingle()

    assertPublicRead(showError, 'episode parent')
    if (!show) return null

    const { data, error } = await serviceClient
      .from("episodes")
      .select("id, slug, title, level, tags, description, youtube_id, instagram_id, tiktok_id, facebook_id, cover, cover_crop, transcript, created_at")
      .eq("show_id", show.id)
      .eq("slug", episodeSlug)
      .limit(1)
      .maybeSingle()

    assertPublicRead(error, 'episode detail')
    if (!data) return null
    if (data.transcript == null || (Array.isArray(data.transcript) && data.transcript.length === 0)) return null

    const meta = mapEpisodeRow(data)
    const transcript = data.transcript ?? {}

    const isNew = isNewTranscript(transcript)

    let rawScriptBlocks: Record<string, unknown>[] = []
    let vocabList: Record<string, unknown>[] = []
    let grammarPoints: Record<string, unknown>[] = []

    if (isNew) {
      const normalized = normalizeNewTranscript(transcript)
      rawScriptBlocks = normalized.scriptBlocks as unknown as Record<string, unknown>[]
      vocabList = normalized.vocabList as unknown as Record<string, unknown>[]
      grammarPoints = []
    } else {
      const legacyTranscript = transcript as Record<string, unknown>
      rawScriptBlocks = Array.isArray(legacyTranscript.scriptBlocks)
        ? legacyTranscript.scriptBlocks
        : []
      vocabList = Array.isArray(legacyTranscript.vocabList)
        ? legacyTranscript.vocabList
        : []
      grammarPoints = Array.isArray(legacyTranscript.grammarPoints)
        ? legacyTranscript.grammarPoints
        : []
    }

    /* ── Entries are per-occurrence: unstable_cache serializes its values,
       which dissolves shared references, so pooling identical words would
       not shrink the payload. Lookup maps (wordMap/diacritizedMap) are pure
       derivations of these words and are rebuilt client-side. ── */
    const enrichWord = (w: Record<string, unknown>): CartoonWordEntry => {
      const arabic = String(w.arabic ?? '')
      const plain = String(w.plain ?? stripDiacritics(arabic))
      const lemma = typeof w.lemma === 'string' ? w.lemma.trim() : ''
      const headword = typeof w.headword === 'string' ? w.headword.trim() : ''
      const entryType: CartoonWordEntry['entry_type'] = w.entry_type === 'phrase' ? 'phrase' : 'word'
      const entry: CartoonWordEntry = {
        arabic,
        plain,
        transliteration: String(w.transliteration ?? ''),
        english: String(w.english ?? ''),
        pos: typeof w.pos === 'string' ? w.pos : undefined,
        root: typeof w.root === 'string' ? w.root : undefined,
        lemma: lemma || arabic,
        headword: headword || undefined,
        entry_type: entryType,
      }
      const cefrRaw = typeof w.cefr === 'string' ? w.cefr.trim() : typeof w.CEFR === 'string' ? w.CEFR.trim() : ''
      if (cefrRaw) entry.cefr = cefrRaw.toLowerCase()
      return entry
    }

    const enrichGrammarPoint = (row: Record<string, unknown>): GrammarPoint => ({
      number: Number(row.number ?? 0),
      pattern: String(row.pattern ?? ''),
      explanation: String(row.explanation ?? ''),
      example: String(row.example ?? ''),
    })

    const scriptBlocks: EpisodeFull["scriptBlocks"] = []
    for (const block of rawScriptBlocks) {
      const b = block as Record<string, unknown>
      const enrichedWords: CartoonWordEntry[] = []
      const words = b.words
      if (Array.isArray(words)) {
        for (const w of words) {
          enrichedWords.push(enrichWord(w as Record<string, unknown>))
        }
      }

      scriptBlocks.push({
        timestamp: b.timestamp == null ? null : Number(b.timestamp),
        title: String(b.title ?? ''),
        arabicDiacritic: String(b.arabicDiacritic ?? ''),
        arabicPlain: String(b.arabicPlain ?? ''),
        english: String(b.english ?? ''),
        words: enrichedWords,
        notes: Array.isArray(b.notes)
          ? b.notes.map((n) => String(n ?? '')).filter(Boolean)
          : [],
      })
    }

    // Vocab list is already populated from the transcript; no external lookup needed.
    const enrichedVocabList: EpisodeFull["vocabList"] = vocabList.map((row) => {
      const item: VocabListItem = {
        number: Number(row.number ?? 0),
        arabic: String(row.arabic ?? ''),
        transliteration: String(row.transliteration ?? ''),
        english: String(row.english ?? ''),
      }
      const cefr = typeof row.cefr === 'string' ? row.cefr.trim().toLowerCase() : ''
      if (cefr) item.cefr = cefr
      return item
    })

    const timed=await attachSourceWordAlignment('episode',String(data.id),scriptBlocks.map((block,position)=>({position,tokens:block.words})))
    return {
      ...(await enrichEligibleMetadata('episode',[meta]))[0],
      id: String(data.id),
      show: String(show.slug),
      show_id: String(show.id),
      scriptBlocks:scriptBlocks.map((block,index)=>({...block,words:timed[index].tokens})),
      vocabList: enrichedVocabList,
      grammarPoints: grammarPoints.map(enrichGrammarPoint),
      transcriptFormat: isNew ? 'new' : 'legacy',
    }
  },
  ["cartoons", "episode", "word-sync-v1", process.env.WORD_ALIGNMENT_ENABLED==='true'?'aligned':'segment'],
  { revalidate: process.env.WORD_ALIGNMENT_ENABLED==='true'?60:publicRevalidate, tags: ["cartoons-public"] }
)

/* ── Explore feed: metadata-only catalogue used to plan batches. The
   transcript column is intentionally absent here; it is only fetched
   per episode, for the episodes a batch actually contains. ── */
export const fetchExploreEpisodeMetasForPublic = unstable_cache(
  async (): Promise<ExploreEpisodeMeta[]> => {
    if (!hasServiceClientConfig()) {
      console.warn("[fetchExploreEpisodeMetasForPublic] Supabase service client not configured")
      return []
    }

    const [showResult, episodeResult] = await Promise.all([
      serviceClient.from("shows").select("id, slug, title, title_ar"),
      serviceClient
        .from("episodes")
        .select("id, show_id, slug, title, level, tags, description, youtube_id, instagram_id, tiktok_id, facebook_id, cover, cover_crop, created_at, updated_at")
        .not("transcript", "is", null)
        .not("transcript", "eq", "[]")
        .order("created_at", { ascending: true }),
    ])

    const shows = showResult.data
    const showError = showResult.error
    const episodes = episodeResult.data as unknown as Record<string, unknown>[] | null
    const episodeError = episodeResult.error

    if (showError || episodeError) {
      const message = showError?.message ?? episodeError?.message ?? "Unknown error"
      console.error("[fetchExploreEpisodeMetasForPublic] error:", message)
      throw new Error("Unable to load Explore episodes")
    }

    const showsById = new Map(
      (shows ?? []).map((show) => [
        String(show.id),
        { slug: String(show.slug), title: String(show.title),titleAr:show.title_ar?String(show.title_ar):undefined },
      ])
    )

    return (episodes ?? []).flatMap((row) => {
      const show = showsById.get(String(row.show_id))
      if (!show) return []
      const meta = mapEpisodeRow(row)
      if (getEpisodeVideoSources(meta).length === 0) return []
      return [{ ...meta, showSlug: show.slug, showTitle: show.title,showTitleAr:show.titleAr }]
    })
  },
  ["cartoons", "explore", "episode-metas", "storage-covers-v3-direct"],
  { revalidate: publicRevalidate, tags: ["cartoons-public"] }
)

export const fetchExploreEpisodeByIdPublic = unstable_cache(
  async (episodeId: string): Promise<ExploreEpisode | null> => {
    if (!hasServiceClientConfig()) return null

    const { data: row, error } = await serviceClient
      .from("episodes")
      .select("id, show_id, slug, title, level, tags, description, youtube_id, instagram_id, tiktok_id, facebook_id, cover, cover_crop, transcript, created_at")
      .eq("id", episodeId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!row) return null
    if (row.transcript == null || (Array.isArray(row.transcript) && row.transcript.length === 0)) return null

    const { data: show } = await serviceClient
      .from("shows")
      .select("slug, title")
      .eq("id", String(row.show_id))
      .maybeSingle()
    if (!show) return null

    const showSlug = String(show.slug)
    const meta = mapEpisodeRow(row as Record<string, unknown>)

    /* ── Intern word entries within this episode so repeated words
         serialize once in the RSC payload. ── */
    const wordPool = new Map<string, CartoonWordEntry>()
    const internWord = (word: CartoonWordEntry): CartoonWordEntry => {
      const key = JSON.stringify(word)
      const existing = wordPool.get(key)
      if (existing) return existing
      wordPool.set(key, word)
      return word
    }

    const transcript = (row as Record<string, unknown>).transcript as unknown
    const normalizedBlocks = isNewTranscript(transcript)
      ? normalizeNewTranscript(transcript).scriptBlocks
      : Array.isArray((transcript as Record<string, unknown> | null)?.scriptBlocks)
        ? ((transcript as Record<string, unknown>).scriptBlocks as Record<string, unknown>[]).map((block) => ({
            timestamp: block.timestamp == null ? null : Number(block.timestamp),
            title: String(block.title ?? ""),
            arabicDiacritic: String(block.arabicDiacritic ?? ""),
            arabicPlain: String(block.arabicPlain ?? ""),
            english: String(block.english ?? ""),
            words: [],
            notes: [],
          }))
        : []

    const timed=await attachSourceWordAlignment('episode',String(row.id),normalizedBlocks.map((block,position)=>({position,tokens:block.words})))
    return {
      ...meta,
      showSlug,
      showTitle: String(show.title),
      transcriptLines: normalizedBlocks.map((block,index) => ({
        timestamp: block.timestamp,
        arabic: block.arabicDiacritic,
        arabicPlain: block.arabicPlain,
        translation: block.english || block.title,
        words: timed[index].tokens.map(internWord),
      })),
    }
  },
  ["cartoons", "explore", "episode", "storage-covers-v3-direct", "word-sync-v1", process.env.WORD_ALIGNMENT_ENABLED==='true'?'aligned':'segment'],
  { revalidate: process.env.WORD_ALIGNMENT_ENABLED==='true'?60:publicRevalidate, tags: ["cartoons-public"] }
)

/** Batch variant for the explore feed: two queries for many episodes, and no
    transcript column — the feed UI never reads transcriptLines. Cached by the
    ID set: every visit plans a fresh order but hydrates the same episodes. */
const fetchExploreEpisodesByIdsPublicCached = unstable_cache(
  async (idsKey: string, uniqueIds: string[]): Promise<[string, ExploreEpisode][]> => {
    const episodes = new Map<string, ExploreEpisode>()
    if (!hasServiceClientConfig() || uniqueIds.length === 0) return [...episodes.entries()]
    const { data: rows, error } = await serviceClient
      .from("episodes")
      .select("id, show_id, slug, title, level, tags, description, youtube_id, instagram_id, tiktok_id, facebook_id, cover, cover_crop, created_at, updated_at")
      .in("id", uniqueIds)
    if (error) throw new Error(error.message)
    if (!rows?.length) return [...episodes.entries()]
    const showIds = Array.from(new Set(rows.map((row) => String(row.show_id))))
    const { data: shows } = await serviceClient.from("shows").select("id, slug, title").in("id", showIds)
    const showById = new Map((shows ?? []).map((show) => [String(show.id), show]))
    for (const row of rows) {
      const show = showById.get(String(row.show_id))
      if (!show) continue
      episodes.set(String(row.id), {
        ...mapEpisodeRow(row as Record<string, unknown>),
        showSlug: String(show.slug),
        showTitle: String(show.title),
        transcriptLines: [],
      })
    }
    return [...episodes.entries()]
  },
  ["cartoons", "explore", "episodes-by-ids", "serializable-v4-direct-covers"],
  { revalidate: publicRevalidate, tags: ["cartoons-public"] }
)

export async function fetchExploreEpisodesByIdsPublic(episodeIds: string[]): Promise<Map<string, ExploreEpisode>> {
  const uniqueIds = Array.from(new Set(episodeIds))
  const idsKey = createHash("sha256").update([...uniqueIds].sort().join(",")).digest("hex").slice(0, 32)
  return new Map(await fetchExploreEpisodesByIdsPublicCached(idsKey, uniqueIds))
}

function mapEpisodeRow(
  row: Record<string, unknown>
): EpisodeMeta {
  const episodeSlug = String(row.slug)
  const youtubeId = normalizeYouTubeId(row.youtube_id ? String(row.youtube_id) : undefined)
  const instagramId = normalizeInstagramId(row.instagram_id ? String(row.instagram_id) : undefined)
  const tiktokId = normalizeTikTokId(row.tiktok_id ? String(row.tiktok_id) : undefined)
  const facebookId = normalizeFacebookId(row.facebook_id ? String(row.facebook_id) : undefined)
  const cover = catalogueCoverUrl({ kind: 'episodes', id: String(row.id), slug: episodeSlug, cover: row.cover })

  return {
    id: String(row.id),
    slug: episodeSlug,
    title: String(row.title),
    level: String(row.level ?? ""),
    tags: Array.isArray(row.tags) ? row.tags.map((t) => String(t)) : [],
    description: row.description ? String(row.description) : undefined,
    youtubeId,
    instagramId,
    tiktokId,
    facebookId,
    cover,
    coverCrop: normalizeThumbnailCrop(row.cover_crop),
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  }
}
