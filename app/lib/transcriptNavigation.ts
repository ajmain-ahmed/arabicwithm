export type TranscriptOrigin = 'admin' | 'search' | 'explore' | 'imports'
export function transcriptOrigin(value?: string): TranscriptOrigin {
  return value === 'admin' || value === 'explore' || value === 'imports' ? value : 'search'
}
export function transcriptReturn(origin: TranscriptOrigin): { href: string; label: string } {
  if (origin === 'admin') return { href: '/admin/transcripts', label: 'Back to Transcripts' }
  if (origin === 'imports') return { href: '/imports', label: 'Back to My Imports' }
  return { href: '/explore', label: 'Back to Explore' }
}
export function transcriptTime(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000)
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
}
