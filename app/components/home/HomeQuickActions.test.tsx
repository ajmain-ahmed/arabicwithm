import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const home = vi.hoisted(() => ({ isAdmin: false, loading: false, user: { id: 'user-id', user_metadata: {} } as { id: string; user_metadata: Record<string, unknown> } | null }))
vi.mock('@/app/AuthContext',()=>({useAuth:()=>({user:home.user,session:null,loading:home.loading})}))
vi.mock('@/app/components/ThemeProvider',()=>({useColorMode:()=>({mode:'light',toggleColorMode:vi.fn()})}))
vi.mock('@/app/lib/useAccountAccess',()=>({useAccountAccess:()=>({isAdmin:home.isAdmin})}))
vi.mock('@/app/lib/useGrammarAvailability',()=>({useGrammarAvailability:()=>home.isAdmin}))
// Navigation tests exercise destinations rather than decorative icon rendering.
vi.mock('@mui/icons-material', () => {
  const Icon = () => <svg aria-hidden="true" />
  return { DiamondOutlined: Icon, AccessTimeRounded: Icon, AdminPanelSettings: Icon, DarkModeOutlined: Icon, LightModeOutlined: Icon, MenuOutlined: Icon, Person: Icon, BookOutlined: Icon, EmailSharp: Icon, ExploreOutlined: Icon, HomeOutlined: Icon, LogoutSharp: Icon, Movie: Icon, PsychologyOutlined: Icon, RateReviewOutlined: Icon, VolunteerActivismRounded: Icon, AccountCircleOutlined: Icon, Close: Icon, Home: Icon, MenuBook: Icon, Menu: Icon, ArrowForward: Icon, AutoStories: Icon, CalendarMonthRounded: Icon, CheckCircleRounded: Icon, Headphones: Icon, LocalFireDepartmentRounded: Icon, MilitaryTechRounded: Icon, SettingsOutlined: Icon, GridOnRounded: Icon, BookmarkRounded: Icon, AccountTreeOutlined: Icon, SearchOutlined: Icon, OndemandVideo: Icon, QrCodeScanner: Icon, Apple: Icon, PlayArrow: Icon }
})
vi.mock('next/link',()=>({default:({href,children,...props}:{href:string;children:React.ReactNode;prefetch?:boolean})=>{delete props.prefetch;return <a href={href} {...props}>{children}</a>}}))
// Spotlight playback is covered separately; navigation tests need no router/server actions.
vi.mock('./HomeForYouSpotlight',()=>({default:()=>null}))
vi.mock('@/app/actions/activity',()=>({fetchLearningActivity:vi.fn()}))
vi.mock('@/app/actions/premium',()=>({fetchPremiumStatus:vi.fn()}))
vi.mock('@/app/actions/profiles',()=>({fetchMyDisplayName:vi.fn(()=>Promise.resolve(null)),updateProfile:vi.fn(),checkUsernameAvailability:vi.fn()}))
vi.mock('@/app/components/PremiumPrompt',()=>({default:()=>null}))
vi.mock('@/app/components/CheckoutFeedback',()=>({default:()=>null}))
import HomeQuickActions from './HomeQuickActions'
import HomeDashboard from './HomeDashboard'
it('keeps the public homepage visible during session recovery', () => {
  const previousUser = home.user
  home.user = null
  home.loading = true
  try {
    const html = renderToStaticMarkup(<HomeDashboard books={[]} newShows={[]} newEpisodes={[]}/>)
    expect(html).toContain('Learn Arabic through cartoons and books')
    expect(html).toContain('data-featured-hero')
    expect(html).toContain('Browse Shows')
    expect(html).not.toContain('data-home-hero')
  } finally {
    home.user = previousUser
    home.loading = false
  }
})
function links(html:string){const host=document.createElement('div');host.innerHTML=html;return Array.from(host.querySelectorAll('a'))}
describe('website Home shortcuts',()=>{
  it('keeps learning shortcuts to the bookmark and profile only',()=>{
    const learning = links(renderToStaticMarkup(<HomeQuickActions bookmarkHref="/books/book/chapter" bookmarkLabel="Continue reading"/>))
    expect(learning.map(link=>link.getAttribute('href'))).toEqual(['/books/book/chapter','/profile'])
    expect(learning.every(link=>link.className===learning[0].className)).toBe(true)
  })
})

it('renders the same mobile Quick Actions for guests and signed-in users without an Admin entry',()=>{
  const previousUser=home.user
  try {
    for(const signedIn of [false,true])for(const isAdmin of [true,false]){
      home.isAdmin=isAdmin
      home.user=signedIn?{id:'user-id',user_metadata:{}}:null
      const host=document.createElement('div')
      host.innerHTML=renderToStaticMarkup(<HomeDashboard books={[]} newShows={[]} newEpisodes={[]}/>)
      expect(host.querySelectorAll('nav[aria-label="Quick Actions"]')).toHaveLength(1)
      expect(Array.from(host.querySelectorAll('[data-mobile-home-actions] a')).map(link=>link.textContent)).toEqual(['Memory','Word Search','Explore','Watch'])
      expect(Array.from(host.querySelectorAll('[data-mobile-home-actions] a')).map(link=>link.getAttribute('href'))).toEqual(['/memory','/word-search','/explore?view=foryou','/cartoons'])
      expect(host.querySelectorAll('a[href="/admin/users"]')).toHaveLength(0)
      expect(host.querySelector('[data-home-membership]')).toBeNull()
      expect(host.textContent).not.toMatch(/AWM\+|AWM Plus/)
    }
  } finally { home.user=previousUser;home.isAdmin=false }
})
