'use client'
import {useWebsiteLocale,UiText} from '@/app/components/WebsiteLocaleProvider'
import LocalisedContent from '@/app/components/LocalisedContent'
import {useState} from 'react'
import {Alert,Box,Button,IconButton,Popover,Typography} from '@mui/material'
import {FilterList} from '@mui/icons-material'
import {fetchForYouGroups} from '@/app/actions/forYou'
import {cleanExploreGroups,isEnglishExploreGroup} from '@/app/lib/exploreGroupFilters'
import {boundedRead} from '@/app/lib/readRecovery'
import {toolbarControlSx} from './toolbarStyles'
export default function ForYouGroupFilter({value,onApply}:{value:string[];onApply:(value:string[])=>void}){
 const {t}=useWebsiteLocale()
 const [anchor,setAnchor]=useState<HTMLElement|null>(null),[rows,setRows]=useState<{id:string;name:string;nameAr?:string}[]>([]),[draft,setDraft]=useState(value),[error,setError]=useState(''),[loading,setLoading]=useState(false)
 const selectableRows=()=>rows.filter(row=>row.name.trim().toLowerCase()!=='imports'&&!isEnglishExploreGroup(row))
 async function open(target:HTMLElement){setAnchor(target);setDraft(value);setLoading(true);setError('');try{const loaded=await boundedRead(fetchForYouGroups());setRows(loaded);const cleaned=cleanExploreGroups(value,loaded);setDraft(cleaned);if(cleaned.length!==value.length)onApply(cleaned)}catch{setError('Unable to load content groups. Please reopen to retry.')}finally{setLoading(false)}}
 const chipSx=(selected:boolean)=>({minHeight:44,px:1.5,py:.25,borderRadius:'999px',fontSize:12,fontWeight:selected?600:400,textTransform:'none',color:'text.primary',bgcolor:selected?'action.selected':'action.hover','&:hover':{bgcolor:'action.selected'}})
 return <><IconButton aria-label={t('Filter content')} aria-haspopup="dialog" aria-expanded={!!anchor} onClick={e=>void open(e.currentTarget)} sx={toolbarControlSx}><FilterList/></IconButton>
 <Popover open={!!anchor} anchorEl={anchor} onClose={()=>setAnchor(null)} anchorOrigin={{vertical:'bottom',horizontal:'center'}} transformOrigin={{vertical:'top',horizontal:'center'}} slotProps={{paper:{role:'dialog','aria-label':t('Filter content'),sx:{p:1.5,width:'min(560px, calc(100vw - 24px))',maxHeight:'70dvh',borderRadius:'16px'}}}}>
  <Typography component="h2" sx={{fontSize:14,fontWeight:600,mb:.75}}><UiText>{'Filter content'}</UiText></Typography>
  {error&&<Alert severity="error"><UiText>{error}</UiText></Alert>}
  {loading?<Typography sx={{fontSize:12}}><UiText>{'Loading groups…'}</UiText></Typography>:<Box sx={{display:'flex',flexWrap:'wrap',gap:.5}}>
   <Button data-filter-option aria-pressed={!draft.length} onClick={()=>setDraft([])} sx={chipSx(!draft.length)}>{t('All groups')}</Button>
   {selectableRows().map(row=><Button key={row.id} data-filter-option aria-pressed={!draft.length||draft.includes(row.id)} sx={chipSx(!draft.length||draft.includes(row.id))} onClick={()=>{const checked=!draft.length||draft.includes(row.id),current=draft.length?draft.filter(id=>id!=='none'):selectableRows().map(r=>r.id);const next=checked?current.filter(id=>id!==row.id):[...current,row.id];setDraft(next.length?next:['none'])}}><LocalisedContent original={t(row.name)} arabic={row.nameAr}/></Button>)}
  </Box>}
  <Box sx={{display:'flex',justifyContent:'flex-end',mt:.75}}><Button sx={{minHeight:44,fontSize:12,px:1.5}} disabled={loading||!!error||draft.includes('none')} onClick={()=>{setAnchor(null);const options=selectableRows(),selected=draft.filter(id=>options.some(row=>row.id===id));onApply(selected.length===options.length?[]:selected)}}><UiText>{'Apply'}</UiText></Button></Box>
 </Popover></>
}
