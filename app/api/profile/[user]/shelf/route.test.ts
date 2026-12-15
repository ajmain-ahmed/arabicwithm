// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/app/actions/profiles', () => ({ fetchProfileReadingShelf: mocks.load }))
import { GET } from './route'
afterEach(() => { vi.restoreAllMocks(); mocks.load.mockReset() })
it('returns private, uncached shelf data through an independent GET', async () => {
  mocks.load.mockResolvedValue([{ slug: 'story' }])
  const response = await GET(new Request('https://example.com/api/profile/owner/shelf'), { params: Promise.resolve({ user: 'owner' }) })
  expect(await response.json()).toEqual([{ slug: 'story' }])
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
})
it('records a failed shelf read in server logs and returns only a safe local error', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.load.mockRejectedValue(new Error('Internal query diagnostic'))
  const response = await GET(new Request('https://example.com/api/profile/owner/shelf'), { params: Promise.resolve({ user: 'owner' }) })
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain('Internal query diagnostic')
  expect(log).toHaveBeenCalledWith('[profile] reading shelf failed', expect.objectContaining({ error: expect.any(Error) }))
})
