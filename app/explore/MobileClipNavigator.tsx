'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { Box } from '@mui/material'

/** A gesture changes only the active clip; buffered clips never mount players. */
export default function MobileClipNavigator({ disabled = false, clipKey, movement, canPrevious, canNext = true, busy, step, children }: { disabled?: boolean; clipKey: string; movement?:1|-1; canPrevious: boolean; canNext?: boolean; busy: boolean; step: (direction: 1 | -1) => void; children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null)
  const lockedUntil = useRef(0)
  const direction = useRef<1|-1>(1)
  const latest = useRef({ canPrevious, canNext, busy, step })
  useEffect(() => { latest.current = { canPrevious, canNext, busy, step } }, [canPrevious, canNext, busy, step])
  useEffect(() => {
    lockedUntil.current = Date.now() + 700
    if(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      viewport.current?.querySelector('[data-for-you-player]')?.animate?.([{opacity:.65,transform:`translateY(${(movement??direction.current)*24}px)`},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'ease-out'})
  }, [clipKey,movement])

  useEffect(() => {
    const node = viewport.current
    if (!node) return
    let touch: { x: number; y: number } | null = null
    let wheelDistance = 0
    let lastWheel = 0
    let wheelConsumed = false
    const enabled = () => !disabled
    function innerScroll(target: EventTarget | null) {
      let child = target instanceof Element ? target : null
      // Native controls and the transcript own scrolling; the middle video surface pages clips.
      if (child?.closest('[data-for-you-player]')&&!child?.closest('[data-feed-gesture-surface]')) return true
      while (child && child !== node) {
        if (child.matches('[data-feed-transcript], [data-mobile-for-you-toolbar], iframe, button, a, input, select, textarea, [role="dialog"], [role="slider"]')) return true
        const overflow = getComputedStyle(child).overflowY
        if (/(auto|scroll)/.test(overflow) && child.scrollHeight > child.clientHeight) return true
        child = child.parentElement
      }
      return false
    }
    function navigate(offset: 1 | -1) {
      if (Date.now() < lockedUntil.current || (offset === 1 && (latest.current.busy||!latest.current.canNext)) || (offset === -1 && !latest.current.canPrevious)) return
      lockedUntil.current = Date.now() + 700
      direction.current=offset
      latest.current.step(offset)
    }
    function wheel(event: WheelEvent) {
      if (!enabled() || event.ctrlKey || innerScroll(event.target) || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      event.preventDefault()
      const now = Date.now()
      // Inertial wheel events extend the same gesture, even after navigation.
      if (now - lastWheel > 250) { wheelDistance = 0; wheelConsumed = false }
      lastWheel = now
      if (wheelConsumed) return
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node!.clientHeight : 1)
      wheelDistance += delta
      if (Math.abs(wheelDistance) >= 60) {
        wheelConsumed = true
        navigate(wheelDistance > 0 ? 1 : -1)
      }
    }
    function touchStart(event: TouchEvent) {
      touch = enabled() && event.touches.length === 1 && !innerScroll(event.target)
        ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null
    }
    function touchMove(event: TouchEvent) {
      if (!touch) return
      if (event.touches.length !== 1) { touch = null; return }
      const point = event.touches[0]
      if (Math.abs(point.clientY - touch.y) > Math.abs(point.clientX - touch.x)) event.preventDefault()
    }
    function touchEnd(event: TouchEvent) {
      if (!touch) return
      const start = touch
      touch = null
      const point = event.changedTouches[0]
      if (!point) return
      const distance = start.y - point.clientY
      if (Math.abs(distance) >= 60 && Math.abs(distance) > Math.abs(start.x - point.clientX)) { event.preventDefault(); navigate(distance > 0 ? 1 : -1) }
    }
    function cancel() { touch = null }
    node.addEventListener('wheel', wheel, { passive: false })
    node.addEventListener('touchstart', touchStart, { passive: true })
    node.addEventListener('touchmove', touchMove, { passive: false })
    node.addEventListener('touchend', touchEnd)
    node.addEventListener('touchcancel', cancel)
    return () => {
      node.removeEventListener('wheel', wheel)
      node.removeEventListener('touchstart', touchStart)
      node.removeEventListener('touchmove', touchMove)
      node.removeEventListener('touchend', touchEnd)
      node.removeEventListener('touchcancel', cancel)
    }
  }, [disabled])

  return <Box ref={viewport} data-mobile-clip-feed data-feed-snap sx={{ position: 'relative', height:disabled?{xs:'100%',md:'auto'}:'100%', display:disabled?{xs:'flex',md:'block'}:'flex', flexDirection: 'column', minHeight: 0, overflow:disabled?'visible':'hidden', overscrollBehavior:'contain', scrollSnapType:disabled?'none':'y mandatory' }}>
    {disabled?children:<Box data-feed-snap-item sx={{height:'100%',minHeight:0,flex:'1 0 100%',display:'flex',flexDirection:'column',scrollSnapAlign:'start',scrollSnapStop:'always'}}>{children}</Box>}

  </Box>
}
