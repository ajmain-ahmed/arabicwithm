// @vitest-environment node
import {beforeEach,expect,it,vi} from 'vitest'
const mocks=vi.hoisted(()=>({puzzle:vi.fn(),memory:vi.fn(),grammar:vi.fn(),limit:vi.fn()}))
vi.mock('@/app/actions/learn',()=>({fetchLearnPuzzle:mocks.puzzle,fetchLearnMemory:mocks.memory}))
vi.mock('@/app/actions/grammar',()=>({fetchLearnNahw:mocks.grammar}))
vi.mock('@/app/lib/durableRateLimit',()=>({durableRateLimit:mocks.limit}))
import {GET} from './route'
const read=(activity:string,query='')=>GET(new Request(`https://site.example/api/learn/${activity}${query}`),{params:Promise.resolve({activity})})
beforeEach(()=>{vi.clearAllMocks();mocks.puzzle.mockResolvedValue({words:[]});mocks.memory.mockResolvedValue({cards:[]});mocks.limit.mockResolvedValue({ok:true,retryAfterSeconds:1})})
it('returns independent, non-cacheable read results',async()=>{
 const puzzle=await read('puzzle','?minimum=5&exclude=episode%3Aid')
 expect(puzzle.headers.get('Cache-Control')).toBe('private, no-store')
 expect(mocks.puzzle).toHaveBeenCalledWith('episode:id',5)
 expect(await puzzle.json()).toMatchObject({ok:true})
 await read('memory');expect(mocks.memory).toHaveBeenCalledWith(undefined)
})
it('retains the verified-session Grammar guard and never exposes backend details',async()=>{
 mocks.grammar.mockRejectedValue(new Error('Sign in to practise Grammar'))
 expect((await read('grammar','?mode=word_type&seed=seed')).status).toBe(401)
 mocks.memory.mockRejectedValue(new Error('private backend information'))
 const response=await read('memory');expect(response.status).toBe(503);expect(JSON.stringify(await response.json())).not.toContain('private backend')
})
it('rejects invalid and unknown activity requests',async()=>{
 expect((await read('unknown')).status).toBe(404)
 mocks.puzzle.mockRejectedValue(new Error('Invalid puzzle size'))
 expect((await read('puzzle')).status).toBe(400)
})
it('rate limits activity reads before calling the backend',async()=>{
 mocks.limit.mockResolvedValue({ok:false,retryAfterSeconds:17})
 const response=await read('puzzle')
 expect(response.status).toBe(429)
 expect(response.headers.get('Retry-After')).toBe('17')
 expect(mocks.puzzle).not.toHaveBeenCalled()
})

it('returns a non-cacheable forbidden response for non-Admin Grammar requests',async()=>{mocks.grammar.mockRejectedValue(new Error('Forbidden'));const r=await read('grammar','?mode=word_type&seed=seed');expect(r.status).toBe(403);expect(await r.json()).toEqual({ok:false,error:'Forbidden'});expect(r.headers.get('Cache-Control')).toBe('private, no-store')})
