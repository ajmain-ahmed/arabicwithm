/** Temporary website release switch. Keep role resolution in the canonical auth layer. */
export const GRAMMAR_ADMIN_ONLY: boolean = true

export function isGrammarAvailable(isAdmin: boolean): boolean {
  return !GRAMMAR_ADMIN_ONLY || isAdmin
}

export function isGrammarDestination(href: string | null | undefined): boolean {
  return Boolean(href && /^\/grammar(?:[/?#]|$)/.test(href))
}
