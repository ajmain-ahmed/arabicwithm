'use client'
import {useEffect,useRef,useState} from 'react'
import {Alert,Box,Button,Checkbox,FormControlLabel,Stack,TextField,Typography} from '@mui/material'
import {bulkMoveAdminTranscripts,listAdminTranscripts,type TranscriptGroup,type TranscriptRow} from '@/app/actions/transcripts'
import {isAppImportsGroup} from '@/app/lib/appImportTranscripts'

export default function BulkGroupVideos({groups,onSaved,initialGroup}:{initialGroup:string;groups:TranscriptGroup[];onSaved:()=>Promise<void>}){
 const [source,setSource]=useState(groups.some(group=>group.id===initialGroup)?initialGroup:'ungrouped'),[rows,setRows]=useState<TranscriptRow[]>([]),[selected,setSelected]=useState<string[]>([]),[destination,setDestination]=useState(''),[choosing,setChoosing]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[revision,setRevision]=useState(0)
 const moving=useRef(false)
 useEffect(()=>{
  let active=true
  async function load(){try{const all:TranscriptRow[]=[];for(let page=0;;page++){const result=await listAdminTranscripts(page,'',source);if(!active)return;all.push(...result.rows);if(all.length>=result.total||!result.rows.length)break;if(all.length>=10000)throw new Error('This group exceeds the 10,000 video selection limit. Use smaller groups.')}if(active){setRows(all.filter(row=>(row.group_id??null)===(source==='ungrouped'?null:source)));setLoading(false)}}catch(error){if(active){setError(error instanceof Error?error.message:'Unable to load group videos.');setLoading(false)}}}
  void load();return()=>{active=false}
 },[source,revision])
 async function move(){if(moving.current||!selected.length||!destination)return;moving.current=true;setBusy(true);setError('');setMessage('')
  try{const result=await bulkMoveAdminTranscripts({source:source==='ungrouped'?null:source,destination:destination==='ungrouped'?null:destination,items:rows.filter(row=>selected.includes(row.id)).map(({id,updated_at})=>({id,updated_at}))});if(!result.ok){setError(result.error);return}setSelected([]);setChoosing(false);setMessage(`${result.count} videos successfully moved to ${groups.find(group=>group.id===destination)?.name??'Ungrouped'}.`);setLoading(true);setRevision(value=>value+1);try{await onSaved()}catch{setError('Videos moved, but group counts could not refresh. Reopen Manage Groups to reload them.')}}catch{setError('Move could not be confirmed. Reload the group before retrying.')}finally{moving.current=false;setBusy(false)}}
 return <Stack spacing={1.5}>
  <Typography component="h3" variant="h6">Move videos between groups</Typography>
  <TextField select label="Source group" value={source} disabled={busy} slotProps={{select:{native:true},inputLabel:{shrink:true}}} onChange={event=>{setSource(event.target.value);setRows([]);setSelected([]);setLoading(true);setError('');setMessage('');setChoosing(false);setDestination('')}}><option value="ungrouped">Ungrouped</option>{groups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</TextField>
  {error&&<Alert severity="error">{error}</Alert>}{message&&<Alert severity="success">{message}</Alert>}
  <Stack direction="row" spacing={1} sx={{flexWrap:'wrap',alignItems:'center'}}><Button disabled={loading||busy} onClick={()=>setSelected(rows.map(row=>row.id))}>Select All</Button><Button disabled={busy||!selected.length} onClick={()=>setSelected([])}>Clear Selection</Button><Typography role="status">{selected.length} selected</Typography></Stack>
  {loading?<Typography role="status">Loading group videos…</Typography>:<Box sx={{maxHeight:260,overflowY:'auto'}}>{rows.length?rows.map(row=><FormControlLabel key={row.id} sx={{display:'flex',m:0,'& .MuiFormControlLabel-label':{overflowWrap:'anywhere'}}} label={row.title} control={<Checkbox disabled={busy} checked={selected.includes(row.id)} onChange={event=>setSelected(old=>event.target.checked?[...old,row.id]:old.filter(id=>id!==row.id))}/>}/>):<Typography>No videos in this group.</Typography>}</Box>}
  {!!selected.length&&<Button variant="outlined" disabled={busy} onClick={()=>setChoosing(true)}>Move to Group</Button>}
  {choosing&&!!selected.length&&<Stack spacing={1}><TextField select label="Destination group" value={destination} disabled={busy} slotProps={{select:{native:true},inputLabel:{shrink:true}}} onChange={event=>setDestination(event.target.value)}><option value="">Choose destination</option>{source!=='ungrouped'&&<option value="ungrouped">Ungrouped</option>}{groups.filter(group=>group.id!==source&&!isAppImportsGroup(group)).map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</TextField><Button variant="contained" disabled={busy||!destination} onClick={()=>void move()}>{busy?'Moving…':`Confirm move (${selected.length})`}</Button></Stack>}
 </Stack>
}
