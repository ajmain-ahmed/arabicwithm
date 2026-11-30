import type { BrowserContext } from '@playwright/test'

export type FixtureRole = 'guest' | 'free' | 'plus' | 'editor' | 'admin'
export async function fixtureAccount(context: BrowserContext, role: FixtureRole, variant?: 'desktop') {
  if (process.env.AWM_LEARN_BASE_URL) throw new Error('Synthetic accounts are local-fixture only')
  if (role === 'guest') return
  const ids = { free: '11111111-1111-4111-8111-111111111111', plus: '22222222-2222-4222-8222-222222222222', editor: '33333333-3333-4333-8333-333333333333', admin: '44444444-4444-4444-8444-444444444444' }
  const id = role === 'admin' && variant === 'desktop' ? '55555555-5555-4555-8555-555555555555' : ids[role]
  const exp = Math.floor(Date.now() / 1000) + 3600
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  // Deliberately untrusted metadata must not grant an ordinary account Admin access.
  const user = { id, aud: 'authenticated', role: 'authenticated', email: `${role}@fixture.example`, app_metadata: { provider: 'email' }, user_metadata: { role: 'admin', is_admin: true } }
  const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', exp, role: 'authenticated' })}.fixture-signature`
  await context.addCookies([{ name: 'sb-localhost-auth-token', value: `base64-${encode({ user, access_token, expires_at: exp, expires_in: 3600, refresh_token: 'fixture-refresh', token_type: 'bearer' })}`, domain: '127.0.0.1', path: '/', sameSite: 'Lax' }])
}
