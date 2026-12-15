import {createClient} from '@supabase/supabase-js'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const notes=JSON.parse(await readFile('app/lib/contentEnrichment/usageNotes.json','utf8'))
const key=s=>s.normalize('NFKC').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/gu,'').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/gu,' ').trim().replace(/(^|\s)و\s+(?=[\u0621-\u064a])/gu,'$1و')
const rows=[]
for(let offset=0;;offset+=100){const {data,error}=await db.from('phrases').select('*').order('id').range(offset,offset+99);if(error)throw error;rows.push(...data);if(data.length<100)break}
const changes=rows.filter(p=>!p.notes&&notes[key(p.phrase_ar_di)])
console.log(JSON.stringify({phrases:rows.length,proposedNotes:changes.length,apply:process.argv.includes('--apply')}))
if(process.argv.includes('--apply')){
 const dir=`backups/phrase-quality-2026-12-15/notes-${Date.now()}`;await mkdir(dir,{recursive:true});await writeFile(`${dir}/before.json`,JSON.stringify(rows,null,2))
 for(const p of changes){const {data,error}=await db.from('phrases').update({notes:notes[key(p.phrase_ar_di)]}).eq('id',p.id).is('notes',null).eq('updated_at',p.updated_at).select('*');if(error||data.length!==1)throw Error('Phrase changed; resnapshot before retry');const content=({notes,updated_at,...rest})=>JSON.stringify(rest);if(content(data[0])!==content(p))throw Error('Unexpected content change')}
 console.log(JSON.stringify({notesAdded:changes.length,backup:dir}))
}
