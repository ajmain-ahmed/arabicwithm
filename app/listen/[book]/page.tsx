
import {UiText} from '@/app/components/WebsiteLocaleProvider'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Box, Container } from '@mui/material'
import { fetchBookBySlugPublic, fetchChaptersForBookPublic } from '@/app/actions/books'
import { fetchPublishedAudioForBook } from '@/app/actions/audiobooks'
import AudiobookPlayer from '@/app/books/AudiobookPlayer'
import { isBookReleased } from '@/app/lib/bookRelease'
import { getAuthenticatedUserId } from '@/app/actions/auth'
import SignInRequired from '@/app/components/SignInRequired'

export const metadata = { title: 'Listen to Arabic Books', robots: { index: false, follow: true } }

export default async function ListenPage({ params }: { params: Promise<{ book: string }> }) {
  const { book: slug } = await params
  const book = await fetchBookBySlugPublic(slug)
  if (!book) notFound()
  if (!await isBookReleased(book.id)) redirect(`/books/${encodeURIComponent(book.slug)}`)
  if (!await getAuthenticatedUserId()) return <SignInRequired title="Sign in to listen to this book" />
  const [chapters, audio] = await Promise.all([fetchChaptersForBookPublic(book.id), fetchPublishedAudioForBook(book.id)])
  if (!audio.length) notFound()
  return <Box data-listen-page sx={{ width: '100%', minHeight: '100dvh', bgcolor: 'var(--awm-cream-light)', backgroundImage: 'var(--awm-site-texture)' }}>
    <Container maxWidth="sm" sx={{ py: { xs: 2, md: 4 }, pb: 10 }}>
      <Box sx={{ mb: 2 }}><Link href="/books?mode=listen" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'var(--awm-forest)' }}><UiText>{"Back to Listen library"}</UiText></Link></Box>
      <AudiobookPlayer book={book} chapters={chapters} audio={audio} />
    </Container>
  </Box>
}
