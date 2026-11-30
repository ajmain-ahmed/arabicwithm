import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { canAccessGrammar } from '@/app/lib/grammarAccess'

export default async function GrammarLayout({ children }: { children: ReactNode }) {
  if (!await canAccessGrammar()) redirect('/learn')
  return children
}
