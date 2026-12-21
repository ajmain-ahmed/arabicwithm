// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), rpc: vi.fn(), from: vi.fn(), revalidate: vi.fn(), metadata: vi.fn() }))
vi.mock('@/app/actions/auth', () => ({ getAuthenticatedAccess: mocks.access }))
vi.mock('@/app/lib/supabase', () => ({ serviceClient: { rpc: mocks.rpc, from: mocks.from } }))
vi.mock('@/supabase/functions/transcript-library/youtube', () => ({
  getYouTubeVideoMetadata: mocks.metadata,
  YouTubeMetadataError: class extends Error { constructor(public code: string) { super(code) } },
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }))

import { listVideoImports, removeVideoImport, submitVideoImport } from './videoImports'

const id = '11111111-1111-4111-8111-111111111111'
const row = {
  id,
  youtube_id: 'dQw4w9WgXcQ',
  title: 'Arabic video',
  channel: 'Channel',
  thumbnail: '',
  status: 'queued',
  error_code: null,
  translation_status: 'unavailable',
  duration_seconds: null,
  quality_notes: ['Review timing'],
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.access.mockResolvedValue({ userId: 'owner', admin: false })
  mocks.rpc.mockResolvedValue({ data: id, error: null })
  mocks.metadata.mockResolvedValue({ durationSeconds: 300, providerMetadata: { title: 'Arabic video', author: { displayName: 'Channel' }, media: { duration: 300, thumbnailUrl: '' } } })
})

describe('video import actions', () => {
  it('uses the verified user and canonical video identity when submitting', async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: row, error: null }),
    }
    mocks.from.mockReturnValue(query)
    const result = await submitVideoImport('https://youtu.be/dQw4w9WgXcQ?t=10')
    expect(result).toMatchObject({ ok: true, video: { id, youtubeId: 'dQw4w9WgXcQ', qualityNotes: ['Review timing'] } })
    expect(mocks.metadata.mock.calls[0][0]).toBe('dQw4w9WgXcQ')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('register_gemini_youtube_transcript', {
      p_user: 'owner', p_youtube_id: 'dQw4w9WgXcQ', p_source_url: 'https://youtu.be/dQw4w9WgXcQ?t=10',
      p_duration_seconds: 300,
      p_metadata: { title: 'Arabic video', author: { displayName: 'Channel' }, media: { duration: 300, thumbnailUrl: '' } },
    })
  })

  it('does not touch the database when the user is signed out', async () => {
    mocks.access.mockResolvedValue(null)
    expect(await submitVideoImport('https://youtu.be/dQw4w9WgXcQ')).toEqual({ ok: false, error: 'Sign in to continue.' })
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('scopes library reads to the authenticated owner', async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [{ added_at: '2026-11-23T00:00:00Z', youtube_transcripts: row }], error: null }),
    }
    mocks.from.mockReturnValue(query)
    expect(await listVideoImports()).toEqual([expect.objectContaining({ id, addedAt: '2026-11-23T00:00:00Z' })])
    expect(mocks.from).toHaveBeenCalledWith('user_video_library')
    expect(query.eq).toHaveBeenCalledWith('user_id', 'owner')
  })

  it('returns an empty library for signed-out users without querying', async () => {
    mocks.access.mockResolvedValue(null)
    expect(await listVideoImports()).toEqual([])
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('scopes removal to both the owner and transcript', async () => {
    const query = {
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      then: vi.fn((resolve: (value: { error: null }) => unknown) => Promise.resolve({ error: null }).then(resolve)),
    }
    mocks.from.mockReturnValue(query)
    expect(await removeVideoImport(id)).toEqual({ ok: true })
    expect(query.eq).toHaveBeenCalledWith('user_id', 'owner')
    expect(query.eq).toHaveBeenCalledWith('transcript_id', id)
  })
})
