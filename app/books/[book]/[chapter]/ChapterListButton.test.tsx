import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ mobile: false }))
vi.mock('@mui/material', async importOriginal => ({ ...await importOriginal<typeof import('@mui/material')>(), useMediaQuery: () => mocks.mobile }))
import ChapterListButton from './ChapterListButton'

const chapters = [
  { id: 'one', slug: 'bos4-1', title: 'First chapter', chapterNumber: 1 },
  { id: 'three', slug: 'bos4-3', title: 'Third chapter', chapterNumber: 3 },
]
let host: HTMLDivElement, root: Root
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  mocks.mobile = false
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

async function openChapters() {
  await act(async () => root.render(<ChapterListButton bookSlug="bos4" chapters={chapters} currentChapterSlug="bos4-3" />))
  const button = Array.from(document.querySelectorAll<HTMLElement>('button')).find(item => item.textContent === 'Chapters')!
  await act(async () => button.click())
}

it('opens the authorised chapter list in a desktop menu', async () => {
  await openChapters()
  const menu = document.querySelector('[role="menu"]')!
  expect(menu.id).toBe('reader-chapters-list')
  expect(menu.querySelector('a[href="/books/bos4/bos4-1?lang=ar"]')).not.toBeNull()
  expect(menu.querySelector('a[href="/books/bos4/bos4-3?lang=ar"]')?.getAttribute('aria-current')).toBe('page')
  expect(document.querySelector('.MuiAccordion-root')).toBeNull()
})

it('opens the authorised chapter list in a mobile dialog', async () => {
  mocks.mobile = true
  await openChapters()
  const dialog = document.querySelector('[role="dialog"]')!
  expect(dialog.getAttribute('aria-label')).toBe('Chapters')
  expect(dialog.querySelector('[role="menu"]')).toBeNull()
  expect(dialog.querySelector('a[href="/books/bos4/bos4-3?lang=ar"]')?.getAttribute('aria-current')).toBe('page')
  await act(async () => document.querySelector<HTMLElement>('.MuiBackdrop-root')!.click())
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
})
