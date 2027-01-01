'use client'

import {useRef, useState, useEffect, type ReactNode, type PointerEvent} from 'react'
import {Box, Button, IconButton, Popover, Typography} from '@mui/material'
import type {PopoverActions} from '@mui/material/Popover'
import {Close, OpenInFull, CloseFullscreen, SouthEast} from '@mui/icons-material'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'
import TextSizeControl from './TextSizeControl'
import {DEFAULT_VIDEO_TEXT, setVideoTextSizes, useVideoTextSizes} from '@/app/lib/videoTextPreferences'

const compact = {width: 240, height: 310}
export default function PlayerSettingsPopover({anchorEl, onClose, children}: {anchorEl: HTMLElement | null; onClose: () => void; children?: ReactNode}) {
  const {t} = useWebsiteLocale()
  const sizes = useVideoTextSizes()
  const [size, setSize] = useState(compact)
  const [viewport, setViewport] = useState({width: 1024, height: 768})
  const action = useRef<PopoverActions>(null)
  const drag = useRef<{x:number; y:number; width:number; height:number; pointerId:number} | null>(null)
  useEffect(() => {
    const measure = () => setViewport({width: window.visualViewport?.width ?? window.innerWidth, height: window.visualViewport?.height ?? window.innerHeight})
    measure(); window.addEventListener('resize', measure); window.visualViewport?.addEventListener('resize', measure)
    return () => {window.removeEventListener('resize', measure); window.visualViewport?.removeEventListener('resize', measure)}
  }, [])
  const maxWidth = Math.max(120, viewport.width - 16), maxHeight = Math.max(100, viewport.height - 24)
  const constrain = (width:number, height:number) => ({width: Math.min(maxWidth, Math.max(Math.min(220, maxWidth), width)), height: Math.min(maxHeight, Math.max(Math.min(180, maxHeight), height))})
  const actual = constrain(size.width, size.height)
  const expanded = size.width !== compact.width || size.height !== compact.height
  useEffect(() => {action.current?.updatePosition()}, [actual.width, actual.height])
  const resize = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current || event.pointerId !== drag.current.pointerId || !(event.buttons & 1)) return
    event.stopPropagation()
    setSize(constrain(drag.current.width + event.clientX - drag.current.x, drag.current.height + event.clientY - drag.current.y))
  }
  return <Popover open={!!anchorEl} anchorEl={anchorEl} onClose={onClose} action={action} anchorOrigin={{vertical:'bottom', horizontal:'left'}} transformOrigin={{vertical:'top', horizontal:'left'}} marginThreshold={8} slotProps={{paper:{role:'dialog', 'aria-label':t('Settings'), id:'awm-player-settings-panel', sx:{width:actual.width,height:actual.height,maxWidth:'calc(100vw - 16px)',maxHeight:'calc(100dvh - 24px)',borderRadius:'12px',p:0,display:'flex',flexDirection:'column',overflow:'hidden',color:'var(--awm-bark)',bgcolor:'var(--awm-white)',boxShadow:'0 8px 32px rgba(0,0,0,.18)',fontFamily:'var(--font-sans)', '& button':{textTransform:'none'},'& .MuiIconButton-root':{color:'inherit','&.Mui-disabled':{color:'var(--awm-muted)',opacity:.4}},'& .MuiFormControlLabel-root':{m:0,display:'flex',width:'100%',minHeight:44,justifyContent:'space-between',flexDirection:'row-reverse',gap:1},'& .MuiFormControlLabel-label':{fontSize:12},'& .MuiSwitch-root':{flexShrink:0}}}}}>
    <Box sx={{display:'flex',alignItems:'center',pl:1.5,pr:.5,flexShrink:0}}>
      <Typography component="h2" sx={{fontSize:12,fontWeight:600,flex:1}}>{t('Settings')}</Typography>
      <IconButton aria-label={t(expanded?'Restore compact size':'Expand settings')} aria-expanded={expanded} onClick={()=>setSize(expanded?compact:constrain(560,480))} sx={{width:44,height:44}}>{expanded?<CloseFullscreen sx={{fontSize:16}}/>:<OpenInFull sx={{fontSize:16}}/>}</IconButton>
      <IconButton aria-label={t('Close settings')} onClick={onClose} sx={{width:44,height:44}}><Close sx={{fontSize:18}}/></IconButton>
    </Box>
    <Box sx={{px:1.5,overflowY:'auto',overscrollBehavior:'contain',flex:1,minHeight:0}} onPointerDown={event=>event.stopPropagation()} onTouchMove={event=>event.stopPropagation()}>
      <TextSizeControl compact label={t('Arabic text size')} value={sizes.arabicSize} onChange={arabicSize=>setVideoTextSizes({arabicSize})}/>
      <TextSizeControl compact label={t('English text size')} value={sizes.englishSize} onChange={englishSize=>setVideoTextSizes({englishSize})}/>
      {children}
    </Box>
    <Box dir="ltr" sx={{display:'flex',alignItems:'center',px:1,gap:.5,flexShrink:0}}>
      <Button size="small" onClick={()=>setVideoTextSizes(DEFAULT_VIDEO_TEXT)} sx={{fontSize:11,minHeight:44,color:'var(--awm-muted)'}}>{t('Reset defaults')}</Button>
      <Button size="small" onClick={onClose} sx={{ml:'auto',minHeight:44,fontSize:12}}>{t('Done')}</Button>
      <IconButton aria-label={t('Resize settings')} title={t('Drag or use arrow keys to resize')} sx={{width:44,height:44,cursor:'nwse-resize',touchAction:'none',color:'var(--awm-muted)',flexShrink:0}} onKeyDown={event=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key)){event.preventDefault();event.stopPropagation();setSize(event.key==='Home'?compact:constrain(actual.width+(event.key==='ArrowRight'?20:event.key==='ArrowLeft'?-20:0),actual.height+(event.key==='ArrowDown'?20:event.key==='ArrowUp'?-20:0)))}}} onPointerDown={event=>{if(!event.isPrimary || event.button!==0)return;event.preventDefault();event.stopPropagation();drag.current={x:event.clientX,y:event.clientY,pointerId:event.pointerId,...actual};event.currentTarget.setPointerCapture(event.pointerId)}} onPointerMove={resize} onPointerUp={event=>{event.stopPropagation();drag.current=null;if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId)}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}><SouthEast sx={{fontSize:15}}/></IconButton>
    </Box>
  </Popover>
}
