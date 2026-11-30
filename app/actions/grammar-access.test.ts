// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ access: vi.fn(), client: vi.fn(), from: vi.fn(), enrichment: vi.fn() }))
vi.mock('@/app/actions/auth', () => ({ getAuthenticatedAccess: mocks.access, getAuthenticatedUserId: async () => (await mocks.access())?.userId ?? null }))
vi.mock('@/app/lib/supabase/server', () => ({ getAuthClient: mocks.client }))
vi.mock('@/app/lib/supabase', () => ({ serviceClient: { from: mocks.from } }))
vi.mock('@/app/lib/contentEnrichment/service', () => ({ enrichmentRpc: mocks.enrichment }))
import { loadGrammar, loadGrammarBank, fetchLearnNahw } from './grammar'
import { fetchCanonicalGrammarNote, fetchPublicGrammarNotes } from './canonicalGrammar'
import { canAccessGrammar } from '@/app/lib/grammarAccess'
beforeEach(() => vi.clearAllMocks())
it.each(['guest', 'free', 'plus', 'editor'])('denies %s before any Grammar data access', async role => {
  mocks.access.mockResolvedValue(role === 'guest' ? null : { userId: role, role: role === 'editor' ? 'editor' : 'user', admin: false })
  expect(await canAccessGrammar()).toBe(false)
  for (const request of [() => loadGrammar('nahw', 'word_type', 'seed'), () => loadGrammar('sarf', 'word_type', 'seed'), () => loadGrammarBank('word_type', 'seed'), () => fetchLearnNahw('word_type', 'seed'), () => fetchCanonicalGrammarNote('11111111-1111-4111-8111-111111111111'), () => fetchPublicGrammarNotes()]) {
    await expect(request()).rejects.toThrow('Forbidden')
  }
  expect(mocks.client).not.toHaveBeenCalled()
  expect(mocks.from).not.toHaveBeenCalled()
  expect(mocks.enrichment).not.toHaveBeenCalled()
})
it('allows canonical Admins and preserves normal activity queries', async () => {
  mocks.access.mockResolvedValue({ userId: 'admin', role: 'admin', admin: true })
  const rpc = vi.fn(() => ({ abortSignal: async () => ({ data: [], error: null }) }))
  mocks.client.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: 'admin' } }, error: null }) }, rpc })
  expect(await canAccessGrammar()).toBe(true)
  await expect(loadGrammar('nahw', 'word_type', 'seed')).resolves.toEqual({ nahw: [], prepared: [] })
  await expect(loadGrammar('sarf', 'word_type', 'seed')).resolves.toEqual({ nahw: [], prepared: [] })
  await expect(loadGrammarBank('word_type', 'seed')).resolves.toEqual([])
  await expect(fetchLearnNahw('word_type', 'seed')).resolves.toBeNull()
  expect(rpc).toHaveBeenCalledTimes(4)
})
