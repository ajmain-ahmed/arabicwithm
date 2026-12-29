import { learningAccess } from './membership.ts'
/** Canonical book-specific media policy shared by the website and audio API. */
export function canAccessBookMedia(signedIn: boolean, premium: boolean, premiumExempt: boolean, completed = true): boolean {
  return completed && learningAccess(signedIn, premium || premiumExempt)
}
