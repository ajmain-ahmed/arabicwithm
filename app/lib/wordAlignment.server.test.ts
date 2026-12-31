// @vitest-environment node
import {beforeEach,afterEach,it,expect,vi} from 'vitest'
const mocks=vi.hoisted(()=>({rpc:vi.fn(),read:vi.fn(),from:vi.fn(),source:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/app/lib/supabase',()=>({serviceClient:{rpc:mocks.rpc,from:mocks.from}}))
import {attachSourceWordAlignment} from './wordAlignment.server'
const source=[{position:4,translation:'Hello',tokens:[{arabic:'أَهْلًا',english:'Hello',headword:'أهل'}]}]
beforeEach(()=>{
 vi.clearAllMocks();vi.stubEnv('WORD_ALIGNMENT_ENABLED','true');mocks.rpc.mockReturnValue({abortSignal:mocks.read})
 const query={select:()=>query,eq:()=>query,maybeSingle:mocks.source,abortSignal:()=>query};mocks.from.mockReturnValue(query)
 mocks.source.mockResolvedValue({data:{raw_transcript:{content:[{text:''},{text:''},{text:''},{text:''},{text:'Hello'}]}},error:null})
})
afterEach(()=>vi.unstubAllEnvs())
it('does not query the queue until rollout is enabled',async()=>{
 vi.stubEnv('WORD_ALIGNMENT_ENABLED','false')
 expect(await attachSourceWordAlignment('episode','id',source)).toBe(source)
 expect(mocks.rpc).not.toHaveBeenCalled()
})
it('attaches precise results to the matching segment without changing original metadata',async()=>{
 mocks.read.mockResolvedValue({data:[{segment_position:4,text:'أهلا',start:1.2,end:1.6}],error:null})
 const timed=await attachSourceWordAlignment('episode','id',source)
 expect(timed[0].tokens[0]).toEqual({...source[0].tokens[0],word_timings:[{start:1.2,end:1.6,from:0,to:source[0].tokens[0].arabic.length}]})
 expect(source[0].tokens[0]).not.toHaveProperty('word_timings')
 expect(timed[0].translation).toBe('Hello')
})
it('preserves segment playback on missing, mismatched or unavailable alignment',async()=>{
 for(const data of [null,[],[{segment_position:4,text:'different',start:1,end:2}]]){
  mocks.read.mockResolvedValue({data,error:null})
  expect(await attachSourceWordAlignment('transcript','id',source)).toEqual(source)
 }
 mocks.read.mockRejectedValue(new Error('timeout'))
 expect(await attachSourceWordAlignment('transcript','id',source)).toBe(source)
})
it('matches English-source speech against English words while preserving the Arabic gloss',async()=>{
 mocks.read.mockResolvedValue({data:[{segment_position:4,text:'Hello',start:2,end:2.4}],error:null})
 const timed=await attachSourceWordAlignment('transcript','id',source,'en')
 expect(timed[0].tokens[0].arabic).toBe(source[0].tokens[0].arabic)
 expect(timed[0].tokens[0]).toHaveProperty('word_timings',[{start:2,end:2.4,from:0,to:5}])
})
it('reuses acoustic words across different segment boundaries, including partial transcript views',async()=>{
 mocks.source.mockResolvedValue({data:{raw_transcript:{content:[{text:'أهلا'},{text:'بك'}]}},error:null})
 mocks.read.mockResolvedValue({data:[{segment_position:0,text:'أهلا',start:1,end:1.2},{segment_position:0,text:'بك',start:1.8,end:2}],error:null})
 const partial=[{position:1,tokens:[{arabic:'بِكَ',english:'you'}]}]
 const timed=await attachSourceWordAlignment('transcript','id',partial)
 expect(timed[0].tokens[0]).toHaveProperty('word_timings',[{start:1.8,end:2,from:0,to:4}])
 expect(partial[0].tokens[0]).not.toHaveProperty('word_timings')
})
