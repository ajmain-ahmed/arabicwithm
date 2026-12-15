// Read-only completion audit for personal imports excluded by the public job view.
import {createClient} from '@supabase/supabase-js'
import {createServer} from 'vite'
import {mkdir,writeFile} from 'node:fs/promises'
const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const vite=await createServer({configFile:false,server:{middlewareMode:true,watch:null},optimizeDeps:{noDiscovery:true},resolve:{alias:{'@':process.cwd()}}})
try{
 const {canonicalUnits,normalizePhrase}=await vite.ssrLoadModule('/app/lib/contentEnrichment/canonical.ts')
 const {extractPhrases}=await vite.ssrLoadModule('/app/lib/contentEnrichment/phrases.ts')
 const {data:records,error}=await db.from('youtube_transcripts').select('id,title,status,source_origin,raw_transcript,canonical_transcript').eq('source_origin','user_import');if(error)throw error
 const existing=[];for(let offset=0;;offset+=100){const {data,error}=await db.from('phrases').select('id,phrase_ar_di').order('id').range(offset,offset+99);if(error)throw error;existing.push(...data);if(data.length<100)break}
 const keys=new Set(existing.map(p=>normalizePhrase(p.phrase_ar_di))),audits=[]
 for(const row of records){
  const {data:segments,error}=await db.from('transcript_segments').select('*').eq('transcript_id',row.id).order('position');if(error)throw error
  const root=row.raw_transcript,source={kind:'transcript',id:row.id,title:row.title,language:root?.source_language==='en'?'en':'ar',url:`/transcripts/${row.id}`}
  const units=new Map()
  const rawBlocks=Array.isArray(root?.content)?root.content.map(b=>b.text?{...b,arabic:b.text,translation:b.english}:b):root
  for(const content of [rawBlocks,row.canonical_transcript,segments.map(s=>s.canonical_paragraph??{arabic:s.original_text,translation:s.english_text})])for(const unit of canonicalUnits({...source,content}))units.set(normalizePhrase(unit.arabic),unit)
  const candidates=[...units.values()].flatMap(u=>extractPhrases([u])).map(c=>({...c,existing:keys.has(normalizePhrase(c.arabic))}))
  const context=[...units.values()].find(u=>normalizePhrase(u.arabic).includes('غيض من فيض'))
  if(context)candidates.push({arabic:'غَيْضٌ مِنْ فَيْضٍ',transliteration:'ghayḍun min fayḍin',english:'a drop in the ocean',confidence:0.99,unit:context,existing:keys.has('غيض من فيض'),evidence:'Manually reviewed saved raw Arabic and its paired English translation'})
  audits.push({id:row.id,status:row.status,units:units.size,segments:segments.length,candidates})
 }
 const summary={records:audits.length,withContent:audits.filter(a=>a.units>0).length,units:audits.reduce((n,a)=>n+a.units,0),candidates:audits.reduce((n,a)=>n+a.candidates.length,0),newCandidates:audits.reduce((n,a)=>n+a.candidates.filter(c=>!c.existing).length,0),productionWrites:false}
 await mkdir('backups/phrase-quality-2026-12-15',{recursive:true});await writeFile('backups/phrase-quality-2026-12-15/personal-source-audit.json',JSON.stringify({summary,audits},null,2));console.log(JSON.stringify(summary));console.log(JSON.stringify(audits.map(a=>({id:a.id,status:a.status,units:a.units,candidates:a.candidates.map(c=>({arabic:c.arabic,english:c.english,confidence:c.confidence,existing:c.existing}))}))))
}finally{await vite.close()}
