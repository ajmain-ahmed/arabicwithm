import {test,expect} from '@playwright/test'
import {mkdir} from 'node:fs/promises'
const backend='https://localhost:4310'
for(const width of [390,1440])test(`compact import and bulk group moves at ${width}`,async({page,context,request},info)=>{
 await request.post(`${backend}/fixture/reset-overhaul`);await request.post(`${backend}/fixture/standalone-transcripts`)
 const id='44444444-4444-4444-8444-444444444444',expires=Math.floor(Date.now()/1000)+3600,encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url'),user={id,aud:'authenticated',role:'authenticated',email:'admin@fixture.example',app_metadata:{},user_metadata:{}},token=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:id,exp:expires,role:'authenticated'})}.fixture-signature`
 await context.addCookies([{name:'sb-localhost-auth-token',value:`base64-${encode({access_token:token,refresh_token:'fixture-refresh',expires_at:expires,expires_in:3600,token_type:'bearer',user})}`,domain:'127.0.0.1',path:'/'}])
 const target=await(await request.post(`${backend}/rest/v1/rpc/admin_manage_transcript_group`,{data:{p_actor:id,p_name:'Naruto'}})).json()
 const before=await(await request.get(`${backend}/rest/v1/youtube_transcripts`)).json()
 await page.setViewportSize({width,height:1000});await page.goto('/admin/transcripts')
 await page.locator('html[data-awm-hydrated="true"]').waitFor()
 await expect(page.getByText('For You Eligibility Diagnostics',{exact:true})).toHaveCount(0)
 await page.getByRole('button',{name:'Add Transcript',exact:true}).first().click()
 const form=page.getByRole('dialog');await expect(form).toBeVisible();await expect(form.getByLabel('Original Audio Language')).toHaveCount(0)
 await expect(form.getByRole('checkbox',{name:'Publish to For You',exact:true})).toBeChecked();await expect(form.getByRole('checkbox',{name:'Publish to searchable library',exact:true})).toBeChecked()
 await form.getByRole('checkbox',{name:'Publish to For You',exact:true}).uncheck();await expect(form.getByRole('checkbox',{name:'Publish to searchable library',exact:true})).toBeChecked()
 await mkdir('docs/validation/transcript-cleanup',{recursive:true});await form.screenshot({path:`docs/validation/transcript-cleanup/manual-${info.project.name}-${width}.png`})
 await form.getByRole('button',{name:'Cancel',exact:true}).click()
 await page.getByRole('button',{name:'Manage Groups',exact:true}).click();const manager=page.getByRole('dialog')
 await manager.getByRole('button',{name:'Select All',exact:true}).click();await expect(manager.getByText(/\d+ selected/)).not.toHaveText('0 selected')
 await manager.getByRole('button',{name:'Clear Selection',exact:true}).click();await expect(manager.getByText('0 selected',{exact:true})).toBeVisible()
 await manager.getByRole('button',{name:'Select All',exact:true}).click();await manager.getByRole('button',{name:'Move to Group',exact:true}).click();await manager.getByLabel('Destination group').selectOption(target)
 await manager.screenshot({path:`docs/validation/transcript-cleanup/groups-${info.project.name}-${width}.png`})
 await manager.getByRole('button',{name:/Confirm move/}).click();await expect(manager.getByText(/videos successfully moved to Naruto/)).toBeVisible()
 expect(await(await request.get(`${backend}/rest/v1/youtube_transcripts`)).json()).toEqual(before)
 await manager.getByLabel('Source group').selectOption(target);await expect(manager.getByRole('checkbox').first()).toBeVisible()
})
