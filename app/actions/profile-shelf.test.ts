// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
const owner = '11111111-1111-4111-8111-111111111111'
const mocks = vi.hoisted(() => ({ identity: vi.fn(), profile: vi.fn(), account: vi.fn(), books: vi.fn(), chapters: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/app/actions/auth', () => ({ getAuthenticatedUserId: mocks.identity }))
vi.mock('@/app/lib/supabase', () => ({ serviceClient: {
  from: () => ({ select() { return this }, eq() { return this }, maybeSingle: mocks.profile }),
  auth: { admin: { getUserById: mocks.account } },
} }))
vi.mock('@/app/actions/books', () => ({ fetchBooksForPublic: mocks.books, fetchChaptersForBookPublic: mocks.chapters }))
vi.mock('@/app/lib/accountPremium', () => ({ accountHasPremium: vi.fn() }))
import { fetchProfileReadingShelf } from './profiles'
beforeEach(() => {
  vi.resetAllMocks()
  mocks.identity.mockResolvedValue(owner)
  mocks.profile.mockResolvedValue({ data: { is_public: false, share_reading: false }, error: null })
  mocks.account.mockResolvedValue({ data: { user: { user_metadata: { book_progress: { story: { chapterSlug: 'two' } } } } }, error: null })
  mocks.books.mockResolvedValue([{ id: 'book', slug: 'story', title: 'Story' }])
  mocks.chapters.mockResolvedValue([{ slug: 'one', title: 'One' }, { slug: 'two', title: 'Two' }])
})
it('preserves the owner reading position independently of profile rendering', async () => {
  expect(await fetchProfileReadingShelf(owner)).toMatchObject([{ slug: 'story', chapter: 'Two', position: 2, total: 2, href: '/books/story/two' }])
})
it.each([{ is_public: false, share_reading: true }, { is_public: true, share_reading: false }])('protects private reading progress: %j', async preferences => {
  mocks.identity.mockResolvedValue('another-user')
  mocks.profile.mockResolvedValue({ data: preferences, error: null })
  expect(await fetchProfileReadingShelf(owner)).toEqual([])
  expect(mocks.account).not.toHaveBeenCalled()
  expect(mocks.books).not.toHaveBeenCalled()
})
it('allows explicitly shared progress on a public profile', async () => {
  mocks.identity.mockResolvedValue(null)
  mocks.profile.mockResolvedValue({ data: { is_public: true, share_reading: true }, error: null })
  expect(await fetchProfileReadingShelf(owner)).toHaveLength(1)
})
it('skips the catalogue when the account has no visible reading progress', async () => {
  mocks.account.mockResolvedValue({ data: { user: { user_metadata: { book_progress: { story: { chapterSlug: 'two', hiddenFromList: true } } } } }, error: null })
  expect(await fetchProfileReadingShelf(owner)).toEqual([])
  expect(mocks.books).not.toHaveBeenCalled()
})
it('propagates shelf failures to its local endpoint instead of disguising them as empty data', async () => {
  mocks.chapters.mockRejectedValue(new Error('Catalogue outage'))
  await expect(fetchProfileReadingShelf(owner)).rejects.toThrow('Catalogue outage')
})
