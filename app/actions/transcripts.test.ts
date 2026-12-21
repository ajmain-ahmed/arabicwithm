import {beforeEach,describe,it,expect,vi} from 'vitest'
import {bulkMoveAdminTranscripts,manageAdminTranscriptGroup} from './transcripts'
const mocks=vi.hoisted(()=>({guard:vi.fn(),access:vi.fn(),rpc:vi.fn(),from:vi.fn(),revalidate:vi.fn(),duration:vi.fn(),groupTree:vi.fn()}))
vi.mock('@/app/lib/forYouGroups',()=>({loadTranscriptGroupTree:mocks.groupTree}))
vi.mock('@/app/actions/auth',()=>({guardAdmin:mocks.guard,getAuthenticatedAccess:mocks.access}))
vi.mock('@/app/lib/supabase',()=>{let state={importId:'99999999-9999-4999-8999-999999999999',id:'saved',expected:1,committed:0,tokens:0,completed:false,enrichment:'unavailable'};return {serviceClient:{rpc:async(name:string,args:unknown)=>{
 const result=await mocks.rpc(name,args);if(result?.error)return result
 if(name==='admin_list_manual_drafts'&&!result?.data?.count)return {...result,data:{rows:[],total:0,count:0}}
 if(name==='website_begin_manual_import'){const input=args as {p_raw:{content:unknown[]}};state={...state,id:typeof result?.data==='string'?result.data:result.data?.id??'saved',enrichment:result.data?.enrichment??'unavailable',expected:input.p_raw.content.length,committed:0,completed:false};return {...result,data:state}}
 if(name==='admin_append_manual_import'){state={...state,committed:Math.min(state.expected,state.committed+100)};return {...result,data:state}}
 if(name==='website_finish_manual_import'){state={...state,completed:true};return {...result,data:state}}
 if(!result?.error&&typeof result?.data==='string'&&name==='website_save_manual_source')return {...result,data:{updatedAt:result.data,enrichment:'unavailable'}};return result
 },from:mocks.from}}})
vi.mock('@/app/lib/youtubeVideoDuration',()=>({getYouTubeVideoDuration:mocks.duration}))
vi.mock('next/cache',()=>({revalidatePath:mocks.revalidate}))
import {saveAdminGeneratedTranscript,saveAdminTranscriptSourceLanguage,retryAdminGeminiEnrichment,previewAdminTranscript,addAdminYouTubeTranscript,importAdminManualTranscript,importAdminManualTranscriptResult,validateAdminManualTranscript,listAdminTranscripts,searchTranscriptWord,loadPublicTranscript,loadUserTranscript,generateAdminTranscript,deleteAdminTranscript,loadAdminTranscript,downloadAdminTranscriptJson,saveAdminTranscriptJson,moveAdminTranscriptGroup,saveAdminManualDraft,loadAdminManualDraft,deleteAdminManualDraft} from './transcripts'
beforeEach(()=>{vi.resetAllMocks();mocks.groupTree.mockResolvedValue([]);mocks.duration.mockResolvedValue(null);mocks.guard.mockResolvedValue(undefined);mocks.access.mockResolvedValue({admin:true,userId:'11111111-1111-4111-8111-111111111111'})})

describe('manual form drafts',()=>{
 it('denies bulk group moves before touching the database',async()=>{mocks.access.mockResolvedValue(null);expect(await bulkMoveAdminTranscripts({source:null,destination:null,items:[]})).toEqual({ok:false,error:'Administrators only.'});expect(mocks.rpc).not.toHaveBeenCalled()})
 it('passes only validated association/version data and a verified Admin to the atomic RPC',async()=>{mocks.rpc.mockResolvedValue({data:1,error:null});const items=[{id:'77777777-7777-4777-8777-777777777777',updated_at:'2026-12-15T12:00:00Z'}];expect(await bulkMoveAdminTranscripts({source:null,destination:'88888888-8888-4888-8888-888888888888',items})).toEqual({ok:true,count:1});expect(mocks.rpc).toHaveBeenCalledWith('admin_bulk_move_transcripts',expect.objectContaining({p_actor:'11111111-1111-4111-8111-111111111111',p_items:items}));expect(mocks.from).not.toHaveBeenCalled()})
 const id='77777777-7777-4777-8777-777777777777',updatedAt='2026-10-09T17:00:00Z'
 const payload={url:'unfinished URL',title:'  draft  ',channel:'',json:'  {broken JSON',searchable:true,explorePublished:true,duration:'unfinished',durationFormat:'minutes' as const,groupId:null}
 it('saves exact unfinished form contents with the trusted actor and no import RPC',async()=>{
  mocks.rpc.mockResolvedValue({data:{id,updatedAt},error:null})
  expect(await saveAdminManualDraft(id,payload)).toEqual({ok:true,id,updatedAt})
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('admin_save_manual_draft',{p_actor:'11111111-1111-4111-8111-111111111111',p_id:id,p_payload:{...payload,sourceLanguage:'ar'},p_version:null})
  expect(mocks.from).not.toHaveBeenCalled()
 })
 it('loads the original fields and protects drafts from stale saves/deletes',async()=>{
  mocks.rpc.mockResolvedValueOnce({data:{id,payload,updatedAt},error:null}).mockResolvedValue({data:null,error:{code:'P0001',message:'draft_conflict'}})
  expect(await loadAdminManualDraft(id)).toEqual({id,payload:{...payload,sourceLanguage:'ar'},updatedAt})
  expect(await saveAdminManualDraft(id,payload,updatedAt)).toMatchObject({ok:false,error:expect.stringContaining('changed in another tab')})
  expect(await deleteAdminManualDraft(id,updatedAt)).toMatchObject({ok:false,error:expect.stringContaining('changed in another tab')})
 })
 it('denies non-admin draft operations before database access',async()=>{
  mocks.access.mockResolvedValue({admin:false,userId:'other'})
  expect(await saveAdminManualDraft(id,payload)).toEqual({ok:false,error:'Administrators only.'})
  await expect(loadAdminManualDraft(id)).rejects.toThrow('Forbidden')
  expect(await deleteAdminManualDraft(id,updatedAt)).toEqual({ok:false,error:'Administrators only.'})
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
})

const startOnlyJson=JSON.stringify([{tokens:[{arabic:'\u0645\u0631\u062d\u0628\u0627',english:'hello'}],timestamp:'00:00',translation:'Hello'},{arabic:'\u0645\u0631\u062d\u0628\u0627',start_ms:630000}])
describe('permissive manual preflight',()=>{
 it.each(['ZBynl03Vp-w','https://youtu.be/ZBynl03Vp-w'])('accepts %s with unavailable enrichment and no fabricated final end',async url=>{
  mocks.rpc.mockResolvedValue({data:{id:'saved',enrichment:'unavailable'},error:null})
  const json=JSON.stringify([{text:'Hello 42%!',tokens:{malformed:true},timestamp:'00:01.234'}])
  expect(await validateAdminManualTranscript({url,json})).toMatchObject({ok:true,segments:1})
  expect(await importAdminManualTranscriptResult({url,title:'Title',json,searchable:true})).toEqual({ok:true,id:'saved',enrichment:'unavailable'})
  expect(mocks.rpc).toHaveBeenCalledWith('website_begin_manual_import',expect.objectContaining({p_raw:expect.objectContaining({_source_json:json,content:[expect.objectContaining({text:'Hello 42%!',offset:1234,duration:null,tokens:{malformed:true}})]}),p_duration:null}))
  expect(mocks.from).not.toHaveBeenCalled();expect(mocks.duration).not.toHaveBeenCalled()
 })
 it('respects explicit duration and rejects real structural errors without RPC writes',async()=>{
  expect(await validateAdminManualTranscript({url:'ZBynl03Vp-w',json:startOnlyJson,duration:'11',durationFormat:'minutes'})).toMatchObject({ok:true,durationSource:'manual'})
  expect(await validateAdminManualTranscript({url:'ZBynl03Vp-w',json:JSON.stringify([{text:'',start_ms:1000},{text:'Text',start_ms:0}])})).toMatchObject({ok:false,needsDuration:false,error:expect.stringContaining('timestamp-order')})
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('authorizes before touching the database',async()=>{mocks.access.mockResolvedValue({admin:false,userId:'other'});expect(await validateAdminManualTranscript({url:'ZBynl03Vp-w',json:startOnlyJson})).toMatchObject({ok:false,error:'Administrators only.'});expect(mocks.rpc).not.toHaveBeenCalled()})
})

describe('website transcript server boundaries',()=>{
 it('reports failed provenance marking and lets canonical reuse repair it on retry',async()=>{const lookup={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{id:'saved'},error:null})};mocks.from.mockReturnValue(lookup);mocks.rpc.mockResolvedValueOnce({data:null,error:{message:'unavailable'}}).mockResolvedValueOnce({data:'saved',error:null});await expect(addAdminYouTubeTranscript('Dgj9fQYbCZY')).rejects.toThrow('provenance');expect(await addAdminYouTubeTranscript('Dgj9fQYbCZY')).toBe('saved');expect(mocks.rpc).toHaveBeenCalledTimes(2);expect(mocks.rpc).not.toHaveBeenCalledWith('register_youtube_transcript',expect.anything())})

 it.each([true,false])('passes canonical bilingual JSON and explicit publication=%s through the existing import RPC',async searchable=>{mocks.rpc.mockResolvedValue({data:'saved',error:null});const content=[{text:'حياكم الله',offset:0,duration:5270,english:'Welcome'}];expect(await importAdminManualTranscriptResult({url:'https://youtu.be/Dgj9fQYbCZY',title:'Title',channel:'',json:JSON.stringify({content}),searchable})).toMatchObject({ok:true,id:'saved',enrichment:'unavailable'});expect(mocks.rpc).toHaveBeenCalledTimes(3);expect(mocks.rpc).toHaveBeenCalledWith('website_begin_manual_import',expect.objectContaining({p_searchable:searchable,p_raw:expect.objectContaining({provider:'manual',lang:'ar',content,_source_json:JSON.stringify({content})})}))})
 it('returns useful JSON validation without touching the database',async()=>{const result=await importAdminManualTranscriptResult({url:'https://youtu.be/Dgj9fQYbCZY',title:'Title',channel:'',json:'{',searchable:true});expect(result).toEqual({ok:false,error:expect.stringContaining('Invalid transcript JSON')});expect(mocks.rpc).not.toHaveBeenCalled()})
 it('fails closed when the manual library migration is unavailable instead of mixing Shows into the list',async()=>{
  mocks.rpc.mockResolvedValue({data:null,error:{code:'PGRST202',message:'RPC missing'}})
  await expect(listAdminTranscripts()).rejects.toThrow('Unable to load transcripts')
  expect(mocks.from).not.toHaveBeenCalled()
 })
 it('denies generation, deletion and draft viewing before database access',async()=>{mocks.access.mockResolvedValue({admin:false,userId:'other'});mocks.guard.mockRejectedValue(new Error('Forbidden'));expect(await generateAdminTranscript('https://youtu.be/Dgj9fQYbCZY')).toEqual({ok:false,error:'Administrators only.'});expect(await deleteAdminTranscript('11111111-1111-4111-8111-111111111111')).toEqual({ok:false,error:'Administrators only.'});await expect(loadAdminTranscript('11111111-1111-4111-8111-111111111111')).rejects.toThrow('Forbidden');expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.from).not.toHaveBeenCalled()})
 it('queues automatic bilingual generation and reports canonical duplicates',async()=>{const id='33333333-3333-4333-8333-333333333333';mocks.rpc.mockResolvedValue({data:{id,duplicate:true},error:null});expect(await generateAdminTranscript('https://youtu.be/Dgj9fQYbCZY?t=30')).toEqual({ok:true,id,duplicate:true});expect(mocks.rpc).toHaveBeenCalledWith('admin_generate_youtube_transcript',{p_actor:'11111111-1111-4111-8111-111111111111',p_youtube_id:'Dgj9fQYbCZY'})})
 it('validates generation URLs before queuing',async()=>{expect((await generateAdminTranscript('https://example.com/video')).ok).toBe(false);expect(mocks.rpc).not.toHaveBeenCalled()})
 it('deletes through the authorized cascade RPC and invalidates public entry points',async()=>{mocks.rpc.mockResolvedValue({data:true,error:null});const id='33333333-3333-4333-8333-333333333333';expect(await deleteAdminTranscript(id)).toEqual({ok:true});expect(mocks.rpc).toHaveBeenCalledWith('admin_delete_youtube_transcript',{p_actor:'11111111-1111-4111-8111-111111111111',p_id:id});expect(mocks.revalidate).toHaveBeenCalledWith('/explore')})
 it('accepts phrase searches through the shared search RPC',async()=>{mocks.rpc.mockResolvedValue({data:[],error:null});await searchTranscriptWord('not alone');expect(mocks.rpc).toHaveBeenCalledWith('search_transcript_word',expect.objectContaining({p_word:'not alone'}))})
 it('denies non-admin imports and lists before database access',async()=>{mocks.access.mockResolvedValue({admin:false,userId:'other'});mocks.guard.mockRejectedValue(new Error('Forbidden'));await expect(addAdminYouTubeTranscript('https://youtu.be/Dgj9fQYbCZY')).rejects.toThrow('Forbidden');await expect(importAdminManualTranscript({url:'https://youtu.be/Dgj9fQYbCZY',title:'Title',channel:'',arabic:'text',searchable:true})).rejects.toThrow('Forbidden');await expect(listAdminTranscripts()).rejects.toThrow('Forbidden');expect(mocks.from).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled()})
 it('reuses stored historical content without queuing or calling a provider',async()=>{const lookup={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{id:'saved'},error:null})};mocks.from.mockReturnValue(lookup);mocks.rpc.mockResolvedValue({data:'saved',error:null});expect(await addAdminYouTubeTranscript('https://youtu.be/Dgj9fQYbCZY')).toBe('saved');expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('admin_record_transcript_origin',{p_actor:'11111111-1111-4111-8111-111111111111',p_id:'saved'})})
 it('queues new URLs through the existing ingestion RPC and authenticated actor',async()=>{const lookup={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:null,error:null})};mocks.from.mockReturnValue(lookup);mocks.rpc.mockResolvedValue({data:'new',error:null});expect(await addAdminYouTubeTranscript('https://youtu.be/Dgj9fQYbCZY')).toBe('new');expect(mocks.rpc).toHaveBeenCalledWith('register_youtube_transcript',{p_user:'11111111-1111-4111-8111-111111111111',p_youtube_id:'Dgj9fQYbCZY'})})
 it('normalises timed manual content and publishes only on explicit intent',async()=>{mocks.rpc.mockResolvedValue({data:'manual',error:null});await importAdminManualTranscript({url:'https://youtu.be/Dgj9fQYbCZY',title:'Title',channel:'Source',arabic:'00:00:01,200 --> 00:00:03,700\nتعلم العربية',searchable:false});expect(mocks.rpc).toHaveBeenCalledWith('website_begin_manual_import',expect.objectContaining({p_searchable:false,p_raw:{provider:'manual',lang:'ar',source_language:'ar',content:[{text:'تعلم العربية',offset:1200,duration:2500}]}}))})
 it('uses one ranked search RPC with its compound rank/id cursor',async()=>{mocks.rpc.mockResolvedValue({data:[],error:null});await searchTranscriptWord('استطاع',99,2);expect(mocks.rpc).toHaveBeenCalledWith('search_transcript_word',{p_word:'استطاع',p_after:99,p_after_rank:2,p_limit:20})})
 it('does not expose unpublished canonical data through the public loader',async()=>{const lookup={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:null,error:null})};mocks.from.mockReturnValue(lookup);expect(await loadPublicTranscript('11111111-1111-4111-8111-111111111111')).toBeNull();expect(lookup.eq).toHaveBeenCalledWith('status','ready');expect(lookup.eq).toHaveBeenCalledWith('searchable',true);expect(mocks.from).toHaveBeenCalledTimes(1)})
})

it('requires a recognized YouTube URL or ID and a trimmed non-empty title before importing', async()=>{
  for(const input of [{url:'bad-id',title:'Title'},{url:'https://example.com/video',title:'Title'},{url:'https://youtu.be/Dgj9fQYbCZY',title:'   '}]){
    const result=await importAdminManualTranscriptResult({...input,json:'{"content":[]}',searchable:true})
    expect(result.ok).toBe(false)
  }
  expect(mocks.rpc).not.toHaveBeenCalled()
})
it('trims the title and supplies no duplicate source field for simple JSON imports',async()=>{
  mocks.rpc.mockResolvedValue({data:'saved',error:null})
  await importAdminManualTranscriptResult({url:'https://www.youtube.com/watch?v=Dgj9fQYbCZY',title:'  Video Title  ',json:JSON.stringify({content:[{text:'\u0645\u0631\u062d\u0628\u0627',offset:0,duration:5000,english:'Hello'}]}),searchable:true})
  expect(mocks.rpc).toHaveBeenCalledWith('website_begin_manual_import',expect.objectContaining({p_title:'Video Title',p_channel:'Unknown channel',p_youtube_id:'Dgj9fQYbCZY'}))
})
it('denies download before database access for non-admins',async()=>{
  mocks.guard.mockRejectedValue(new Error('Forbidden'))
  await expect(downloadAdminTranscriptJson('11111111-1111-4111-8111-111111111111')).rejects.toThrow('Forbidden')
  expect(mocks.from).not.toHaveBeenCalled()
})
it('downloads all pages rather than the viewer window, ordered numerically with portable fields',async()=>{
  const id='11111111-1111-4111-8111-111111111111'
  const videoQuery={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValueOnce({data:{title:'Full / Video'},error:null}).mockResolvedValueOnce({data:{id},error:null})}
  const first=Array.from({length:500},(_,position)=>({position,original_text:'\u0645\u0631\u062d\u0628\u0627',english_text:'Hello',start_seconds:position,end_seconds:position+1}))
  const segmentQuery={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),gt:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValueOnce({data:first,error:null}).mockResolvedValueOnce({data:[{...first[0],position:500,start_seconds:500,end_seconds:501}],error:null})}
  mocks.from.mockImplementation(table=>table==='youtube_transcripts'?videoQuery:table==='admin_manual_transcripts'?{select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{group_id:null},error:null})}:segmentQuery)
  const result=await downloadAdminTranscriptJson(id)
  expect(result.filename).toBe('Full_Video_transcript.json')
  const content=JSON.parse(result.json).content
  expect(content).toHaveLength(501)
  expect(content[500]).toEqual({text:'\u0645\u0631\u062d\u0628\u0627',english:'Hello',offset:500000,duration:1000})
  expect(segmentQuery.gt).toHaveBeenNthCalledWith(2,'position',499)
  expect(Object.keys(content[0])).toEqual(['text','offset','duration','english'])
})
it('does not return a partial download on pagination failure',async()=>{
  const video={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{title:'Video'},error:null})}
  const segments={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),gt:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:null,error:{message:'failed'}})}
  mocks.from.mockImplementation(table=>table==='youtube_transcripts'?video:table==='admin_manual_transcripts'?{select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{group_id:null},error:null})}:segments)
  await expect(downloadAdminTranscriptJson('11111111-1111-4111-8111-111111111111')).rejects.toThrow('complete transcript')
})
it('exports preserved lexical metadata with the current indexed translation',async()=>{
  const id='11111111-1111-4111-8111-111111111111',text='\u0645\u0631\u062d\u0628\u0627'
  const tokens=[{id:'word-1',arabic:text,gloss:'hello',start_ms:0,end_ms:900,cefr:'a1',pos:'interjection'}]
  const video={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValueOnce({data:{title:'Rich',raw_transcript:{content:[{text,offset:0,duration:1000,english:'Old translation',sentence_id:'sentence-1',tokens,paragraph:1}]}},error:null}).mockResolvedValueOnce({data:{id},error:null})}
  const segments={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),gt:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[{position:0,original_text:text,english_text:'Current translation',start_seconds:0,end_seconds:1}],error:null})}
  mocks.from.mockImplementation(table=>table==='youtube_transcripts'?video:table==='admin_manual_transcripts'?{select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{group_id:null},error:null})}:segments)
  const result=await downloadAdminTranscriptJson(id)
  expect(JSON.parse(result.json).content[0]).toEqual({text,offset:0,duration:1000,english:'Current translation',sentence_id:'sentence-1',tokens,paragraph:1})
})

describe('editing JSON safely',()=>{
 const id='11111111-1111-4111-8111-111111111111',updatedAt='2026-10-08T12:00:00Z'
 const input={json:JSON.stringify({sentences:[{arabic:'مرحبا',start_ms:1234,end_ms:4567,english:'Hello',tokens:[{ar:'مرحبا',plain:'مرحبا',gloss:'hello',start_ms:1234,end_ms:2234}]}]}),title:'Video',channel:'Channel',searchable:true,updatedAt}
 function stored(){const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),single:vi.fn().mockResolvedValue({data:{duration_seconds:10},error:null})};mocks.from.mockReturnValue(query)}
 it('uses the shared normaliser and one atomic RPC on the same ID',async()=>{
  stored();mocks.rpc.mockResolvedValue({data:updatedAt,error:null})
  const result=await saveAdminTranscriptJson(id,input);expect(result).toMatchObject({ok:true,updatedAt})
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
  expect(mocks.rpc).toHaveBeenCalledWith('website_save_manual_source',expect.objectContaining({p_id:id,p_updated_at:updatedAt,p_title:'Video',p_channel:'Channel',p_searchable:true,p_raw:expect.objectContaining({content:[expect.objectContaining({offset:1234,duration:3333,tokens:[expect.objectContaining({plain:'مرحبا',gloss:'hello',start_ms:1234})]})]})}))
  expect(mocks.revalidate.mock.calls.flat()).toEqual(expect.arrayContaining(['/explore',`/transcripts/${id}`]))
 })
 it('rejects syntax and multiple structural issues before any mutation',async()=>{
  stored()
  expect(await saveAdminTranscriptJson(id,{...input,json:'{broken'})).toMatchObject({ok:false,error:expect.stringContaining('Invalid transcript JSON')})
  const result=await saveAdminTranscriptJson(id,{...input,json:JSON.stringify({sentences:[{arabic:'مرحبا',end_ms:1000},{arabic:'مرحبا',start_ms:1000,end_ms:500}]})})
  expect(result).toMatchObject({ok:false,error:expect.stringContaining('Sentence 1')});if(!result.ok)expect(result.error).toContain('Sentence 2')
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('authorises before reading data',async()=>{
  mocks.access.mockResolvedValue({admin:false});expect(await saveAdminTranscriptJson(id,input)).toMatchObject({ok:false,error:'Administrators only.'})
  expect(mocks.from).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('returns useful concurrent-edit errors without changing editor data',async()=>{
  stored();mocks.rpc.mockResolvedValue({data:null,error:{message:'transcript_edit_conflict'}})
  expect(await saveAdminTranscriptJson(id,input)).toMatchObject({ok:false,error:expect.stringContaining('changed after you opened')})
 })
})

describe('admin transcript title search',()=>{
 it('uses server-wide search and pagination with a validated group filter',async()=>{
  mocks.rpc.mockResolvedValue({data:{rows:[{id:'match',title:'Arabic Lesson'}],total:41,groups:[],ungrouped:2},error:null})
  expect(await listAdminTranscripts(1,'  Lesson  ')).toMatchObject({rows:[{title:'Arabic Lesson'}],total:41})
  expect(mocks.rpc).toHaveBeenCalledWith('admin_list_manual_transcripts',expect.objectContaining({p_page:1,p_search:'Lesson',p_group:null,p_ungrouped:false}))
  await listAdminTranscripts(0,'قصة إبراهيم','ungrouped')
  expect(mocks.rpc).toHaveBeenCalledWith('admin_list_manual_transcripts',expect.objectContaining({p_search:'قصة إبراهيم',p_group:null,p_ungrouped:true}))
  await expect(listAdminTranscripts(0,'','invalid')).rejects.toThrow()
 })
 it('persists group, video ID and explicit clock duration in the atomic Edit RPC',async()=>{
  mocks.from.mockReturnValue({select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),single:vi.fn().mockResolvedValue({data:{youtube_id:'ZBynl03Vp-w',duration_seconds:657},error:null})})
  mocks.rpc.mockResolvedValue({data:'2026-10-08T12:00:00Z',error:null})
  expect(await saveAdminTranscriptJson('11111111-1111-4111-8111-111111111111',{json:JSON.stringify([{arabic:'مرحبا',start_ms:0,end_ms:5000}]),title:'New title',channel:'Preserved',searchable:true,updatedAt:'2026-10-08T11:00:00Z',url:'https://youtu.be/Dgj9fQYbCZY',groupId:'22222222-2222-4222-8222-222222222222',duration:'01:10:57'})).toMatchObject({ok:true})
  expect(mocks.rpc).toHaveBeenCalledWith('website_save_manual_source',expect.objectContaining({p_youtube_id:'Dgj9fQYbCZY',p_group:'22222222-2222-4222-8222-222222222222',p_duration:4257,p_channel:'Preserved'}))
 })
})

it('accepts a raw video ID and reports provider or migration failures precisely',async()=>{
 mocks.rpc.mockResolvedValue({data:{id:'33333333-3333-4333-8333-333333333333',duplicate:false},error:null})
 expect(await generateAdminTranscript('Dgj9fQYbCZY')).toMatchObject({ok:true,duplicate:false})
 mocks.rpc.mockResolvedValueOnce({data:null,error:{code:'PGRST202',message:'Missing RPC'}})
 expect(await generateAdminTranscript('Dgj9fQYbCZY')).toMatchObject({ok:false,error:expect.stringContaining('website_generation_configuration_repair')})
 mocks.rpc.mockResolvedValueOnce({data:null,error:{message:'provider_not_configured'}})
 expect(await generateAdminTranscript('Dgj9fQYbCZY')).toMatchObject({ok:false,error:expect.stringContaining('SUPADATA_API_KEY')})
})

describe('standalone metadata-only group moves',()=>{
 const id='33333333-3333-4333-8333-333333333333',groupId='44444444-4444-4444-8444-444444444444',updatedAt='2026-10-08T12:00:00Z'
 it('sends only assignment and concurrency metadata, with no content reads or public revalidation',async()=>{
  mocks.rpc.mockResolvedValue({data:updatedAt,error:null})
  expect(await moveAdminTranscriptGroup(id,{groupId,previousGroupId:null,updatedAt})).toEqual({ok:true,updatedAt})
  expect(mocks.rpc).toHaveBeenCalledWith('admin_move_standalone_transcript',{p_actor:'11111111-1111-4111-8111-111111111111',p_id:id,p_group:groupId,p_previous_group:null,p_updated_at:updatedAt})
  expect(mocks.from).not.toHaveBeenCalled();expect(mocks.revalidate.mock.calls).toEqual([['/admin/transcripts']])
 })
 it('denies non-admin moves before database access',async()=>{
  mocks.access.mockResolvedValue({admin:false,userId:'other'})
  expect(await moveAdminTranscriptGroup(id,{groupId:null,previousGroupId:groupId,updatedAt})).toEqual({ok:false,error:'Administrators only.'});expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('reports stale assignment separately from invalid group',async()=>{
  mocks.rpc.mockResolvedValue({data:null,error:{message:'transcript_group_conflict'}})
  expect(await moveAdminTranscriptGroup(id,{groupId,previousGroupId:null,updatedAt})).toMatchObject({ok:false,error:expect.stringContaining('group changed')})
 })
})

it('reports a database segment failure through Import without a second write',async()=>{
 mocks.rpc.mockResolvedValue({data:null,error:{code:'P0001',message:'Import timing validation: Segment 2, token 1: headword must be text or null.'}})
 expect(await importAdminManualTranscriptResult({url:'AWMFILE0001',title:'AWM',json:JSON.stringify([{arabic:'\u0645\u0631\u062d\u0628\u0627',start_ms:0,end_ms:5000}]),searchable:true})).toEqual({ok:false,error:expect.stringContaining('Segment 2, token 1: headword')})
 expect(mocks.rpc).toHaveBeenCalledTimes(1)
 expect(mocks.revalidate).not.toHaveBeenCalled()
})

it('imports invalid optional enrichment unchanged and distinguishes real storage failure',async()=>{
 const json=JSON.stringify([{text:'Original 42%',tokens:[{arabic:'',headword:3},null],timestamp:'00:01'}])
 mocks.rpc.mockResolvedValue({data:{id:'saved',enrichment:'unavailable'},error:null})
 expect(await importAdminManualTranscriptResult({url:'AWMFILE0001',title:'Source',json,searchable:true})).toMatchObject({ok:true,enrichment:'unavailable'})
 expect(mocks.rpc).toHaveBeenCalledWith('website_begin_manual_import',expect.objectContaining({p_raw:expect.objectContaining({_source_json:json})}))
 mocks.rpc.mockResolvedValue({data:null,error:{code:'XX000',message:'Storage failure'}})
 expect(await importAdminManualTranscriptResult({url:'AWMFILE0001',title:'Source',json,searchable:true})).toMatchObject({ok:false,error:expect.stringContaining('Storage failure')})
})

it('denies preview before reading or parsing private draft data',async()=>{
 mocks.access.mockResolvedValue({admin:false,userId:'other'})
 await expect(previewAdminTranscript({url:'bad',title:'Private',channel:'',json:'bad',duration:'',durationFormat:'clock'})).rejects.toThrow('Forbidden')
 expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.from).not.toHaveBeenCalled()
})
it('previews unsaved data without any import, publication or cache mutation',async()=>{
 const json=JSON.stringify([{text:'\u0643\u062a\u0627\u0628',start_ms:10000,end_ms:25000,tokens:[{arabic:'\u0643\u062a\u0627\u0628',english:'book'}]}])
 const result=await previewAdminTranscript({url:'abcdefghij0',title:'Private',channel:'',json,duration:'00:25',durationFormat:'clock'})
 expect(result.clip.video.youtube_id).toBe('abcdefghij0');expect(result.clip.clip_start_ms).toBe(10000);expect(result.segments[0].tokens[0].english).toBe('book')
 expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.revalidate).not.toHaveBeenCalled()
})


describe('canonical app imports in normal Admin management',()=>{
 const id='99999999-9999-4999-8999-999999999991',group='99999999-9999-4999-8999-999999999990',version='2026-11-02T00:00:00Z'
 const canonical=[{tokens:[{pos:'interjection',arabic:'\u0645\u0631\u062d\u0628\u0627',english:'hello',headword:null,entry_type:'word',transliteration:'marhaban'}],timestamp:'00:01',translation:'Hello',paragraph:1}]
 const saved={id,title:'App import',channel:'Arabic',youtube_id:'Dgj9fQYbCZY',status:'ready',source_origin:'user_import',provider:'gemini',canonical_transcript:canonical,raw_transcript:{lang:'ar',content:[{text:'\u0645\u0631\u062d\u0628\u0627',offset:1000,duration:2000,english:'Hello'}]},updated_at:version,duration_seconds:null,searchable:false,explore_published:false}
 function useSaved(row:Record<string,unknown>=saved,currentVersion=version){
  const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),single:vi.fn().mockResolvedValue({data:row,error:null}),maybeSingle:vi.fn().mockResolvedValueOnce({data:row,error:null}).mockResolvedValueOnce({data:{id,updated_at:currentVersion},error:null})}
  mocks.from.mockImplementation(table=>{if(table==='youtube_transcripts')return query;if(table==='admin_manual_transcripts')return {select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{group_id:group},error:null})};throw new Error('App canonical export must not reconstruct segment pages')})
  return query
 }
 it('downloads the exact saved AWM array through the existing action without RPC/generation',async()=>{
  const query=useSaved();const result=await downloadAdminTranscriptJson(id)
  expect(JSON.parse(result.json)).toEqual(canonical)
  expect(result).toMatchObject({filename:'App_import_transcript.json',youtubeId:saved.youtube_id,groupId:group,searchable:false,explorePublished:false})
  expect(query.select.mock.calls.flat().join(' ')).not.toMatch(/created_by|user_id/)
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it.each(['queued','processing','indexing','failed'])('does not export unfinished %s imports even if a partial array exists',async status=>{
  useSaved({...saved,status});await expect(downloadAdminTranscriptJson(id)).rejects.toThrow('completed saved transcript')
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it.each([null,[]])('does not export missing canonical JSON: %s',async canonical_transcript=>{
  useSaved({...saved,canonical_transcript});await expect(downloadAdminTranscriptJson(id)).rejects.toThrow('completed saved transcript')
 })
 it('rejects a concurrent edit rather than downloading stale canonical data',async()=>{
  useSaved(saved,'2026-11-02T01:00:00Z');await expect(downloadAdminTranscriptJson(id)).rejects.toThrow('changed while loading')
 })
 it('previews unchanged app JSON using its saved exact timings without fetching a duration',async()=>{
  useSaved();const result=await previewAdminTranscript({id,updatedAt:version,url:saved.youtube_id,title:saved.title,channel:saved.channel,json:JSON.stringify(canonical),duration:'',durationFormat:'clock'})
  expect(result.clip.video.youtube_id).toBe(saved.youtube_id)
  expect(result.clip.clip_start_ms).toBe(1000);expect(result.clip.clip_end_ms).toBe(3000)
  expect(mocks.duration).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('denies app preview and download to ordinary users before any database read',async()=>{
  mocks.access.mockResolvedValue({admin:false,userId:'other'});mocks.guard.mockRejectedValue(new Error('Forbidden'))
  await expect(downloadAdminTranscriptJson(id)).rejects.toThrow('Forbidden')
  await expect(previewAdminTranscript({id,updatedAt:version,url:saved.youtube_id,title:saved.title,channel:saved.channel,json:JSON.stringify(canonical),duration:'',durationFormat:'clock'})).rejects.toThrow('Forbidden')
  expect(mocks.from).not.toHaveBeenCalled()
 })
 it('passes the actual group and page to the established Admin RPC',async()=>{
  mocks.rpc.mockResolvedValueOnce({data:{rows:[{...saved,group_id:group,has_saved_transcript:true}],total:35,groups:[{id:group,name:'Imports',system_key:'app_imports'}],ungrouped:0},error:null}).mockResolvedValueOnce({data:{rows:[],total:0,count:0},error:null})
  const result=await listAdminTranscripts(1,'',group)
  expect(result.total).toBe(35);expect(result.rows[0].id).toBe(id)
  expect(mocks.rpc).toHaveBeenCalledWith('admin_list_manual_transcripts',expect.objectContaining({p_page:1,p_group:group}))
  expect(result.groups).toContainEqual(expect.objectContaining({id:group,system_key:'app_imports'}))
 })
})

describe('owner-only video import viewing',()=>{
 const id='88888888-8888-4888-8888-888888888888'
 const video={id,youtube_id:'Dgj9fQYbCZY',canonical_url:'https://www.youtube.com/watch?v=Dgj9fQYbCZY',title:'Private import',channel:'Channel',thumbnail:'',duration_seconds:null,provider:'gemini',status:'ready',translation_status:'ready',searchable:false,explore_published:false,created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-01T00:00:00Z',error_code:null,quality_notes:['Review timing'],source_language:'ar'}
 const membership={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn()}
 beforeEach(()=>{
  mocks.access.mockResolvedValue({admin:false,userId:'owner'})
  membership.select.mockReturnThis();membership.eq.mockReturnThis()
  membership.maybeSingle.mockResolvedValue({data:{transcript_id:id},error:null})
 })
 it('requires a current library link and keeps publication disabled',async()=>{
  const videos={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:video,error:null})}
  const segments={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),gt:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[{id:1,position:0,original_text:'مَرْحَبًا',english_text:'Hello',start_seconds:0,end_seconds:1,canonical_paragraph:{tokens:[{arabic:'مَرْحَبًا',english:'hello',transliteration:'marhaban',pos:'interjection',entry_type:'word',headword:null}]}}],error:null})}
  mocks.from.mockImplementation((table:string)=>table==='user_video_library'?membership:table==='youtube_transcripts'?videos:segments)
  const result=await loadUserTranscript(id)
  expect(result?.video.quality_notes).toEqual(['Review timing'])
  expect(result?.video.searchable).toBe(false)
  expect(result?.segments[0].tokens).toEqual([expect.objectContaining({arabic:'مَرْحَبًا',english:'hello'})])
  expect(membership.eq).toHaveBeenCalledWith('user_id','owner')
  expect(videos.eq).toHaveBeenCalledWith('status','ready')
  expect(videos.eq).not.toHaveBeenCalledWith('searchable',true)
 })
 it('denies a non-owner before reading the video or its segments',async()=>{
  membership.maybeSingle.mockResolvedValue({data:null,error:null})
  mocks.from.mockReturnValue(membership)
  expect(await loadUserTranscript(id)).toBeNull()
  expect(mocks.from).toHaveBeenCalledExactlyOnceWith('user_video_library')
 })
 it('does not query when signed out',async()=>{
  mocks.access.mockResolvedValue(null)
  expect(await loadUserTranscript(id)).toBeNull()
  expect(mocks.from).not.toHaveBeenCalled()
 })
})

describe('controlled Gemini enrichment recovery',()=>{
 const id='77777777-7777-4777-8777-777777777777',version='2026-11-02T09:00:00Z'
 it('requires Admin and an explicit charge acknowledgement before RPC access',async()=>{
  expect(await retryAdminGeminiEnrichment(id,version,false)).toMatchObject({ok:false})
  mocks.access.mockResolvedValue({admin:false,userId:'other'})
  expect(await retryAdminGeminiEnrichment(id,version,true)).toMatchObject({ok:false})
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('queues only enrichment with trusted actor and expected version',async()=>{
  mocks.rpc.mockResolvedValue({data:null,error:null})
  expect(await retryAdminGeminiEnrichment(id,version,true)).toEqual({ok:true})
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('admin_retry_gemini_enrichment',{p_actor:'11111111-1111-4111-8111-111111111111',p_id:id,p_version:version,p_acknowledge_cost:true})
  expect(mocks.from).not.toHaveBeenCalled()
 })
 it('does not retry the RPC when the snapshot conflicts',async()=>{
  mocks.rpc.mockResolvedValue({data:null,error:{message:'transcript_conflict'}})
  expect(await retryAdminGeminiEnrichment(id,version,true)).toMatchObject({ok:false,error:expect.stringContaining('Refresh')})
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
 })
})


describe('original audio language metadata',()=>{
 const id='11111111-1111-4111-8111-111111111111',version='2026-11-07T12:00:00Z'
 const raw={provider:'manual',content:[{tokens:[{arabic:'stored',english:'source'}],translation:'unchanged'}],extra:{untouched:true}}
 function setup(overrides={},save=true){const update=vi.fn();const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),is:vi.fn().mockReturnThis(),update,maybeSingle:vi.fn().mockResolvedValueOnce({data:{raw_transcript:raw,status:'ready',updated_at:version,...overrides},error:null}).mockResolvedValueOnce({data:save?{updated_at:'2026-11-07T12:01:00Z'}:null,error:null})};update.mockReturnValue(q);mocks.from.mockReturnValue(q);return q}
 it('changes only transcript metadata and version, preserving sentence/token data',async()=>{
  const before=JSON.stringify(raw),q=setup();expect(await saveAdminTranscriptSourceLanguage(id,'en',version)).toEqual({ok:true,updatedAt:'2026-11-07T12:01:00Z'})
  expect(q.update).toHaveBeenCalledWith({raw_transcript:{...raw,source_language:'en'},updated_at:expect.any(String)});expect(q.eq).toHaveBeenCalledWith('updated_at',version);expect(q.is).toHaveBeenCalledWith('lease_id',null);expect(mocks.rpc).not.toHaveBeenCalled();expect(JSON.stringify(raw)).toBe(before)
 })
 it('authorizes before database access',async()=>{mocks.access.mockResolvedValue({admin:false});expect(await saveAdminTranscriptSourceLanguage(id,'en',version)).toEqual({ok:false,error:'Administrators only.'});expect(mocks.from).not.toHaveBeenCalled()})
 it.each([{updated_at:'stale'},{status:'indexing'},{raw_transcript:[]}])('rejects stale, processing or malformed metadata: %j',async overrides=>{const q=setup(overrides);expect(await saveAdminTranscriptSourceLanguage(id,'en',version)).toMatchObject({ok:false});expect(q.update).not.toHaveBeenCalled()})
 it('rejects a concurrent update or active processing lease',async()=>{setup({},false);expect(await saveAdminTranscriptSourceLanguage(id,'en',version)).toMatchObject({ok:false,error:expect.stringContaining('changed or is being processed')})})
 it('rejects invalid language before reads',async()=>{expect(await saveAdminTranscriptSourceLanguage(id,'fr' as 'en',version)).toMatchObject({ok:false});expect(mocks.from).not.toHaveBeenCalled()})
 it('sends English metadata outside canonical sentence JSON on import',async()=>{mocks.rpc.mockResolvedValue({data:'saved',error:null});const example=(await import('@/e2e/source-language-data.json')).default;await importAdminManualTranscriptResult({url:'ZBynl03Vp-w',title:'English source',json:JSON.stringify([example]),duration:'00:45',searchable:true,sourceLanguage:'en'});expect(mocks.rpc).toHaveBeenCalledWith('website_begin_manual_import',expect.objectContaining({p_raw:expect.objectContaining({source_language:'en',_source_json:JSON.stringify([example]),content:[expect.objectContaining({tokens:example.tokens})]})}))})
})

it('persists changed language after the legacy generated-review RPC using its new version',async()=>{
 const id='11111111-1111-4111-8111-111111111111',version='2026-11-07T12:00:00Z',reviewed='2026-11-07T12:01:00Z',saved='2026-11-07T12:02:00Z',example=(await import('@/e2e/source-language-data.json')).default
 const raw={content:[example]},q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),is:vi.fn().mockReturnThis(),update:vi.fn().mockReturnThis(),single:vi.fn().mockResolvedValue({data:{youtube_id:'ZBynl03Vp-w',duration_seconds:45,raw_transcript:raw},error:null}),maybeSingle:vi.fn().mockResolvedValueOnce({data:{raw_transcript:raw,status:'ready',updated_at:reviewed},error:null}).mockResolvedValueOnce({data:{updated_at:saved},error:null})}
 mocks.from.mockReturnValue(q);mocks.rpc.mockResolvedValue({data:reviewed,error:null})
 expect(await saveAdminGeneratedTranscript(id,{json:JSON.stringify([example]),title:'English',searchable:false,updatedAt:version,sourceLanguage:'en'})).toMatchObject({ok:true,updatedAt:saved})
 expect(q.eq).toHaveBeenCalledWith('updated_at',reviewed);expect(q.update).toHaveBeenCalledWith({raw_transcript:{...raw,source_language:'en'},updated_at:expect.any(String)})
})

describe('authoritative English group audio',()=>{
 const english='5b98c563-5c35-4696-98e1-06aa000eb622',child='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',id='33333333-3333-4333-8333-333333333333',version='2026-11-08T22:00:00Z'
 it.each([english,child])('normalizes stale Arabic input for English import %s',async groupId=>{
  mocks.groupTree.mockResolvedValue([{id:english,parent_id:null},{id:child,parent_id:english}]);mocks.rpc.mockResolvedValue({data:'saved',error:null})
  const example=(await import('@/e2e/source-language-data.json')).default,json=JSON.stringify([example])
  expect(await importAdminManualTranscriptResult({url:'ZBynl03Vp-w',title:'English',json,duration:'00:45',searchable:false,sourceLanguage:'ar',groupId})).toMatchObject({ok:true})
  expect(mocks.rpc).toHaveBeenCalledWith('website_begin_manual_import',expect.objectContaining({p_group:groupId,p_raw:expect.objectContaining({source_language:'en',_source_json:json,content:[expect.objectContaining({tokens:example.tokens})]})}))
 })
 it('normalizes draft language without touching unfinished JSON',async()=>{
  mocks.rpc.mockResolvedValue({data:{id,updatedAt:version},error:null})
  const json='  {unfinished';await saveAdminManualDraft(id,{url:'',title:'',channel:'',json,duration:'',durationFormat:'clock',searchable:false,groupId:english,sourceLanguage:'ar'})
  expect(mocks.rpc).toHaveBeenCalledWith('admin_save_manual_draft',expect.objectContaining({p_payload:expect.objectContaining({json,sourceLanguage:'en'})}))
 })
 it('normalizes the edit save path and preserves the original JSON payload',async()=>{
  const example=(await import('@/e2e/source-language-data.json')).default,json=JSON.stringify([example])
  mocks.from.mockReturnValue({select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),single:vi.fn().mockResolvedValue({data:{youtube_id:'ZBynl03Vp-w',duration_seconds:45,raw_transcript:{}},error:null})})
  mocks.rpc.mockResolvedValue({data:{updatedAt:version,enrichment:'unavailable'},error:null})
  expect(await saveAdminTranscriptJson(id,{json,title:'English',channel:'',searchable:false,updatedAt:version,duration:'00:45',groupId:english,sourceLanguage:'ar'})).toMatchObject({ok:true})
  expect(mocks.rpc).toHaveBeenCalledWith('website_save_manual_source',expect.objectContaining({p_raw:expect.objectContaining({source_language:'en',_source_json:json,content:[expect.objectContaining({tokens:example.tokens})]})}))
 })
 it('sets only existing language metadata before the version-checked English move',async()=>{
  const raw={content:[{text:'stored',tokens:[{arabic:'a',english:'e'}]}],_source_json:'exact original',source_language:'ar'},next='2026-11-08T22:01:00Z'
  const update=vi.fn(),q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),is:vi.fn().mockReturnThis(),update,maybeSingle:vi.fn().mockResolvedValueOnce({data:{raw_transcript:raw,status:'ready',updated_at:version},error:null}).mockResolvedValueOnce({data:{updated_at:next},error:null})};update.mockReturnValue(q);mocks.from.mockReturnValue(q);mocks.rpc.mockResolvedValue({data:next,error:null})
  expect(await moveAdminTranscriptGroup(id,{groupId:english,previousGroupId:null,updatedAt:version})).toEqual({ok:true,updatedAt:next})
  expect(update).toHaveBeenCalledWith({raw_transcript:{...raw,source_language:'en'},updated_at:expect.any(String)})
  expect(mocks.rpc).toHaveBeenCalledWith('admin_move_standalone_transcript',expect.objectContaining({p_updated_at:next,p_group:english}))
  expect(raw.source_language).toBe('ar');expect(raw._source_json).toBe('exact original')
 })
 it('rejects a conflicting audio-only save for current English membership',async()=>{
  const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{raw_transcript:{},status:'ready',updated_at:version},error:null}),update:vi.fn()}
  const membership={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:{group_id:english},error:null})}
  mocks.from.mockImplementation(table=>table==='admin_manual_transcripts'?membership:q)
  expect(await saveAdminTranscriptSourceLanguage(id,'ar',version)).toMatchObject({ok:false,error:expect.stringContaining('English-group transcripts require English')});expect(q.update).not.toHaveBeenCalled()
 })
 it('fails closed if subgroup classification cannot be read',async()=>{
  mocks.groupTree.mockRejectedValue(new Error('Group lookup unavailable'))
  const result=await saveAdminManualDraft(id,{url:'',title:'',channel:'',json:'',duration:'',durationFormat:'clock',searchable:false,groupId:child,sourceLanguage:'ar'})
  expect(result).toMatchObject({ok:false});expect(mocks.rpc).not.toHaveBeenCalled()
 })
})

it("protects the canonical English classifier before a group deletion RPC",async()=>{expect(await manageAdminTranscriptGroup({id:"5b98c563-5c35-4696-98e1-06aa000eb622",remove:true})).toMatchObject({ok:false,error:expect.stringContaining("cannot be deleted")});expect(mocks.rpc).not.toHaveBeenCalled()})
