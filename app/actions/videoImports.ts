'use server'

import { revalidatePath } from 'next/cache'
import { MEMBERSHIP_ENABLED } from '@/supabase/functions/_shared/membership'
import { z } from 'zod'
import { getAuthenticatedAccess } from '@/app/actions/auth'
import { transcriptVideoId } from '@/app/lib/manualTranscripts'
import { serviceClient } from '@/app/lib/supabase'
import type { VideoImport } from '@/app/lib/videoImports'
import { getYouTubeVideoMetadata, YouTubeMetadataError } from '@/supabase/functions/transcript-library/youtube'

const columns = 'id,youtube_id,title,channel,thumbnail,status,error_code,translation_status,duration_seconds,quality_notes'
const videoRow = z.object({
  id: z.string().uuid(),
  youtube_id: z.string(),
  title: z.string().nullish(),
  channel: z.string().nullish(),
  thumbnail: z.string().nullish(),
  status: z.string(),
  error_code: z.string().nullable(),
  translation_status: z.string().nullish(),
  duration_seconds: z.number().nullish(),
  quality_notes: z.array(z.string()).nullish(),
})
type VideoRow = z.infer<typeof videoRow>

function importFromRow(row: VideoRow, addedAt?: string): VideoImport {
  return {
    id: row.id,
    youtubeId: row.youtube_id,
    title: row.title || 'YouTube video',
    channel: row.channel ?? '',
    thumbnail: row.thumbnail ?? '',
    status: row.status,
    errorCode: row.error_code,
    translationStatus: row.translation_status ?? 'unavailable',
    durationSeconds: row.duration_seconds ?? null,
    qualityNotes: row.quality_notes ?? [],
    ...(addedAt ? { addedAt } : {}),
  }
}

function submissionError(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? 'Enter a valid YouTube URL.'
  if (error instanceof YouTubeMetadataError) {
    const messages: Record<string, string> = {
      video_private: 'This video is private. Choose a public YouTube video.',
      video_unlisted: 'This video is unlisted. Choose a public YouTube video.',
      video_age_restricted: 'Age-restricted videos cannot be imported.',
      video_live: 'Live and upcoming streams cannot be imported. Choose a completed video.',
      video_unavailable: 'This video is unavailable. Check the link and try another video.',
      video_duration_invalid: 'The video duration could not be verified. Try another video.',
      youtube_metadata_unavailable: 'YouTube metadata is temporarily unavailable. Please try again later.',
      youtube_metadata_not_configured: 'YouTube metadata is not configured on the server.',
    }
    return messages[error.code] ?? 'The video could not be verified.'
  }
  if (error instanceof Error) {
    if (/premium_required|AWM\+ is required/.test(error.message)) return MEMBERSHIP_ENABLED ? 'Video Import & Transcription is included with AWM+.' : 'Video import is temporarily unavailable. Please retry.'
    if (!MEMBERSHIP_ENABLED && error.message.startsWith('Video imports are limited')) return error.message
    if (error.message === 'Sign in to import a video.') return error.message
    if (error.message.startsWith('Free accounts') || error.message.startsWith('AWM+ accounts')) return error.message
    if (/rate_limit|daily_limit/.test(error.message)) return 'Import limit reached. Please try again later.'
    if (/concurrent_import/.test(error.message)) return 'Please wait for your current transcript to finish.'
    if (/transcript_private/.test(error.message)) return 'This video already has a private transcript awaiting review.'
    if (/retry_not_supported/.test(error.message)) return 'This import cannot be retried automatically. Please contact support.'
    if (/valid YouTube|valid public YouTube/.test(error.message)) return error.message
    if (error.message === 'Sign in to continue.') return error.message
  }
  return 'Video import could not start. Please try again.'
}

export async function submitVideoImport(input: string): Promise<{ ok: true; video: VideoImport } | { ok: false; error: string }> {
  try {
    const access = await getAuthenticatedAccess()
    if (!access) throw new Error('Sign in to continue.')
    const url = z.string().trim().min(1).max(2048).parse(input)
    const youtubeId = transcriptVideoId(url)
    const metadata = await getYouTubeVideoMetadata(youtubeId, process.env.YOUTUBE_DATA_API_KEY ?? '', fetch, process.env.YOUTUBE_DATA_API_BASE_URL ?? 'https://www.googleapis.com')
    const { data: id, error } = await serviceClient.rpc('register_gemini_youtube_transcript', {
      p_user: access.userId,
      p_youtube_id: youtubeId,
      p_source_url: url,
      p_duration_seconds: metadata.durationSeconds,
      p_metadata: metadata.providerMetadata,
    })
    if (error) throw new Error(error.message)
    const { data, error: readError } = await serviceClient.from('youtube_transcripts')
      .select(columns).eq('id', id).single()
    if (readError) throw readError
    revalidatePath('/imports')
    return { ok: true, video: importFromRow(videoRow.parse(data)) }
  } catch (error) {
    return { ok: false, error: submissionError(error) }
  }
}

export async function listVideoImports(): Promise<VideoImport[]> {
  const access = await getAuthenticatedAccess()
  if (!access) return []
  const { data, error } = await serviceClient.from('user_video_library')
    .select(`added_at,youtube_transcripts(${columns})`)
    .eq('user_id', access.userId)
    .order('added_at', { ascending: false })
    .limit(100)
  if (error) throw new Error('Your imports could not load. Please retry.')
  const rows = z.array(z.object({ added_at: z.string(), youtube_transcripts: videoRow })).parse(data ?? [])
  return rows.map((row) => importFromRow(row.youtube_transcripts, row.added_at))
}

export async function removeVideoImport(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const access = await getAuthenticatedAccess()
    if (!access) throw new Error('Sign in to manage your imports.')
    const transcriptId = z.string().uuid().parse(id)
    const { error } = await serviceClient.from('user_video_library')
      .delete().eq('user_id', access.userId).eq('transcript_id', transcriptId)
    if (error) throw error
    revalidatePath('/imports')
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error && error.message === 'Sign in to manage your imports.' ? error.message : 'Could not remove this import. Please try again.' }
  }
}
