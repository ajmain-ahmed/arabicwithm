import React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  user: { id: 'owner' } as { id: string } | null,
  premium: true,
  list: vi.fn(),
  submit: vi.fn(),
  remove: vi.fn(),
  upgrade: vi.fn(),
}))
vi.mock('@/app/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }))
vi.mock('@/app/lib/usePremiumStatus', () => ({ usePremiumStatus: () => ({ premium: mocks.premium }) }))
vi.mock('@/app/actions/videoImports', () => ({ listVideoImports: mocks.list, submitVideoImport: mocks.submit, removeVideoImport: mocks.remove }))
vi.mock('@/app/components/PremiumPrompt', () => ({ default: ({ open }: { open: boolean }) => open ? <div data-upgrade-open /> : null }))
vi.mock('@/app/components/SignInRequired', () => ({ default: () => null }))
vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a> }))

import VideoImportsPage from './VideoImportsPage'

const id = '11111111-1111-4111-8111-111111111111'
const video = { id, youtubeId: 'dQw4w9WgXcQ', title: 'Arabic video', channel: 'Channel', thumbnail: '', status: 'ready', errorCode: null, translationStatus: 'ready', durationSeconds: null, qualityNotes: [] }
let host: HTMLDivElement, root: Root

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.resetAllMocks()
  mocks.user = { id: 'owner' }
  mocks.premium = true
  mocks.list.mockResolvedValue([video])
  mocks.submit.mockResolvedValue({ ok: true, video: { ...video, status: 'queued' } })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

async function render() {
  await act(async () => root.render(<VideoImportsPage />))
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}

async function enterUrl(value: string) {
  const input = host.querySelector('input')!
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('video import page', () => {
  it('opens a completed private transcript through the imports route', async () => {
    await render()
    expect(host.querySelector('a[href="/transcripts/11111111-1111-4111-8111-111111111111?from=imports"]')).not.toBeNull()
  })

  it('lets a signed-in free user submit within the daily allowance', async () => {
    mocks.premium = false
    await render()
    await enterUrl('https://youtu.be/dQw4w9WgXcQ')
    const button = [...host.querySelectorAll('button')].find((node) => node.textContent === 'Generate Transcript')!
    await act(async () => button.click())
    expect(mocks.submit).toHaveBeenCalledWith('https://youtu.be/dQw4w9WgXcQ')
    expect(host.querySelector('[data-upgrade-open]')).toBeNull()
  })

  it('submits a premium URL and adds the returned job', async () => {
    await render()
    await enterUrl('https://youtu.be/dQw4w9WgXcQ')
    const button = [...host.querySelectorAll('button')].find((node) => node.textContent === 'Generate Transcript')!
    await act(async () => button.click())
    expect(mocks.submit).toHaveBeenCalledWith('https://youtu.be/dQw4w9WgXcQ')
    expect(host.textContent).toContain('Preparing video')
  })
})
