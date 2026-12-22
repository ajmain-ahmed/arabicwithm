export const NAV_ITEMS = ['Home', 'Explore', 'Watch', 'Read', 'Learn'] as const
export const WATCH_ROUTE = '/cartoons'

// Main navigation always enters For You; /explore remains the standard feed's direct URL.
export const NAV_ROUTES: Record<(typeof NAV_ITEMS)[number], string> = {
  Home: '/', Explore: '/explore?view=foryou', Watch: WATCH_ROUTE, Read: '/books', Learn: '/learn',
}

/* Destinations inside the Learn dropdown. */
export const LEARN_ITEMS = [
  { label: 'Memory', description: 'Build and review your saved vocabulary.', route: '/memory' },
  { label: 'Grammar', description: 'Practise Naḥw and Ṣarf.', route: '/grammar' },
  { label: 'Word Search', description: 'Find Arabic words in transcript puzzles.', route: '/word-search' },
  { label: 'Import Video', description: 'Generate private AI transcripts from public YouTube videos.', route: '/imports' },
] as const

/** Use the current identity instead of an authentication-dependent alias. */
export function profileRoute(userId: string): string {
  return `/profile/${encodeURIComponent(userId)}`
}
