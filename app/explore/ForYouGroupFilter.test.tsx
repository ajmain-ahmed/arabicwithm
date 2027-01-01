import {act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const groups=vi.hoisted(()=>({fetch:vi.fn()}))
vi.mock('@/app/actions/forYou',()=>({fetchForYouGroups:groups.fetch}))
import ForYouGroupFilter from './ForYouGroupFilter'
let host:HTMLDivElement,root:Root
beforeEach(()=>{
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true})
 groups.fetch.mockResolvedValue([{id:'imports',name:'Imports'},{id:'english',name:'English'},{id:'stories',name:'Stories'}])
 host=document.createElement('div');document.body.append(host);root=createRoot(host)
})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.unstubAllGlobals()})
const click=async(label:string)=>{const button=[...document.querySelectorAll('button')].find(el=>el.textContent===label||el.getAttribute('aria-label')===label)!;expect(button).toBeTruthy();await act(async()=>button.click())}
it.each([320,1440])('opens the user-facing filter without Imports at %spx and keeps all other options',async(width)=>{
 vi.stubGlobal('matchMedia',()=>({matches:width<900,addEventListener:vi.fn(),removeEventListener:vi.fn()}))
 await act(async()=>root.render(<ForYouGroupFilter value={[]} onApply={vi.fn()}/>))
 await click('Filter content')
 expect([...document.querySelectorAll('[data-filter-option]')].map(el=>el.textContent)).toEqual(['All groups','Stories'])
 expect(document.body.textContent).not.toContain('Imports')
})
it('keeps All groups unrestricted, including when a previous saved selection was Imports',async()=>{
 const apply=vi.fn()
 await act(async()=>root.render(<ForYouGroupFilter value={['imports']} onApply={apply}/>))
 await click('Filter content')
 const all=[...document.querySelectorAll('[data-filter-option]')].find(el=>el.textContent==='All groups')! as HTMLButtonElement
 await act(async()=>all.click());await click('Apply')
 expect(apply).toHaveBeenCalledExactlyOnceWith([])
})

it('clears an obsolete English selection while opening the filter',async()=>{const apply=vi.fn();await act(async()=>root.render(<ForYouGroupFilter value={['english']} onApply={apply}/>));await click('Filter content');expect(apply).toHaveBeenCalledWith([]);expect([...document.querySelectorAll('[data-filter-option]')].map(el=>el.textContent)).toEqual(['All groups','Stories'])})

it('retains multi-selection, all-groups and empty-selection safeguards with chip buttons',async()=>{
 groups.fetch.mockResolvedValue([{id:'stories',name:'Stories'},{id:'news',name:'News'}])
 const apply=vi.fn();await act(async()=>root.render(<ForYouGroupFilter value={[]} onApply={apply}/>));await click('Filter content')
 expect(document.querySelectorAll('input[type=checkbox]')).toHaveLength(0)
 await click('Stories');await click('Apply');expect(apply).toHaveBeenLastCalledWith(['news'])
 await click('Filter content');await click('Stories');await click('News')
 const button=[...document.querySelectorAll('button')].find(el=>el.textContent==='Apply')!
 expect(button.disabled).toBe(true)
 await click('All groups');expect(button.disabled).toBe(false);await click('Apply');expect(apply).toHaveBeenLastCalledWith([])
})
