import 'server-only'
import { getAuthenticatedAccess } from '@/app/actions/auth'
import { isGrammarAvailable } from '@/app/lib/grammarAvailability'

export async function canAccessGrammar(): Promise<boolean> {
  return isGrammarAvailable((await getAuthenticatedAccess())?.admin === true)
}

export async function requireGrammarAccess(): Promise<void> {
  if (!await canAccessGrammar()) throw new Error('Forbidden')
}
