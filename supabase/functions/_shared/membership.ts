/** Product switch shared by the website and Edge Functions. Never grants roles
 * or publication access. Restore only alongside the reviewed database policy. */
export const MEMBERSHIP_ENABLED: boolean = false

export function learningAccess(signedIn: boolean, premium: boolean): boolean {
  return signedIn && (!MEMBERSHIP_ENABLED || premium)
}
