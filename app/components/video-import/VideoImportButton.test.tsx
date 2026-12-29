import React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/supabase/functions/_shared/membership',()=>({MEMBERSHIP_ENABLED:true}))

const mocks = vi.hoisted(() => ({
  user: { id: 'member' } as { id: string } | null,
  status: null as { premium: boolean; signedIn: boolean } | null,
  getStatus: vi.fn(),
}))
vi.mock('@/app/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }))
vi.mock('@/app/lib/usePremiumStatus', () => ({ usePremiumStatus: () => mocks.status }))
vi.mock('@/app/lib/premiumStatusCache', () => ({ getPremiumStatus: mocks.getStatus }))
vi.mock('@/app/components/PremiumPrompt', () => ({ default: ({ open }: { open: boolean }) => open ? <div data-upgrade-dialog /> : null }))
vi.mock('@/app/components/video-import/VideoImportDialog', () => ({ default: ({ open }: { open: boolean }) => open ? <div data-import-dialog /> : null }))

import VideoImportButton from './VideoImportButton'

let host: HTMLDivElement, root: Root
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.resetAllMocks()
  mocks.user = { id: 'member' }
  mocks.status = null
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})
async function click() {
  await act(async () => root.render(<VideoImportButton />))
  const button = [...host.querySelectorAll('button')].find((node) => node.textContent === 'Import your video')!
  await act(async () => button.click())
}

describe('Cartoons video import button', () => {
  it('opens the import dialog directly from a cached premium snapshot without another request', async () => {
    mocks.status = { premium: true, signedIn: true }
    await click()
    expect(host.querySelector('[data-import-dialog]')).not.toBeNull()
    expect(host.querySelector('[data-upgrade-dialog]')).toBeNull()
    expect(mocks.getStatus).not.toHaveBeenCalled()
  })

  it('opens the import dialog for a signed-in free account without another request', async () => {
    mocks.status = { premium: false, signedIn: true }
    await click()
    expect(host.querySelector('[data-import-dialog]')).not.toBeNull()
    expect(host.querySelector('[data-upgrade-dialog]')).toBeNull()
    expect(mocks.getStatus).not.toHaveBeenCalled()
  })

  it('deduplicates the first status lookup when no snapshot exists', async () => {
    mocks.getStatus.mockResolvedValue({ premium: true, signedIn: true })
    await click()
    expect(mocks.getStatus).toHaveBeenCalledOnce()
    expect(host.querySelector('[data-import-dialog]')).not.toBeNull()
  })

  it('uses the upgrade/sign-in flow for guests without fetching premium status', async () => {
    mocks.user = null
    await click()
    expect(host.querySelector('[data-upgrade-dialog]')).not.toBeNull()
    expect(mocks.getStatus).not.toHaveBeenCalled()
  })
})
