import {test,expect} from '@playwright/test'
import {fixtureAccount,type FixtureRole} from './helpers/fixture-account'
import {installYouTubeFixture} from './helpers/youtube'
import {CEFR_PALETTE,parseCefrLevel} from '../app/lib/cefr'
test('CEFR colours stay readable in light and dark themes',async({page,request})=>{
 await request.post('https://localhost:4347/fixture/spotlight');await installYouTubeFixture(page)
 for(const width of [390,1440])for(const mode of ['light','dark']){
  await page.setViewportSize({width,height:1000})
  await page.addInitScript(mode=>localStorage.setItem('awm-color-mode',mode),mode)
  await page.goto('/')
  await expect(page.locator('[data-cefr-level="A1"]:visible').first()).toHaveCSS('background-color','rgb(200, 230, 201)')
  await expect(page.locator('[data-cefr-level="A1"]:visible').first()).toHaveCSS('color','rgb(49, 91, 59)')
  await expect(page.locator('[data-home-membership]')).toHaveCount(0)
 }
})
for(const role of ['guest','free','plus','admin'] as FixtureRole[])for(const width of [390,1440])test(`${role} free access, branding and security at ${width}`,async({page,context,request})=>{
 await fixtureAccount(context,role);await installYouTubeFixture(page)
 await request.post('https://localhost:4347/fixture/spotlight')
 await page.setViewportSize({width,height:1000})
 for(const locale of ['en','ar']){
  await context.addCookies([{name:'awm-website-locale',value:locale,domain:'127.0.0.1',path:'/'}])
  await page.addInitScript(locale=>localStorage.setItem('awm-website-locale',locale),locale)
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang',locale)
  await expect(page.locator('html')).toHaveAttribute('data-awm-hydrated','true')
  await expect(page.locator('[data-premium-upgrade],[data-member-brand-plus]')).toHaveCount(0)
  await expect(page.locator('[data-home-membership]')).toHaveCount(0)
  const badges=await page.locator('[data-cefr-level]:visible').evaluateAll(nodes=>nodes.map(node=>({level:node.getAttribute('data-cefr-level'),background:getComputedStyle(node).backgroundColor,color:getComputedStyle(node).color})))
  expect(badges.length).toBeGreaterThan(0)
  for(const badge of badges){const level=parseCefrLevel(badge.level);if(!level)continue;const palette=CEFR_PALETTE[level];const rgb=palette.background.slice(1).match(/../g)!.map(x=>parseInt(x,16));const foreground=palette.foreground==='#fff'?[255,255,255]:palette.foreground.slice(1).match(/../g)!.map(x=>parseInt(x,16));expect(badge.background).toBe(`rgb(${rgb.join(', ')})`);expect(badge.color).toBe(`rgb(${foreground.join(', ')})`)}
  expect(await page.locator('body').innerText()).not.toMatch(/AWM\+|AWM Plus|ArabicWithM Plus/)
  await page.goto('/explore?view=foryou')
  await expect(page.locator('[data-for-you-source] iframe')).toBeVisible()
  await expect(page.locator('[data-guest-for-you-exhausted]')).toHaveCount(0)
  if(role!=='guest'){
   const ids={free:'11111111-1111-4111-8111-111111111111',plus:'22222222-2222-4222-8222-222222222222',admin:'44444444-4444-4444-8444-444444444444',editor:'33333333-3333-4333-8333-333333333333'}
   await page.goto(`/profile/${ids[role]}?tab=awm`)
   await expect(page.locator('nav[aria-label],.pv-mobile-tab').filter({hasText:'AWM+'})).toHaveCount(0)
   expect(await page.locator('body').innerText()).not.toMatch(/AWM\+|AWM Plus|ArabicWithM Plus/)
  }
  const grammar=await page.request.get('/api/learn/grammar?mode=word_type&seed=free-policy')
  expect(grammar.status()).toBe(role==='admin'?200:403)
  await page.goto('/admin/users')
  if(role==='admin')await expect(page).toHaveURL(/\/admin\/users/)
  else await expect(page).not.toHaveURL(/\/admin(?:\/|$)/)
 }
})
