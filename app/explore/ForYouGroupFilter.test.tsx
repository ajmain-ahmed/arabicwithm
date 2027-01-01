import {act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const groups=vi.hoisted(()=>({fetch:vi.fn()}))
vi.mock('@/app/actions/forYou',()=>({fetchForYouGroups:groups.fetch}))
import ForYouGroupFilter from './ForYouGroupFilter'
let host:HTMLDivElement,root:Root
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});groups.fetch.mockResolvedValue([{id:'imports',name:'Imports'},{id:'english',name:'English'},{id:'stories',name:'Stories'},{id:'news',name:'News'}]);host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks()})
const click=async(label:string)=>{const button=[...document.querySelectorAll('button')].find(el=>el.textContent===label||el.getAttribute('aria-label')===label)!;expect(button).toBeTruthy();await act(async()=>button.click())}
const count=()=>host.querySelector('[data-filter-count]')?.textContent
it('retains only the existing eligible group names without checkboxes or tick icons',async()=>{
 await act(async()=>root.render(<ForYouGroupFilter value={[]} onApply={vi.fn()}/>));await click('Filter content')
 expect([...document.querySelectorAll('[data-filter-option]')].map(el=>el.textContent)).toEqual(['Stories','News'])
 expect(document.querySelectorAll('[data-explore-filter-panel] input')).toHaveLength(0)
 expect(document.querySelector('[data-explore-filter-panel]')?.getAttribute('aria-modal')).toBe('false')
})
it('updates the count immediately for selection, deselection and both bulk actions',async()=>{
 const apply=vi.fn();await act(async()=>root.render(<ForYouGroupFilter value={[]} onApply={apply}/>));await click('Filter content')
 expect(count()).toBe('0');await click('Stories');expect(count()).toBe('1');await click('Stories');expect(count()).toBe('0')
 await click('Select all');expect(count()).toBe('2');expect(document.querySelectorAll('[data-filter-option][aria-pressed=true]')).toHaveLength(2)
 await click('Unselect all');expect(count()).toBe('0');await click('Apply');expect(apply).toHaveBeenCalledWith([])
})
it('applies individual selections and normalizes selecting all to the existing unrestricted feed',async()=>{
 const apply=vi.fn();await act(async()=>root.render(<ForYouGroupFilter value={[]} onApply={apply}/>));await click('Filter content');await click('Stories');await click('Apply');expect(apply).toHaveBeenLastCalledWith(['stories'])
 await click('Filter content');await click('Select all');await click('Apply');expect(apply).toHaveBeenLastCalledWith([])
})
it('cleans obsolete saved groups and cancels drafts with Escape',async()=>{
 const apply=vi.fn();await act(async()=>root.render(<ForYouGroupFilter value={['english']} onApply={apply}/>));await click('Filter content');expect(apply).toHaveBeenCalledWith([])
 await click('Stories');await act(async()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})))
 expect(document.querySelector('[data-explore-filter-panel]')).toBeNull();expect(apply).toHaveBeenCalledTimes(1)
})
