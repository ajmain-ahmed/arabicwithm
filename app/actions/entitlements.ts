'use server'

import { fetchPremiumStatus } from '@/app/actions/premium'
import { resolveEntitlements, resolveBookEntitlements, type Entitlements } from '@/app/lib/entitlements'
import { serviceClient } from '@/app/lib/supabase'
import { getAuthenticatedAccess } from '@/app/actions/auth'
import { MEMBERSHIP_ENABLED } from '@/supabase/functions/_shared/membership'

export async function fetchEntitlements(bookId?: string): Promise<Entitlements> {
  const [status, access] = await Promise.all([MEMBERSHIP_ENABLED ? fetchPremiumStatus() : Promise.resolve(null), getAuthenticatedAccess()])
  const entitlements = resolveEntitlements(status?.signedIn ?? Boolean(access), status?.premium ?? false, access?.role)
  if (!bookId) return entitlements
  const { data: book, error } = await serviceClient.from('books').select('*').eq('id', bookId).maybeSingle()
  if (error) throw new Error('Unable to verify book access.')
  return resolveBookEntitlements(entitlements, book)
}

export async function requireEntitlement(feature: 'readBooks' | 'downloadBooks' | 'audiobooks' | 'videoImports', bookId?: string): Promise<Entitlements> {
  const entitlements = await fetchEntitlements(bookId)
  const allowed = feature === 'readBooks'
    ? entitlements.canReadBooks
    : feature === 'downloadBooks'
      ? entitlements.canDownloadBooks
      : feature === 'audiobooks'
        ? entitlements.canUseAudiobooks
        : entitlements.canImportVideos
  if (!allowed) throw new Error(entitlements.signedIn ? MEMBERSHIP_ENABLED ? 'AWM+ is required for this feature.' : 'This content is unavailable.' : 'Sign in to continue.')
  return entitlements
}
