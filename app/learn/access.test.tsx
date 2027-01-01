import {beforeEach,expect,it,vi} from 'vitest'
const state=vi.hoisted(()=>({admin:false}))
vi.mock('@/app/actions/auth',()=>({isAdminUser:vi.fn(async()=>state.admin)}))
vi.mock('next/navigation',()=>({redirect:vi.fn(()=>{throw Error('redirect-home')})}))
vi.mock('./PracticeLaunchers',()=>({default:()=>null}))
import Page from './page'
import Layout from './layout'
beforeEach(()=>{state.admin=false})
it('denies both direct page and nested layout reads to non-admins',async()=>{
 await expect(Page()).rejects.toThrow('redirect-home')
 await expect(Layout({children:'private'})).rejects.toThrow('redirect-home')
})
it('preserves the Admin page and its child routes',async()=>{
 state.admin=true;expect(await Page()).toBeTruthy();expect(await Layout({children:'private'})).toBe('private')
})
