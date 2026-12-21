import React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('@/app/components/video-import/VideoImportButton', () => ({ default: () => <button>Import your video</button> }))
vi.mock('@/app/lib/useIsAdmin', () => ({ useIsAdmin: () => false }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/cartoons',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/app/components/content-grid', () => ({
  CatalogueLayout: ({ headerSearch }: { headerSearch: React.ReactNode }) => <div data-header-search>{headerSearch}</div>,
  ContentCard: () => null,
  FilterSidebar: () => null,
}))
vi.mock('@/app/actions/admin', () => ({ deleteShow: vi.fn() }))

import CartoonsPage from './CartoonsPage'

let host: HTMLDivElement, root: Root
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

it('places Import your video immediately before the catalogue search field', async () => {
  await act(async () => root.render(<CartoonsPage
    shows={[]}
    episodes={[]}
    showAdditionalTags={{}}
    episodeCounts={{}}
    availableCategories={[]}
    disabledCategories={[]}
    disabledLevels={[]}
    filters={{ category: '', level: '' }}
    page={1}
    episodePageCount={1}
    showPageCount={1}
    totalEpisodes={0}
    totalShows={0}
  />))
  const importButton = [...host.querySelectorAll('button')].find((node) => node.textContent === 'Import your video')!
  const search = host.querySelector('input[aria-label="Search episodes or shows"]')!
  expect(importButton.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(host.querySelector('[data-header-search]')).not.toBeNull()
})
