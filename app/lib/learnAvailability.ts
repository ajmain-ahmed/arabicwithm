/** Reversible release switch; authorization always uses the verified server role. */
export const LEARN_ADMIN_ONLY: boolean = true
export const isLearnAvailable = (admin: boolean) => !LEARN_ADMIN_ONLY || admin
