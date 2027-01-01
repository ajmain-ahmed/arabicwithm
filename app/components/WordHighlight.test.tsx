import {act} from 'react'
import {createRoot} from 'react-dom/client'
import {beforeEach,afterEach,it,expect} from 'vitest'
import WordHighlight from './WordHighlight'
import {setWordHighlighting} from '@/app/lib/wordHighlightPreference'
let host:HTMLDivElement;let root:ReturnType<typeof createRoot>
const timings=[{start:1,end:1.2,from:0,to:5},{start:1.7,end:2,from:6,to:9}]
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});localStorage.clear();host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove()})
it('highlights only an actually aligned word and leaves gaps and paused playback clear',async()=>{
 const render=async(time:number,active=true)=>act(async()=>root.render(<WordHighlight text="أَهْلًا بِكَ" timings={timings} time={time} active={active}/>))
 await render(1.1);expect(host.querySelector('[data-spoken-word=true]')?.textContent).toBe('أَهْلًا');const text=host.textContent
 await render(1.4);expect(host.querySelector('[data-spoken-word]')).toBeNull()
 await render(1.8);expect(host.querySelector('[data-spoken-word=true]')?.textContent).toBe('بِكَ')
 await render(1.8,false);expect(host.querySelector('[data-spoken-word]')).toBeNull();expect(host.textContent).toBe(text)
})
it('shares the persisted preference across renderers without replacing text or controls',async()=>{
 await act(async()=>root.render(<><WordHighlight text="أهلًا" timings={[timings[0]]} time={1.1}/><WordHighlight text="أهلًا" timings={[timings[0]]} time={1.1}/></>))
 expect(host.querySelectorAll('[data-spoken-word=true]')).toHaveLength(2)
 await act(async()=>setWordHighlighting(false));expect(host.querySelectorAll('[data-spoken-word]')).toHaveLength(0)
 expect(localStorage.getItem('awm-word-highlighting')).toBe('false')
 await act(async()=>setWordHighlighting(true));expect(host.querySelectorAll('[data-spoken-word=true]')).toHaveLength(2)
})
