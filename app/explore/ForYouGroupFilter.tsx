'use client'
import {useWebsiteLocale,UiText} from '@/app/components/WebsiteLocaleProvider'
import LocalisedContent from '@/app/components/LocalisedContent'
import {useEffect,useState} from 'react'
import {Alert,Box,Button,ClickAwayListener,IconButton,Paper,Popper,Typography} from '@mui/material'
import {FilterList} from '@mui/icons-material'
import {fetchForYouGroups} from '@/app/actions/forYou'
import {cleanExploreGroups,isEnglishExploreGroup} from '@/app/lib/exploreGroupFilters'
import {boundedRead} from '@/app/lib/readRecovery'
import {toolbarControlSx} from './toolbarStyles'

export default function ForYouGroupFilter({value,onApply}:{value:string[];onApply:(value:string[])=>void}){
 const {t}=useWebsiteLocale()
 const [anchor,setAnchor]=useState<HTMLElement|null>(null),[rows,setRows]=useState<{id:string;name:string;nameAr?:string}[]>([]),[draft,setDraft]=useState(value),[error,setError]=useState(''),[loading,setLoading]=useState(false)
 const options=rows.filter(row=>row.name.trim().toLowerCase()!=='imports'&&!isEnglishExploreGroup(row))
 const count=anchor?draft.length:value.length
 useEffect(()=>{if(!anchor)return;const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setAnchor(null);anchor.focus()}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape)},[anchor])
 async function open(target:HTMLElement){setAnchor(target);setDraft(value);setLoading(true);setError('');try{const loaded=await boundedRead(fetchForYouGroups());setRows(loaded);const cleaned=cleanExploreGroups(value,loaded);setDraft(cleaned);if(cleaned.length!==value.length)onApply(cleaned)}catch{setError('Unable to load content groups. Please reopen to retry.')}finally{setLoading(false)}}
 const textActionSx={minHeight:44,minWidth:0,px:.5,py:0,fontSize:11,textTransform:'none',whiteSpace:'nowrap',bgcolor:'transparent','&:hover':{bgcolor:'transparent',textDecoration:'underline'}} as const
 return <><IconButton aria-label={t('Filter content')} aria-haspopup="dialog" aria-expanded={!!anchor} onClick={e=>anchor?setAnchor(null):void open(e.currentTarget)} sx={{...toolbarControlSx,position:'relative'}}><FilterList/><Box component="span" data-filter-count aria-live="polite" aria-label={`${t('Active filters')}: ${count}`} sx={{position:'absolute',top:1,right:1,minWidth:14,height:14,lineHeight:'14px',borderRadius:'99px',fontSize:9,bgcolor:'rgba(184,134,11,.2)',color:'inherit'}}>{count}</Box></IconButton>
 <Popper open={!!anchor} anchorEl={anchor} placement="bottom-end" modifiers={[{name:'flip',enabled:false},{name:'preventOverflow',options:{padding:8}}]} sx={{zIndex:1300,maxWidth:'calc(100vw - 16px)'}}>
  <ClickAwayListener onClickAway={()=>setAnchor(null)}><Paper data-explore-filter-panel role="dialog" aria-modal="false" aria-label={t('Filter content')} elevation={4} sx={{p:.5,mt:.5,width:'min(640px, calc(100vw - 16px))',boxSizing:'border-box',maxHeight:'min(240px, 40dvh)',overflowY:'auto',borderRadius:'12px'}}>
   {error&&<Alert severity="error" sx={{fontSize:12}}><UiText>{error}</UiText></Alert>}
   {loading?<Typography sx={{fontSize:12,p:1}}><UiText>{'Loading groups…'}</UiText></Typography>:<Box role="group" aria-label={t('Filter content')} sx={{display:'flex',flexWrap:'wrap',columnGap:.5,rowGap:0,px:.5}}>
    {options.map(row=>{const selected=draft.includes(row.id);return <Button key={row.id} data-filter-option aria-pressed={selected} onClick={()=>setDraft(selected?draft.filter(id=>id!==row.id):[...draft,row.id])} sx={{minHeight:44,minWidth:0,maxWidth:'100%',p:0,borderRadius:'999px',textTransform:'none',color:'text.primary','&:focus-visible':{outline:'2px solid var(--awm-gold)',outlineOffset:1}}}><Box component="span" sx={{display:'block',px:1.25,py:.5,borderRadius:'999px',fontSize:11.5,lineHeight:1.4,fontWeight:selected?600:400,whiteSpace:'normal',overflowWrap:'anywhere',bgcolor:selected?'rgba(184,134,11,.2)':'action.hover'}}><LocalisedContent original={t(row.name)} arabic={row.nameAr}/></Box></Button>})}
   </Box>}
   <Box sx={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:.5,px:.5}}>
    <Box sx={{display:'flex',alignItems:'center',gap:0}}><Button disableRipple disabled={loading||!!error} sx={textActionSx} onClick={()=>setDraft(options.map(row=>row.id))}>{t('Select all')}</Button><Box component="span" aria-hidden sx={{opacity:.4,fontSize:11}}>|</Box><Button disableRipple disabled={loading||!!error} sx={textActionSx} onClick={()=>setDraft([])}>{t('Unselect all')}</Button></Box>
    <Button disableRipple disabled={loading||!!error} sx={textActionSx} onClick={()=>{setAnchor(null);const selected=draft.filter(id=>options.some(row=>row.id===id));onApply(selected.length===options.length?[]:selected)}}><UiText>{'Apply'}</UiText></Button>
   </Box>
  </Paper></ClickAwayListener>
 </Popper></>
}
