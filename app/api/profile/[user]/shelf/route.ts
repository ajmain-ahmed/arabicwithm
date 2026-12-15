import { fetchProfileReadingShelf } from '@/app/actions/profiles'
import { withDataDeadline } from '@/app/lib/boundedFetch'

export async function GET(_request: Request, { params }: { params: Promise<{ user: string }> }) {
  const started = performance.now()
  try {
    const shelf = await withDataDeadline(6000, async () => fetchProfileReadingShelf((await params).user))
    console.info('[profile] reading shelf loaded', { durationMs: Math.round(performance.now() - started), count: shelf.length })
    return Response.json(shelf, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('[profile] reading shelf failed', { durationMs: Math.round(performance.now() - started), error })
    return Response.json({ error: 'Reading shelf unavailable' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } })
  }
}
