// @vitest-environment node
import {it,expect,vi} from 'vitest'
import {audiobookHandler,type AudioStore} from '@/supabase/functions/audiobook-library/handler'
import {canAccessBookMedia} from '@/supabase/functions/_shared/bookAccess'
const chapter='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
function fixture(signedIn=true,published=true){
 const play=vi.fn(async()=>({sourceType:'supabase_storage' as const,url:'https://example.com/signed',expiresIn:900,positionSeconds:0}))
 const progress=vi.fn(async()=>{})
 const store:AudioStore={authenticate:async()=>signedIn?'verified-user':null,released:async()=>published,canListen:async()=>canAccessBookMedia(signedIn,false,false,published),availability:async()=>[],play,progress}
 const request=(action='play')=>new Request('https://example.com/audio',{method:'POST',headers:{authorization:'Bearer verified','Content-Type':'application/json'},body:JSON.stringify({action,chapterId:chapter,language:'ar',userId:'attacker-chosen-id',positionSeconds:2,completed:false})})
 return {handle:audiobookHandler(store),request,play,progress}
}
it('signs released audio for ordinary accounts with no paid entitlement',async()=>{
 const f=fixture();expect((await f.handle(f.request())).status).toBe(200)
 expect(f.play).toHaveBeenCalledWith(chapter,'ar','verified-user')
})
it('does not sign audio for a visitor or unpublished chapter',async()=>{
 for(const [signedIn,published,status] of [[false,true,401],[true,false,404]] as const){
  const f=fixture(signedIn,published);expect((await f.handle(f.request())).status).toBe(status);expect(f.play).not.toHaveBeenCalled()
 }
})
it('derives progress ownership from the verified token, never the request body',async()=>{
 const f=fixture();expect((await f.handle(f.request('progress'))).status).toBe(200)
 expect(f.progress).toHaveBeenCalledWith(chapter,'ar','verified-user',2,false)
})
