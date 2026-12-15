'use server'

import { z } from 'zod'
import { getAuthenticatedUserId } from '@/app/actions/auth'
import { fetchBooksForPublic, fetchChaptersForBookPublic } from '@/app/actions/books'
import { summarizeLearningDashboard } from '@/app/lib/learningDashboard'
import { parseReadingList } from '@/app/lib/readingList'
import { accountHasPremium } from '@/app/lib/accountPremium'
import { normalizeThumbnailCrop } from '@/app/lib/thumbnailCrop'
import { serviceClient } from '@/app/lib/supabase'
import { usernameSchema } from '@/app/lib/username'
import { revalidatePath } from 'next/cache'
import { getAuthClient } from '@/app/lib/supabase/server'
import {existingProfileImage} from '@/app/lib/profilePresets'
import {verifyProfilePreset} from '@/app/lib/profilePresetStorage'
import { boundedRead } from '@/app/lib/readRecovery'
import { parseLearningActivity } from '@/app/lib/activity'

const profileInputSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  isPublic: z.boolean(),
  shareReading: z.boolean(),
  username: usernameSchema.optional(),
  avatarPreset: z.string().max(550).optional(),
  bannerPreset: z.string().max(550).optional(),
})

export async function updateProfile(input: z.infer<typeof profileInputSchema>) {
  const userId = await getAuthenticatedUserId()
  if (!userId) throw new Error('Sign in to edit your profile.')

  const value = profileInputSchema.parse(input)
  // Validate every submitted reference before any profile/handle mutation.
  const [avatar,banner]=await Promise.all([
    value.avatarPreset===undefined?undefined:verifyProfilePreset(value.avatarPreset,'profile-pictures'),
    value.bannerPreset===undefined?undefined:verifyProfilePreset(value.bannerPreset,'profile-banners'),
  ])
  if (value.username !== undefined) {
    const client = await getAuthClient()
    const { error } = await client.rpc('set_public_handle', { p_handle: value.username })
    if (error) throw new Error(error.message.includes('PUBLIC_ID_TAKEN') ? 'That username is already taken.' : 'Unable to save username.')
  }
  const { error } = await serviceClient.from('public_profiles').upsert({
    user_id: userId,
    display_name: value.displayName,
    is_public: value.isPublic,
    share_reading: value.shareReading,
  })
  if (error) throw new Error(error.code === '23505' ? 'That username is already taken.' : 'Unable to save profile.')
  if(avatar||banner){
    const client=await getAuthClient()
    const {error:mediaError}=await client.auth.updateUser({data:{
      ...(avatar?{avatar_url:avatar.url,avatar_crop:{x:50,y:50,zoom:1}}:{}),
      ...(banner?{banner_url:banner.url}:{}),
    }})
    if(mediaError)throw new Error('Unable to save profile images. Please try again.')
  }
  revalidatePath('/profile')
  revalidatePath(`/profile/${userId}`)
}

/* Lightweight name lookup for chrome that should reflect the saved profile
   (navbar menu, hero greeting) without pulling the whole profile DTO. */
export async function fetchMyDisplayName(): Promise<string | null> {
  const userId = await getAuthenticatedUserId()
  if (!userId) return null
  const { data, error } = await serviceClient.from('public_profiles').select('display_name').eq('user_id', userId).maybeSingle()
  if (error) throw new Error('Unable to load display name.')
  return data?.display_name ? String(data.display_name) : null
}

export async function checkUsernameAvailability(input: string): Promise<boolean> {
  const userId = await getAuthenticatedUserId()
  if (!userId) throw new Error('Sign in to select a username.')
  const username = usernameSchema.parse(input)
  const { data, error } = await serviceClient.from('leaderboard_public_profiles').select('user_id').eq('handle', username).maybeSingle()
  if (error) throw new Error('Unable to check username availability.')
  return !data || data.user_id === userId
}

export async function fetchPublicProfile(identifier: string, includeShelf = true) {
  const started = performance.now()
  const warnings: string[] = []
  async function optional<T>(label: string, operation: PromiseLike<T>, fallback: T): Promise<T> {
    try { return await boundedRead(operation, 4000) }
    catch (error) { console.error('[profile] optional read failed', { section: label, error }); warnings.push(`${label} is temporarily unavailable.`); return fallback }
  }
  let id = identifier
  if (!z.string().uuid().safeParse(id).success) {
    const username = usernameSchema.safeParse(identifier)
    if (!username.success) return null
    const { data, error } = await serviceClient.from('leaderboard_public_profiles').select('user_id').eq('handle', username.data).maybeSingle()
    if (error) throw new Error('Unable to load profile.')
    if (!data) return null
    id = data.user_id
  }

  const viewer = await getAuthenticatedUserId()
  const own = viewer === id
  const { data: profile, error } = await serviceClient
    .from('public_profiles')
    .select('display_name, is_public, share_reading')
    .eq('user_id', id)
    .maybeSingle()
  if (error) {
    if (!own) throw new Error('Unable to load profile.')
    warnings.push('Profile preferences are temporarily unavailable.')
  }
  if (!own && !profile?.is_public) return null
  const identityRequest = optional('Username', (async () => {
    const result = await serviceClient.from('leaderboard_public_profiles').select('handle').eq('user_id', id).maybeSingle()
    if (result.error) throw new Error('Username unavailable')
    return result.data
  })(), null)

  const [account, publicIdentity] = await Promise.all([
    serviceClient.auth.admin.getUserById(id),
    identityRequest,
  ])
  if (account.error) throw new Error('Unable to load profile. Please retry.')
  const user = account.data.user
  if (!user) return null
  const metadata = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {}
  const [learning, premium, books] = await Promise.all([
    optional('Learning statistics', (async () => {
      const result = await serviceClient.rpc('website_learning_history', { p_user_id: id })
      if (result.error) throw result.error
      const legacy = parseLearningActivity(metadata)
      const recorded = result.data as { activeDates?: string[] } | null
      return { ...legacy, activeDates: [...new Set([...legacy.activeDates, ...(recorded?.activeDates ?? [])])] }
    })(), parseLearningActivity(metadata)),
    optional('Membership badge', accountHasPremium(id), false),
    optional('Reading shelf', includeShelf && (own || profile?.share_reading) && Object.keys(parseReadingList(metadata.book_progress)).length ? fetchBooksForPublic() : Promise.resolve([]), []),
  ])
  const { streak } = summarizeLearningDashboard(learning)
  const progress = parseReadingList(metadata.book_progress)
  const avatar = existingProfileImage(metadata.avatar_url)
  const banner = existingProfileImage(metadata.banner_url)
  const shelf = await Promise.all(
    books
      .filter((book) => progress[book.slug]?.chapterSlug && !progress[book.slug]?.hiddenFromList)
      .map(async (book) => {
        const chapters = await optional('Reading shelf', fetchChaptersForBookPublic(book.id), [])
        const index = chapters.findIndex((chapter) => chapter.slug === progress[book.slug].chapterSlug)
        if (index < 0) return null
        return {
          slug: book.slug,
          title: book.title,
          titleAr:book.titleAr,
          author: book.author,
          cover: book.cover,
          coverCrop: book.coverCrop,
          chapter: chapters[index].title,
          chapterAr:chapters[index].titleAr,
          position: index + 1,
          total: chapters.length,
          href: `/books/${book.slug}/${chapters[index].slug}`,
        }
      }),
  )

  console.info('[profile] loaded', { durationMs: Math.round(performance.now() - started), own, includeShelf })
  // Explicit public DTO: never expose auth metadata, email, or billing records.
  return {
    id,
    own,
    displayName: profile?.display_name ?? String(metadata.full_name ?? metadata.name ?? 'Arabic learner'),
    username: publicIdentity?.handle ?? null,
    isPublic: profile?.is_public ?? false,
    shareReading: profile?.share_reading ?? false,
    joined: typeof user.created_at === 'string' ? user.created_at.slice(0, 10) : '',
    avatar,
    banner,
    avatarCrop: normalizeThumbnailCrop(metadata.avatar_crop),
    premium,
    summary: { streak },
    shelf: shelf.filter((book) => book !== null),
    warnings: [...new Set(warnings)],
  }
}

/** Independent, privacy-checked read; never used to gate the Profile shell. */
export async function fetchProfileReadingShelf(identifier: string) {
  const id = z.string().uuid().parse(identifier)
  const viewer = await getAuthenticatedUserId()
  const { data: profile, error } = await serviceClient.from('public_profiles')
    .select('is_public, share_reading').eq('user_id', id).maybeSingle()
  if (error) throw error
  if (viewer !== id && (!profile?.is_public || !profile?.share_reading)) return []
  const account = await serviceClient.auth.admin.getUserById(id)
  if (account.error) throw account.error
  const progress = parseReadingList(account.data.user?.user_metadata?.book_progress)
  if (!Object.values(progress).some(value => value.chapterSlug && !value.hiddenFromList)) return []
  const books = await fetchBooksForPublic()
  const shelf = await Promise.all(books.filter(book => progress[book.slug]?.chapterSlug && !progress[book.slug]?.hiddenFromList).map(async book => {
    const chapters = await fetchChaptersForBookPublic(book.id)
    const index = chapters.findIndex(chapter => chapter.slug === progress[book.slug].chapterSlug)
    if (index < 0) return null
    return { slug: book.slug, title: book.title, titleAr: book.titleAr, author: book.author,
      cover: book.cover, coverCrop: book.coverCrop, chapter: chapters[index].title,
      chapterAr: chapters[index].titleAr, position: index + 1, total: chapters.length,
      href: `/books/${book.slug}/${chapters[index].slug}` }
  }))
  return shelf.filter(book => book !== null)
}

export type PublicProfile = Omit<NonNullable<Awaited<ReturnType<typeof fetchPublicProfile>>>, 'warnings'> & { warnings?: string[] }
