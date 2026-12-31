import 'server-only'
import {serviceClient} from '@/app/lib/supabase'
import {attachWordIntervals,wordSlots,type AlignedWord} from '@/app/lib/wordSynchronization'

/** Call only AFTER the existing source publication/owner/Admin guard succeeds.
 * No public endpoint is added; source text stays private in the queue. */
export async function attachSourceWordAlignment<T extends {position:number;tokens:{arabic:string}[]}>(kind:'episode'|'transcript',id:string,segments:T[],language:'ar'|'en'='ar'):Promise<T[]> {
 if(process.env.WORD_ALIGNMENT_ENABLED!=='true')return segments
 let result
 try{result=await serviceClient.rpc('word_alignment_read',{p_kind:kind,p_id:id}).abortSignal(AbortSignal.timeout(1000))}catch{return segments}
 const {data,error}=result??{data:null,error:null}
 if(error){if(error.code!=='42883'&&error.code!=='PGRST202')console.warn('[word alignment] read unavailable',{code:error.code});return segments}
 if(!Array.isArray(data))return segments
 const words:AlignedWord[]=[]
 for(const value of data){
  if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.text!=='string'||typeof value.start!=='number'||typeof value.end!=='number')return segments
  words.push({text:value.text,start:value.start,end:value.end})
 }
 // Reused acoustic results may come from a differently segmented source. Rebuild
 // segment placement from current source text, never cached segment numbers.
 const sourceToken=(token:{arabic:string})=>language==='en'&&'english' in token&&typeof token.english==='string'?token.english:token.arabic
 let plan=segments.map(segment=>({position:segment.position,arabic:segment.tokens.map(sourceToken).join(' ')}))
 if(kind==='transcript'){
  try{
   const {data:source,error}=await serviceClient.from('youtube_transcripts').select('raw_transcript').eq('id',id).eq('status','ready').abortSignal(AbortSignal.timeout(1000)).maybeSingle()
   const raw=source?.raw_transcript
   if(error||!raw||typeof raw!=='object'||Array.isArray(raw)||!Array.isArray(raw.content))return segments
   plan=raw.content.map((line,position)=>({position,arabic:line&&typeof line==='object'&&!Array.isArray(line)?String(line.text??line.arabic??''):''}))
  }catch{return segments}
 }
 try{attachWordIntervals(plan,words)}catch{return segments}
 const groups=new Map<number,AlignedWord[]>();let offset=0
 for(const line of plan){const length=wordSlots(line.arabic).length;groups.set(line.position,words.slice(offset,offset+length));offset+=length}
 return segments.map(segment=>{
  const lineWords=groups.get(segment.position);if(!lineWords)return segment
  try{
   const source=segment.tokens.map(token=>({...token,arabic:sourceToken(token)}))
   const timed=attachWordIntervals(source,lineWords)
   return {...segment,tokens:segment.tokens.map((token,index)=>({...token,word_timings:timed[index].word_timings}))}
  }catch{return segment}
 })
}
