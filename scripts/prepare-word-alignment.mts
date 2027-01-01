/** Read-only pilot export. No queue claims, provider calls or source writes.
 * node --env-file=.env.local scripts/prepare-word-alignment.mts --kind=transcript --id=UUID --start=600 --end=630 --output=artifacts/whisperx/sample.json
 */
import {createClient} from '@supabase/supabase-js'
import {createHash} from 'node:crypto'
import {mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
const option=(name:string)=>process.argv.find(value=>value.startsWith(`--${name}=`))?.slice(name.length+3)
const kind=option('kind'),id=option('id'),start=Number(option('start')??0),end=Number(option('end')??30)
if(!['episode','transcript'].includes(kind??'')||!id||!/^[a-f0-9-]{36}$/i.test(id)||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end-start>90)throw Error('Choose one source and a pilot window of at most 90 seconds')
if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_KEY)throw Error('Server-only database configuration required')
const client=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_KEY,{auth:{persistSession:false}})
const table=kind==='episode'?'episodes':'youtube_transcripts'
const {data,error}=await client.from(table).select(kind==='episode'?'id,youtube_id,transcript':'id,youtube_id,raw_transcript,status').eq('id',id).single()
if(error||!data)throw Error('Source read failed')
const source=data as unknown as Record<string,unknown>
if(kind==='transcript'&&source.status!=='ready')throw Error('Transcript must be ready')
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{}
const raw=source.transcript??source.raw_transcript
const list=Array.isArray(raw)?raw:Array.isArray(object(raw).content)?object(raw).content:object(raw).scriptBlocks
if(!Array.isArray(list))throw Error('Unrecognised source format')
const seconds=(value:unknown):number|null=>{
 if(typeof value==='number'&&Number.isFinite(value)&&value>=0)return value
 if(typeof value!=='string')return null
 if(/^\d+(\.\d+)?$/.test(value))return Number(value)
 if(!/^\d+:\d{2}(:\d{2})?$/.test(value))return null
 return value.split(':').reduce((total,part)=>total*60+Number(part),0)
}
const all=list.map((line,position)=>{
 const value=object(line)
 const text=kind==='episode'&&Array.isArray(value.tokens)?value.tokens.map(token=>object(token).arabic??'').join(' '):String(value.text??value.arabic??value.arabicDiacritic??'')
 return {position,text,start:kind==='episode'?seconds(value.timestamp):typeof value.offset==='number'?value.offset/1000:seconds(value.start_seconds),end:kind==='episode'?null:typeof value.offset==='number'&&typeof value.duration==='number'?(value.offset+value.duration)/1000:seconds(value.end_seconds)}
})
const selected=all.map((line,index)=>({...line,end:line.end??all[index+1]?.start??null})).filter(line=>line.start!==null&&line.end!==null&&line.start>=start&&line.end<=end&&line.text.trim())
if(!selected.length)throw Error('No intact, timed original captions fit this sample window')
const revision=(lines:typeof selected|typeof all)=>createHash('md5').update(String(source.youtube_id)+'\n'+lines.map(line=>line.text).join(' ').replace(/\s+/g,' ').trim()).digest('hex')
const manifest={version:1,scope:'sample-only',sources:[{source_kind:kind,source_id:id,youtube_id:source.youtube_id,language:'ar',dialect:'unreviewed',authorised:true,permission_reference:'Owner confirmed all Watch/Explore source permissions in this conversation on 2027-01-01',queue_source_revision:revision(all),source_revision:revision(selected),audio_path:option('audio')??'',audio_offset_seconds:start,segments:selected}]}
const output=path.resolve(option('output')??'artifacts/whisperx/sample.json')
if(!output.startsWith(path.resolve('artifacts/whisperx')+path.sep))throw Error('Keep private pilot exports inside artifacts/whisperx')
await mkdir(path.dirname(output),{recursive:true});await writeFile(output,JSON.stringify(manifest,null,2)+'\n')
console.log(JSON.stringify({state:'sample_exported',segments:selected.length,output,productionWrites:false,providerCalls:0}))
