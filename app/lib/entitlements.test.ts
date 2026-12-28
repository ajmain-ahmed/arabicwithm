import { describe, expect, it , vi} from 'vitest'
import { canAccessBookChapter, getRemainingFreeMemoryCards, hasPremium, hasPremiumAccess, platformDate, resolveEntitlements } from './entitlements'
describe('central access policy', () => {
  it('allows every signed-in account to read and blocks guests', () => {
    expect(canAccessBookChapter(false)).toBe(false)
    expect(canAccessBookChapter(true)).toBe(true)
  })
  it('defines one guest, free, and premium entitlement matrix', () => {
    expect(resolveEntitlements(false, false)).toMatchObject({ tier: 'guest', canReadBooks: false, canDownloadBooks: false, canUseAudiobooks: false, memoryDailyLimit: 1 })
    expect(resolveEntitlements(true, false)).toMatchObject({ tier: 'free', canReadBooks: true, canDownloadBooks: false, canUseAudiobooks: false, memoryDailyLimit: 1 })
    expect(resolveEntitlements(true, true)).toMatchObject({ tier: 'premium', canReadBooks: true, canDownloadBooks: true, canUseAudiobooks: true, memoryDailyLimit: null })
  })
  it('uses paid status and expiry, including cancellation at period end', () => {
    const now = new Date('2026-09-09T00:00:00Z')
    expect(hasPremium({ status: 'active', current_period_end: '2026-10-01' }, now)).toBe(true)
    expect(hasPremium({ status: 'trialing', current_period_end: '2026-10-01' }, now)).toBe(true)
    /* Grace: a failed renewal (past_due/unpaid) keeps access until the paid
       period ends while Stripe retries the payment. */
    expect(hasPremium({ status: 'past_due', current_period_end: '2026-10-01' }, now)).toBe(true)
    expect(hasPremium({ status: 'unpaid', current_period_end: '2026-10-01' }, now)).toBe(true)
    expect(hasPremium({ status: 'past_due', current_period_end: '2026-09-08' }, now)).toBe(false)
    for (const status of ['incomplete', 'canceled', 'expired']) expect(hasPremium({ status, current_period_end: '2026-10-01' }, now)).toBe(false)
    expect(hasPremium({ status: 'active', current_period_end: '2026-09-08' }, now)).toBe(false)
    expect(hasPremium(null, now)).toBe(false)
  })
  it('grants every admin effective premium access without changing normal subscription rules', () => {
    const now = new Date('2026-09-09T00:00:00Z')
    expect(hasPremiumAccess(true, null, now)).toBe(true)
    expect(hasPremiumAccess(true, { status: 'expired', current_period_end: '2026-09-08' }, now)).toBe(true)
    expect(hasPremiumAccess(false, null, now)).toBe(false)
    expect(hasPremiumAccess(false, { status: 'active', current_period_end: '2026-10-01' }, now)).toBe(true)
  })
  it('shares a daily allowance and London calendar boundaries, including DST', () => {
    expect(getRemainingFreeMemoryCards(8)).toBe(22)
    expect(getRemainingFreeMemoryCards(30)).toBe(0)
    expect(getRemainingFreeMemoryCards(34)).toBe(0)
    expect(platformDate(new Date('2026-09-09T23:01:00Z'))).toBe('2026-09-10')
    expect(platformDate(new Date('2026-12-09T23:01:00Z'))).toBe('2026-12-09')
  })
})

it('resolves independent editorial and Premium capabilities, with Admin inheritance',()=>{
 expect(resolveEntitlements(true,false,'editor')).toMatchObject({isEditor:true,isAdmin:false,isPremium:false,canUseAudiobooks:false})
 expect(resolveEntitlements(true,true,'editor')).toMatchObject({isEditor:true,isAdmin:false,isPremium:true})
 expect(resolveEntitlements(true,true,'user')).toMatchObject({isEditor:false,isAdmin:false,isPremium:true})
 expect(resolveEntitlements(true,false,'admin')).toMatchObject({isEditor:true,isAdmin:true,isPremium:true,memoryDailyLimit:null})
 expect(resolveEntitlements(false,true,'admin')).toMatchObject({isEditor:false,isAdmin:false,isPremium:false})
})

it('keeps paid product access separate from Editor and Admin roles',()=>{
 expect(resolveEntitlements(true,false,'user')).toMatchObject({canReadBooks:true,canWatchVideos:true,canUseAudiobooks:false,memoryDailyLimit:1,forYouDailyMs:900000,isEditor:false,isAdmin:false})
 expect(resolveEntitlements(true,true,'user')).toMatchObject({canUseAudiobooks:true,memoryDailyLimit:null,forYouDailyMs:null,isEditor:false,isAdmin:false})
 expect(resolveEntitlements(true,false,'editor')).toMatchObject({canEditContent:true,canAdminister:false,canReadBooks:true,canUseAudiobooks:false,forYouDailyMs:900000})
 expect(resolveEntitlements(true,false,'admin')).toMatchObject({canUseAudiobooks:true,memoryDailyLimit:null,forYouDailyMs:null,canAdminister:true})
})

// Keep exercising the preserved membership mode; free access has its own matrix.
vi.mock('@/supabase/functions/_shared/membership',()=>({MEMBERSHIP_ENABLED:true,learningAccess:(signedIn:boolean,premium:boolean)=>signedIn&&premium}))
