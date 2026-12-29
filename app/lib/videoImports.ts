import { MEMBERSHIP_ENABLED } from '@/supabase/functions/_shared/membership'
export interface VideoImport {
  id: string
  youtubeId: string
  title: string
  channel: string
  thumbnail: string
  status: string
  errorCode: string | null
  translationStatus: string
  durationSeconds: number | null
  qualityNotes: string[]
  addedAt?: string
}

export function videoImportActive(video: Pick<VideoImport, 'status'>): boolean {
  return ['queued', 'processing', 'indexing'].includes(video.status)
}

export function videoImportStatus(video: Pick<VideoImport, 'status' | 'errorCode'>): string {
  if (['provider_not_configured', 'enrichment_not_configured', 'enrichment_auth'].includes(video.errorCode ?? '')) {
    return 'Waiting for the transcription service. Please check back later.'
  }
  if (video.status === 'failed') return videoImportFailure(video.errorCode)
  return {
    queued: 'Preparing video',
    processing: 'Transcribing Arabic',
    indexing: 'Processing transcript',
    ready: 'Ready to review',
  }[video.status] ?? 'Processing'
}

export function videoImportFailure(code: string | null): string {
  const messages: Record<string, string> = {
    provider_generation_transient: 'Transcript generation temporarily failed. Please retry.',
    provider_timeout: 'Transcript generation timed out. Please retry.',
    provider_unavailable: 'The transcription service is temporarily unavailable. Please retry.',
    provider_rate_limit: 'The transcription service rate limit was reached. Please retry later.',
    video_unavailable: 'The video could not be accessed.',
    video_private: 'This video is private. Choose a public YouTube video.',
    video_unlisted: 'This video is unlisted. Choose a public YouTube video.',
    video_age_restricted: 'Age-restricted videos cannot be imported.',
    video_live: 'Live and upcoming streams cannot be imported. Choose a completed video.',
    video_duration_invalid: 'The video duration could not be verified. Try another video.',
    free_duration_limit: MEMBERSHIP_ENABLED ? 'Free accounts are limited to 5 minutes per video.' : 'Video imports are limited to 12 minutes per video.',
    premium_duration_limit: MEMBERSHIP_ENABLED ? 'AWM+ accounts are limited to 12 minutes per video.' : 'Video imports are limited to 12 minutes per video.',
    youtube_metadata_unavailable: 'YouTube metadata is temporarily unavailable. Please try again later.',
    youtube_metadata_not_configured: 'YouTube metadata is not configured on the server.',
    transcript_too_large: 'The transcript was too large to prepare automatically.',
    provider_content_blocked: 'This video could not be transcribed because of a content restriction.',
    arabic_unavailable: 'No intelligible Arabic speech was found in this video.',
    provider_job_expired: 'This import needs to be checked before retrying. Please contact support.',
    request_uncertain: 'This import needs to be checked before retrying. Please contact support.',
    provider_model_unavailable: 'The transcription service needs attention. Please check back later.',
    provider_auth: 'The transcription service needs attention. Please check back later.',
    provider_request_invalid: 'The transcription service needs attention. Please check back later.',
    gemini_generation_failed: 'This video could not be transcribed. Please contact support to check the failure.',
  }
  if (code && ['provider_schema_error', 'invalid_gemini_transcript', 'duplicate_gemini_segments', 'invalid_enrichment', 'enrichment_source_changed', 'enrichment_translation_changed', 'malformed_response'].includes(code)) {
    return 'The transcript could not be prepared reliably. Please try another video.'
  }
  return messages[code ?? ''] ?? 'Could not prepare this transcript. You can retry.'
}

export function canRetryVideoImport(code: string | null): boolean {
  return ![
    'provider_job_expired', 'request_uncertain', 'arabic_unavailable',
    'video_unavailable', 'video_private', 'video_unlisted', 'video_age_restricted', 'video_live', 'video_duration_invalid',
    'free_duration_limit', 'premium_duration_limit', 'duplicate_gemini_segments',
    'youtube_metadata_not_configured', 'transcript_too_large', 'provider_content_blocked',
    'provider_schema_error', 'invalid_gemini_transcript', 'duplicate_gemini_segments', 'invalid_enrichment',
    'enrichment_source_changed', 'enrichment_translation_changed',
    'malformed_response', 'gemini_generation_failed', 'provider_request_invalid',
    'provider_model_unavailable', 'provider_auth',
  ].includes(code ?? '')
}
