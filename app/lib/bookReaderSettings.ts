export const DEFAULT_BOOK_TEXT_SCALE = 1
export const MIN_BOOK_TEXT_SCALE = 0.8
export const MAX_BOOK_TEXT_SCALE = 1.3
export const BOOK_TEXT_SCALE_STEP = 0.1
export const BOOK_READER_FONTS = ['naskh', 'sans', 'amiri'] as const
export type BookReaderFont = (typeof BOOK_READER_FONTS)[number]
export const DEFAULT_BOOK_READER_FONT: BookReaderFont = 'naskh'
export const BOOK_READER_LANGUAGES = ['ar', 'en'] as const
export type BookReaderLanguage = (typeof BOOK_READER_LANGUAGES)[number]
export const DEFAULT_BOOK_READER_LANGUAGE: BookReaderLanguage = 'ar'

export function normalizeBookTextScale(value: unknown): number {
  if (value === null || value === undefined || value === '') return DEFAULT_BOOK_TEXT_SCALE

  const numericValue = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numericValue)) return DEFAULT_BOOK_TEXT_SCALE

  const clampedValue = Math.min(MAX_BOOK_TEXT_SCALE, Math.max(MIN_BOOK_TEXT_SCALE, numericValue))
  return Math.round(clampedValue * 10) / 10
}

export function normalizeBookReaderFont(value: unknown): BookReaderFont {
  return typeof value === 'string' && BOOK_READER_FONTS.includes(value as BookReaderFont)
    ? value as BookReaderFont
    : DEFAULT_BOOK_READER_FONT
}

export function normalizeBookReaderLanguage(value: unknown): BookReaderLanguage {
  return typeof value === 'string' && BOOK_READER_LANGUAGES.includes(value as BookReaderLanguage)
    ? value as BookReaderLanguage
    : DEFAULT_BOOK_READER_LANGUAGE
}

export function bookReaderHref(
  bookSlug: string,
  chapterSlug: string,
  language: BookReaderLanguage,
  page?: number,
  blockIndex?: number,
): string {
  const pageQuery = typeof page === 'number' && page >= 2 ? `&page=${page}` : ''
  const blockQuery=typeof blockIndex==='number'&&Number.isInteger(blockIndex)&&blockIndex>=0?`&block=${blockIndex}`:''
  return `/books/${encodeURIComponent(bookSlug)}/${encodeURIComponent(chapterSlug)}?lang=${language}${pageQuery}${blockQuery}`
}

export const BOOK_LANGUAGE_STOP_EVENT = 'awm-book-language-stop'

export const BOOK_READER_FONT_FAMILIES: Record<BookReaderFont, string> = {
  naskh: 'var(--font-book-naskh), serif',
  sans: 'var(--font-book-sans), sans-serif',
  amiri: 'var(--font-book-amiri), serif',
}
