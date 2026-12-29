import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

vi.mock('@/app/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }))
import LibraryBookCard from './LibraryBookCard'
import type { LibraryBook } from './BooksLibrary'

const book: LibraryBook = {
  id: 'book', slug: 'book', title: 'Test Book', tags: [], chapterCount: 2,
  premiumExempt: false, cover: '/covers/book.webp',
}

it('keeps cover thumbnails free of status overlays', () => {
  const html = renderToStaticMarkup(<LibraryBookCard book={{ ...book, isCompleted: false }} />)
  expect(html).not.toContain('data-book-status-overlay')
  expect(html).not.toContain('Audiobook available')
  expect(html).not.toContain('In production')
})

it('uses the existing responsive cover variants', () => {
  const cover = 'https://project.supabase.co/storage/v1/object/public/covers/books/book.webp?v=current'
  const html = renderToStaticMarkup(<LibraryBookCard book={{ ...book, cover }} />)
  expect(html).toContain('variants/books/book-640.webp?v=current 640w')
  expect(html).toContain('variants/books/book-1080.webp?v=current 1080w')
})
