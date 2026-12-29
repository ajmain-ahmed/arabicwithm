import {describe,it,expect} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {resolveEntitlements,resolveBookEntitlements,hasPremium} from './entitlements'
import {MEMBERSHIP_ENABLED} from '@/supabase/functions/_shared/membership'
import PremiumPrompt from '@/app/components/PremiumPrompt'
import MemberBrandPlus from '@/app/components/MemberBrandPlus'
import UpgradeButton from '@/app/components/UpgradeButton'
import AwmPromoSection from '@/app/components/home/AwmPromoSection'
import {startPremiumCheckout,managePremium} from '@/app/actions/premium'
import TermsOfServicePage from '@/app/terms/page'
import PrivacyPolicyPage from '@/app/privacy/page'

describe('free learning mode',()=>{
 it.each([false,true])('grants ordinary signed-in learners media access with historical premium=%s',premium=>{
  const access=resolveEntitlements(true,premium,'user')
  expect(access).toMatchObject({canDownloadBooks:true,canUseAudiobooks:true,canReadBooks:true,canImportVideos:true,memoryDailyLimit:null,forYouDailyMs:null,isAdmin:false,isEditor:false,canAdminister:false,canEditContent:false})
  expect(access.isPremium).toBe(premium)
  expect(resolveBookEntitlements(access,{is_completed:true})).toMatchObject({canUseAudiobooks:true,canDownloadBooks:true})
  expect(resolveBookEntitlements(access,{is_completed:false})).toMatchObject({canReadBooks:false,canUseAudiobooks:false,canDownloadBooks:false})
 })
 it('keeps authentication and roles independent from free access',()=>{
  expect(MEMBERSHIP_ENABLED).toBe(false)
  expect(resolveEntitlements(false,true,'admin')).toMatchObject({canReadBooks:false,canUseAudiobooks:false,canDownloadBooks:false,isAdmin:false,canAdminister:false})
  expect(resolveEntitlements(true,false,'admin')).toMatchObject({isAdmin:true,canAdminister:true})
  expect(resolveEntitlements(true,false,'editor')).toMatchObject({canEditContent:true,canAdminister:false})
  expect(hasPremium(null)).toBe(false)
 })
 it('renders no upgrade, promotional, billing or Plus wordmark UI',()=>{
  expect(renderToStaticMarkup(<><PremiumPrompt open onClose={()=>{}}/><MemberBrandPlus/><UpgradeButton/><AwmPromoSection/></>)).toBe('')
 })
 it('blocks new checkout and billing portals before calling Stripe',async()=>{
  await expect(startPremiumCheckout()).rejects.toThrow('Paid subscriptions are currently unavailable.')
  await expect(managePremium()).rejects.toThrow('Billing is currently unavailable.')
 })
 it('keeps subscription messaging out of the free-platform terms while retaining support rights',()=>{
  const html=renderToStaticMarkup(<TermsOfServicePage/>)
  expect(html).not.toMatch(/AWM\+|AWM Plus|subscription|renewal|billing settings|upgrade/i)
  expect(html).toContain('7. Support contributions')
  expect(html).toContain('optional, one-time payments')
  expect(html).toContain('statutory consumer rights')
  const privacy=renderToStaticMarkup(<PrivacyPolicyPage/>)
  expect(privacy).not.toMatch(/AWM\+|AWM Plus|subscription|renewal|upgrade/i)
  expect(privacy).toContain('retain historical payment records')
 })
})
