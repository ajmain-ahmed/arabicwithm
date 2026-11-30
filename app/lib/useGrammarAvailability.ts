'use client'
import { useVerifiedAccountAccess } from '@/app/AccountAccessContext'
import { isGrammarAvailable } from '@/app/lib/grammarAvailability'

/** Hide until the shared server-verified role snapshot resolves; never trust user metadata. */
export function useGrammarAvailability(): boolean {
  const { access, error } = useVerifiedAccountAccess()
  // The provider binds this snapshot to the current identity. A background
  // refresh must not unmount an Admin's exercise and erase in-flight answers.
  return isGrammarAvailable(!error && access?.admin === true)
}
