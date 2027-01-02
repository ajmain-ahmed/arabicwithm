import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { boundedFetch, withDataDeadline } from '@/app/lib/boundedFetch'
import { isLearnAvailable } from '@/app/lib/learnAvailability'

/** Refresh auth cookies before Server Components inspect the session. */
export async function proxy(request: NextRequest) {
  // vinext deliberately drops query parameters on external config redirects.
  // Our canonical host is the same website: retain its complete view/filter URL.
  const canonical = new URL(request.url)
  if (canonical.hostname === 'arabicwithm.com') {
    canonical.hostname = 'www.arabicwithm.com'
    canonical.protocol = 'https:'
    canonical.port = ''
    return NextResponse.redirect(canonical, 308)
  }
  let response = NextResponse.next({ request })
  // Public startup must reach the browser even when an existing session's
  // refresh/verification stalls. The browser restores it independently, and
  // Server Actions and protected routes still verify identity server-side.
  if ((request.method === 'GET' || request.method === 'HEAD') &&
      ['/', '/site.webmanifest', '/startup-recovery.js', '/startup-check', '/auth/google', '/auth/callback', '/auth/confirm'].includes(request.nextUrl.pathname)) return response
  const featuredAdmin = request.nextUrl.pathname === '/admin/featured' || request.nextUrl.pathname.startsWith('/admin/featured/')
  // Deny Learn before React streams a redirect. Keep its page/layout checks as
  // the final gate, including during transient identity/role service outages.
  const learnAdmin = !isLearnAvailable(false) && (request.nextUrl.pathname === '/learn' || request.nextUrl.pathname.startsWith('/learn/'))
  const protectedAdmin = featuredAdmin || learnAdmin
  const denyAdmin = () => {
    const redirect = NextResponse.redirect(new URL('/', request.url))
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie)
    return redirect
  }
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  // No Supabase auth cookie → no session to refresh or verify. Skipping the
  // remote getUser() saves an Auth API round trip on every anonymous request
  // (the vast majority of traffic). Cookie names follow @supabase/ssr's
  // `sb-<ref>-auth-token` / `-refresh-token` convention, with `.N` chunk suffixes.
  const hasAuthCookie = request.cookies
    .getAll()
    .some(({ name }) => name.startsWith('sb-') && (name.includes('-auth-token') || name.includes('-refresh-token')))
  if (!url || !key || !hasAuthCookie) return protectedAdmin ? denyAdmin() : response
  const client = createServerClient(url, key, {
    global: { fetch: boundedFetch },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies) {
        for (const cookie of cookies) request.cookies.set(cookie.name, cookie.value)
        response = NextResponse.next({ request })
        for (const cookie of cookies) response.cookies.set(cookie.name, cookie.value, cookie.options)
      },
    },
  })
  // getUser verifies the session remotely; never authorize from an unverified cookie.
  try {
    const { data, error } = await withDataDeadline(8000, () => client.auth.getUser())
    // Read only this verified user's role through the existing own_role RLS
    // policy and ordinary session client; no elevated key enters the proxy.
    if (protectedAdmin) {
      if(error&&!['Auth session missing!'].includes(error.message)&&![400,401,403].includes(error.status??0)){console.error('[proxy] Auth verification unavailable:',error);return response}
      if (error || !data.user) return denyAdmin()
      const role = await client.from('account_roles').select('role').eq('user_id', data.user.id).maybeSingle()
      if(role.error){console.error('[proxy] Role verification unavailable:',role.error);return response}
      if(role.data?.role !== 'admin')return denyAdmin()
    }
  } catch (error) {
    // Public routes remain available during Auth outages. Protected pages and
    // actions still verify identity with their own server-side guards.
    console.error('[proxy] Unable to refresh session:', error instanceof Error ? error.message : 'Auth unavailable')
    // The Admin layout still verifies identity and role. Outages must reach its error boundary, not impersonate a denial.
  }
  return response
}
export const config = {
  matcher: ['/((?!_next/static|_next/image|api/billing/webhook|api/covers|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|woff2?|ttf|mp4)$).*)'],
}
