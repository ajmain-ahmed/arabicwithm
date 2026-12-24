import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ user: null as null | { id: string }, complete: vi.fn(), vocabulary: vi.fn(), learnVocabulary:vi.fn(), push:vi.fn() }))
// Keep access tests focused on the game rather than loading decorative icons.
vi.mock('@mui/icons-material', () => {
  const Icon = () => <svg aria-hidden="true" />
  return { Close: Icon, RestartAlt: Icon, OpenInNew: Icon, ArrowBack: Icon, Celebration: Icon, CheckCircle: Icon, EmojiEvents: Icon, LightbulbOutlined: Icon, Refresh: Icon, TimerOutlined: Icon, ExpandLess: Icon, ExpandMore: Icon, Visibility: Icon, VisibilityOff: Icon }
})
vi.mock('@/app/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('next/server', () => ({ connection: vi.fn() }))
vi.mock('@/app/lib/learnClient',()=>({fetchLearnPuzzleClient:mocks.learnVocabulary}))
vi.mock('@/app/actions/puzzles', () => ({ fetchPuzzleVocabulary: mocks.vocabulary, completeWordSearch: mocks.complete }))
vi.mock('@/app/components/puzzles/GamePageShell', () => ({ default: ({ children, controls }: { children: React.ReactNode; controls: React.ReactNode }) => <div>{controls}{children}</div> }))
import WordSearchGame from './WordSearchGame'
import WordSearchPage from './page'
import { generateWordSearch, type PuzzleVocabularySource } from '@/app/lib/transcriptPuzzles'
const source: PuzzleVocabularySource = {
  type: 'episode', id: 'episode', puzzleId: 'puzzle', title: 'Cartoon', subtitle: 'Episode', href: '/cartoons/test',
  words: ['كتاب', 'مدرسة', 'جميل', 'سريع', 'طعام', 'كبير', 'صغير', 'طريق'].map((lemma, index) => ({ id: String(index), lemma, surfaceForm: lemma, english: `meaning ${index}` })),
}
let host: HTMLDivElement, root: Root
beforeEach(() => {
  vi.clearAllMocks(); mocks.user = null; mocks.vocabulary.mockResolvedValue(source);mocks.learnVocabulary.mockResolvedValue({...source,id:'other-episode'})
  mocks.complete.mockResolvedValue({ ok: true, data: { duplicate: false } })
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  HTMLElement.prototype.setPointerCapture = vi.fn(); HTMLElement.prototype.hasPointerCapture = () => false
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks() })
it('serves the existing game page without requiring a session', async () => {
  const page = await WordSearchPage()
  expect(page.type).toBe(WordSearchGame); expect(page.props.initialPuzzle.placements.length).toBeGreaterThan(0)
})
it.each([null, { id: 'free' }, { id: 'premium' }, { id: 'editor' }, { id: 'admin' }])('starts and completes the existing puzzle for %j', async user => {
  mocks.user = user
  let seed = 123
  vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 })
  const puzzle = generateWordSearch(source.words, { difficulty: 'regular' })
  await act(async () => root.render(<WordSearchGame initialSource={source} initialPuzzle={puzzle} />))
  seed = 123
  await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent === 'Start Regular')!.click())
  const active = [...host.querySelectorAll('[data-word-search-cell]')]
  expect(active.length).toBeGreaterThan(0)
  for (const placement of puzzle.placements) {
    const start = placement.cells[0], end = placement.cells.at(-1)!
    const first = host.querySelector(`[data-row="${start.row}"][data-col="${start.col}"]`)!
    const last = host.querySelector(`[data-row="${end.row}"][data-col="${end.col}"]`)!
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => last })
    const pointer = (type: string) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.assign(event, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 1, clientY: 1 })
      return event
    }
    await act(async () => first.dispatchEvent(pointer('pointerdown')))
    await act(async () => last.dispatchEvent(pointer('pointerup')))
  }
  expect(document.body.textContent).toContain('Word Search Complete!')
  if (user) expect(mocks.complete).toHaveBeenCalledOnce()
  else {
    expect(mocks.complete).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Sign in to save your progress')
  }
})

it.each(['continue','close','home'])('embedded completion %s only navigates Home when explicitly requested',async action=>{
 const puzzle=generateWordSearch(source.words,{difficulty:'regular'})
 await act(async()=>root.render(<WordSearchGame embedded initialSource={source} initialPuzzle={puzzle}/>))
 for(const placement of puzzle.placements){
  const start=placement.cells[0],end=placement.cells.at(-1)!
  const first=host.querySelector(`[data-row="${start.row}"][data-col="${start.col}"]`)!,last=host.querySelector(`[data-row="${end.row}"][data-col="${end.col}"]`)!
  Object.defineProperty(document,'elementFromPoint',{configurable:true,value:()=>last})
  const pointer=(type:string)=>{const event=new Event(type,{bubbles:true,cancelable:true});Object.assign(event,{pointerId:1,pointerType:'mouse',button:0,clientX:1,clientY:1});return event}
  await act(async()=>first.dispatchEvent(pointer('pointerdown')));await act(async()=>last.dispatchEvent(pointer('pointerup')))
 }
 expect(document.body.textContent).toContain('Word Search Complete!')
 if(action==='close')await act(async()=>document.querySelector<HTMLButtonElement>('[aria-label="Close completion message"]')!.click())
 else {
  const button=Array.from(document.querySelectorAll('button')).find(b=>b.textContent===(action==='home'?'Back to Home':'Continue'))!
  await act(async()=>{button.click();if(action==='continue')button.click()})
 }
 if(action==='home')expect(mocks.push).toHaveBeenCalledWith('/')
 else expect(mocks.push).not.toHaveBeenCalled()
 if(action==='continue')expect(mocks.learnVocabulary).toHaveBeenCalledOnce()
})

it('hides the stale grid while the next embedded puzzle loads',async()=>{
 let resolveNext!: (value: typeof source)=>void
 mocks.learnVocabulary.mockReturnValue(new Promise<typeof source>(resolve=>{resolveNext=resolve}))
 const puzzle=generateWordSearch(source.words,{difficulty:'easy'})
 await act(async()=>root.render(<WordSearchGame embedded initialSource={source} initialPuzzle={puzzle}/>))
 expect(host.querySelector('[role="grid"]')).not.toBeNull()
 await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="New game"]')!.click())
 expect(host.querySelector('[role="grid"]')).toBeNull()
 expect(host.querySelector('[role="status"]')?.textContent).toContain('Loading new game')
 await act(async()=>resolveNext({...source,id:'next-episode'}))
 expect(host.querySelector('[role="grid"]')).not.toBeNull()
})

it('offers a local Retry after an embedded source request fails',async()=>{
 const puzzle=generateWordSearch(source.words,{difficulty:'regular'})
 await act(async()=>root.render(<WordSearchGame embedded initialSource={source} initialPuzzle={puzzle}/>))
 mocks.learnVocabulary.mockRejectedValueOnce(new Error('Temporary failure'))
 await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="New game"]')!.click())
 expect(host.textContent).toContain('Unable to create a new puzzle')
 const retry=Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='Retry')!
 expect(retry).toBeDefined()
 await act(async()=>retry.click())
 expect(mocks.learnVocabulary).toHaveBeenCalledTimes(2);expect(mocks.push).not.toHaveBeenCalled()
})
