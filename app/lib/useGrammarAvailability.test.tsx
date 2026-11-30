import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({ access: null as { userId: string; role: string; admin: boolean } | null, loading: true, error: '' }))
vi.mock('@/app/AccountAccessContext', () => ({ useVerifiedAccountAccess: () => state }))
import { useGrammarAvailability } from './useGrammarAvailability'

const host = document.createElement('div'), root = createRoot(host)
let mounts = 0
function Exercise() { useEffect(() => { mounts++ }, []); return <input defaultValue="saved answer" /> }
function Harness() { return useGrammarAvailability() ? <Exercise /> : null }
afterEach(async () => { await act(async () => root.render(null)); state.access = null; state.loading = true; state.error = ''; mounts = 0 })

it('hides unresolved and non-Admin access and retains an Admin exercise through background refresh', async () => {
  await act(async () => root.render(<Harness />))
  expect(host.querySelector('input')).toBeNull()
  state.access = { userId: 'admin', role: 'admin', admin: true }; state.loading = false
  await act(async () => root.render(<Harness />))
  const input = host.querySelector('input')!
  input.value = 'in-progress answer'
  state.loading = true
  await act(async () => root.render(<Harness />))
  expect(host.querySelector('input')).toBe(input)
  expect(input.value).toBe('in-progress answer')
  expect(mounts).toBe(1)
  state.access = { userId: 'admin', role: 'editor', admin: false }; state.loading = false
  await act(async () => root.render(<Harness />))
  expect(host.querySelector('input')).toBeNull()
})
it.each(['guest', 'free', 'plus', 'editor'])('never renders Grammar for %s', async role => {
  state.access = role === 'guest' ? null : { userId: role, role: role === 'editor' ? 'editor' : 'user', admin: false }
  state.loading = false
  await act(async () => root.render(<Harness />))
  expect(host.querySelector('input')).toBeNull()
})
it('fails closed after an authorization error or logout', async () => {
  state.access = { userId: 'admin', role: 'admin', admin: true }; state.loading = false; state.error = 'Unable to verify access'
  await act(async () => root.render(<Harness />))
  expect(host.querySelector('input')).toBeNull()
  state.error = ''; state.access = null
  await act(async () => root.render(<Harness />))
  expect(host.querySelector('input')).toBeNull()
})
