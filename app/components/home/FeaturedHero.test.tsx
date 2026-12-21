import {act} from 'react'
import {createRoot} from 'react-dom/client'
import {expect,it,vi} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import FeaturedHero from './FeaturedHero'
import FeaturedCarousel from './FeaturedCarousel'
for(const slug of ['arc','bb','mov','cotp','dbz','hxh','misc'])it(`keeps the ${slug} artwork, image link, and episode links on the same show`,()=>{
 const host=document.createElement('div')
 host.innerHTML=renderToStaticMarkup(<FeaturedHero show={{id:slug,slug,title:slug.toUpperCase(),cover:'/cover.webp',level:'B1',episodeCount:1}} featuredImage={`https://storage.test/featured/${slug}.jpg`} episode={{id:'episode',slug:`${slug}-1`,title:'Scene',level:'B1',tags:[]}} episodeCount={1}/>)
 expect(host.querySelector(`a[aria-label="View ${slug.toUpperCase()}"]`)?.getAttribute('href')).toBe('/cartoons/'+slug)
 expect(host.querySelector('img')?.getAttribute('src')).toBe(`https://storage.test/featured/${slug}.jpg`)
 for(const link of host.querySelectorAll('a'))expect(link.getAttribute('href')).toMatch(new RegExp('^/cartoons/'+slug+'(?:/|$)'))
})

it('renders saved focal coordinates on the actual Homepage image',async()=>{
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host)
 await act(async()=>root.render(<FeaturedHero show={{id:'arc',slug:'arc',title:'Arcane',cover:'/cover',level:'B1',episodeCount:1}} featuredPosition={{x:45,y:22}} episodeCount={1}/>))
 expect(getComputedStyle(host.querySelector('img')!).objectPosition).toBe('45% 22%')
 await act(async()=>root.unmount());host.remove()
})

it('uses responsive artwork and eager-loads non-primary artwork',()=>{
 const show={id:'arc',slug:'arc',title:'Arcane',cover:'/cover.webp',level:'B1',episodeCount:1}
 const active=document.createElement('div');active.innerHTML=renderToStaticMarkup(<FeaturedHero show={show} featuredImage="https://storage.test/storage/v1/object/public/covers/featured/arc.avif" episodeCount={1}/>)
 const image=active.querySelector('img')!
 expect(image.getAttribute('srcset')).toContain('/covers/variants/featured/arc-828.avif')
 expect(image.getAttribute('sizes')).toContain('100vw')
 const adjacent=document.createElement('div');adjacent.innerHTML=renderToStaticMarkup(<FeaturedHero show={show} featuredImage="https://storage.test/featured/arc.avif" priority={false} episodeCount={1}/>)
 expect(adjacent.querySelector('img')?.getAttribute('loading')).toBe('eager')
 expect(adjacent.querySelector('img')?.getAttribute('fetchpriority')).toBe('low')
})

it('mounts and preloads every carousel image before swiping',()=>{
 const items=['arc','bb','mov'].map(slug=>({show:{id:slug,slug,title:slug.toUpperCase(),cover:`/${slug}.webp`,level:'B1',episodeCount:1},featuredImage:`https://storage.test/featured/${slug}.avif`,episodeCount:1}))
 const host=document.createElement('div');host.innerHTML=renderToStaticMarkup(<FeaturedCarousel items={items}/>)
 const slides=[...host.querySelectorAll('[data-featured-slide]')]
 expect(slides).toHaveLength(3)
 expect(slides.map(slide=>slide.querySelector('img')?.getAttribute('loading'))).toEqual(['eager','eager','eager'])
 expect(slides.map(slide=>slide.querySelector('img')?.getAttribute('fetchpriority'))).toEqual(['high','low','low'])
})

it('recovers artwork that failed before hydration attached its error listener', async () => {
 const complete=vi.spyOn(HTMLImageElement.prototype,'complete','get').mockReturnValue(true)
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host)
 try {
  await act(async()=>root.render(<FeaturedHero show={{id:'arc',slug:'arc',title:'Arcane',cover:'/cover.webp',level:'B1',episodeCount:1}} featuredImage="https://storage.test/featured/arc.avif" episodeCount={1}/>))
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/cover.webp')
  expect(host.querySelector('img')?.dataset.fallback).toBe('true')
  expect(host.querySelector('img')?.hasAttribute('srcset')).toBe(false)
 } finally { await act(async()=>root.unmount());host.remove();complete.mockRestore() }
})
