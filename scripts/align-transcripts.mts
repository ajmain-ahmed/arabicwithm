/** Trusted worker, never a browser bundle. Dry-run unless --run is explicit.
 * Node 24: node --env-file=.env.local scripts/align-transcripts.mts --limit=1
 */
import {createClient} from '@supabase/supabase-js'
import {wordSlots,spokenForm} from '../app/lib/wordSynchronization.ts'

const required=['SUPABASE_URL','SUPABASE_SERVICE_KEY']
if(required.some(key=>!process.env[key]))throw Error('Missing server database configuration')
const client=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_SERVICE_KEY!,{auth:{persistSession:false}})
const run=process.argv.includes('--run'),limit=Math.max(1,Math.min(5,Number(process.argv.find(a=>a.startsWith('--limit='))?.split('=')[1])||1))
const {data:stats,error:statsError}=await client.rpc('word_alignment_stats')
if(statsError){console.log(JSON.stringify({state:'migration_required',code:statsError.code}));process.exitCode=1}
else if(!run)console.log(JSON.stringify({state:'dry_run',counts:stats}))
else if(process.env.WORD_ALIGNMENT_ENABLED!=='true'||!process.env.WORD_ALIGNMENT_API_KEY||!process.env.WORD_ALIGNMENT_AUDIO_RESOLVER_URL||!process.env.WORD_ALIGNMENT_AUDIO_TOKEN){
 console.log(JSON.stringify({state:'blocked_configuration',counts:stats}));process.exitCode=1
}else{
 const resolver=new URL(process.env.WORD_ALIGNMENT_AUDIO_RESOLVER_URL)
 if(resolver.protocol!=='https:')throw Error('Audio resolver must use HTTPS')
 const {data:jobs,error}=await client.rpc('word_alignment_claim',{p_limit:limit})
 if(error)throw Error('Unable to claim alignment work')
 for(const job of jobs??[]){
  let dispatched=false
  try{
   const table=job.source_kind==='episode'?'episodes':'youtube_transcripts'
   const {data:source,error:sourceError}=await client.from(table).select(job.source_kind==='episode'?'transcript':'raw_transcript').eq('id',job.source_id).single()
   if(sourceError||!source)throw Error('source_unavailable')
   const raw=source as unknown as Record<string,unknown>
   const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{}
   const transcript=raw.transcript??raw.raw_transcript
   const lines=Array.isArray(transcript)?transcript:Array.isArray(object(transcript).content)?object(transcript).content as unknown[]:object(transcript).scriptBlocks as unknown[]
   if(!Array.isArray(lines))throw Error('source_unavailable')
   const plan=lines.flatMap((line,position)=>{
    const value=object(line)
    const text=job.source_kind==='episode'&&Array.isArray(value.tokens)?value.tokens.map(t=>object(t).arabic??'').join(' '):String(value.text??value.arabic??value.arabicDiacritic??'')
    return wordSlots(text).map(word=>({...word,segment_position:position}))
   })
   if(!plan.length)throw Error('source_unavailable')
   const audio=await fetch(resolver,{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${process.env.WORD_ALIGNMENT_AUDIO_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({source_kind:job.source_kind,source_id:job.source_id,youtube_id:job.youtube_id,revision:job.source_revision}),signal:AbortSignal.timeout(120000)})
   if(!audio.ok||!/^audio\//i.test(audio.headers.get('content-type')??''))throw Error('audio_unavailable')
   const reader=audio.body?.getReader();if(!reader)throw Error('audio_unavailable')
   const chunks:Uint8Array[]=[];let bytes=0
   for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>64*1024*1024){await reader.cancel();throw Error('audio_too_large')}chunks.push(next.value)}
   const {data:allowed,error:beginError}=await client.rpc('word_alignment_begin_request',{p_id:job.id,p_lease:job.lease_id})
   if(beginError||!allowed)throw Error('source_changed')
   const form=new FormData();form.append('file',new Blob(chunks as BlobPart[],{type:audio.headers.get('content-type')!}),'source-audio');form.append('text',job.source_text)
   dispatched=true
   const response=await fetch('https://api.elevenlabs.io/v1/forced-alignment',{method:'POST',redirect:'error',headers:{'xi-api-key':process.env.WORD_ALIGNMENT_API_KEY!},body:form,signal:AbortSignal.timeout(600000)})
   if(!response.ok)throw Error('provider_rejected')
   const result=await response.json()
   if(!Array.isArray(result.words))throw Error('invalid_alignment')
   const words=result.words.filter((word:{text?:string})=>typeof word.text==='string'&&spokenForm(word.text))
   if(words.length!==plan.length)throw Error('alignment_text_mismatch')
   let end=0
   const aligned=words.map((word:{text:string;start:number;end:number},index:number)=>{
    if(spokenForm(word.text)!==spokenForm(plan[index].text)||!Number.isFinite(word.start)||!Number.isFinite(word.end)||word.start<end||word.end<=word.start)throw Error('invalid_alignment')
    end=word.end;return {text:word.text,start:word.start,end:word.end,segment_position:plan[index].segment_position}
   })
   const threshold=Number(process.env.WORD_ALIGNMENT_MAX_LOSS)
   // No uncalibrated confidence cutoff: retained results require acoustic review
   // until an operator supplies a threshold validated against real source audio.
   const reliable=!!process.env.WORD_ALIGNMENT_MAX_LOSS&&Number.isFinite(threshold)&&threshold>=0&&typeof result.loss==='number'&&Number.isFinite(result.loss)&&result.loss<=threshold&&words.every((word:{loss?:number})=>typeof word.loss==='number'&&Number.isFinite(word.loss)&&word.loss<=threshold)
   const {data:committed,error:finishError}=await client.rpc('word_alignment_finish',{p_id:job.id,p_lease:job.lease_id,p_status:reliable?'succeeded':'review',p_words:aligned,p_provider:'elevenlabs-forced-alignment',p_loss:typeof result.loss==='number'?result.loss:null})
   if(finishError||committed!==true)throw Error('result_not_committed')
   console.log(JSON.stringify({state:reliable?'succeeded':'review',job:job.id,words:aligned.length}))
  }catch(error){
   const code=error instanceof Error&&/^(source_unavailable|audio_unavailable|audio_too_large|source_changed|provider_rejected|invalid_alignment|alignment_text_mismatch|result_not_committed)$/.test(error.message)?error.message:dispatched?'request_uncertain':'audio_unavailable'
   await client.rpc('word_alignment_finish',{p_id:job.id,p_lease:job.lease_id,p_status:'failed',p_error:code})
   console.log(JSON.stringify({state:'failed',job:job.id,code}))
  }
 }
 const {data:counts}=await client.rpc('word_alignment_stats');console.log(JSON.stringify({state:'batch_finished',counts}))
}
