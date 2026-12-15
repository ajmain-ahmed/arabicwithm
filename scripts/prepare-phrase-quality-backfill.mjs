// Prepares bounded DML using existing service-only writers/jobs; no schema change.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const dir=process.argv[2]??'backups/phrase-quality-2026-12-15'
const read=async p=>JSON.parse(await readFile(p,'utf8'))
const data=await read(`${dir}/corpus-full/discovery.json`),versions=await read(`${dir}/source-versions.json`)
const lexicon=await read('app/lib/contentEnrichment/phraseLexicon.json'),reviewed=await read('app/lib/contentEnrichment/reviewedExpressions.json'),notes=await read('app/lib/contentEnrichment/usageNotes.json')
const key=s=>s.normalize('NFKC').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/gu,'').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/gu,' ').trim().replace(/(^|\s)و\s+(?=[\u0621-\u064a])/gu,'$1و')
const approved=new Map([...lexicon.map(p=>[key(p.arabic),p]),...reviewed.map(([arabic,transliteration,english,cefr])=>[key(arabic),{arabic,transliteration,english,cefr}])])
const manifest=new Map(data.sourceManifest.flatMap(d=>d.aliases.map(a=>[`${a.kind}:${a.id}`,d.units])))
const records=new Map(versions.filter(v=>manifest.has(`${v.source_kind}:${v.source_id}`)).map(v=>[`${v.source_kind}:${v.source_id}`,{...v,units:manifest.get(`${v.source_kind}:${v.source_id}`),items:[],review:false}]))
if(records.size!==versions.length)throw Error('Incomplete source coverage')
const accepted=[],held=[]
for(const candidate of data.candidates){
 const reference=approved.get(candidate.key)
 if(!reference){held.push(candidate);for(const o of candidate.occurrences){const r=records.get(`${o.source.kind}:${o.source.id}`);if(r)r.review=true}continue}
 const o=candidate.occurrences[0],s=o.source,r=records.get(`${s.kind}:${s.id}`)
 if(!r)throw Error('Unknown source')
 // One contextually checked occurrence, preserving manually curated canonical fields.
 r.items.push({arabic:reference.arabic,transliteration:reference.transliteration,english:reference.english,cefr:reference.cefr??null,confidence:0.99,evidence:notes[candidate.key]??null,unitKey:o.unitKey,sourceArabic:o.arabic,sourceEnglish:o.english,sourceTitle:s.title,parentId:s.parentId,parentTitle:s.parentTitle,sourceUrl:s.url,originalUrl:s.originalUrl,timestamp:o.timestamp,highlight:reference.arabic,wordGlosses:candidate.wordGlosses})
 accepted.push({...candidate,reference})
}
const quote=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb"
await mkdir(`${dir}/sql`,{recursive:true})
await writeFile(`${dir}/before-phrases.json`,JSON.stringify(data.existingSnapshot,null,2))
const changes=data.existingSnapshot.flatMap(p=>{
 const poor=/^(Corpus backfill|Authored phrase|Known fixed expression|lit\.)/.test(p.notes??'')
 const replacement=notes[key(p.phrase_ar_di)]??null
 return poor||(!p.notes&&replacement)?[{id:p.id,notes:replacement,old:p.notes,updated_at:p.updated_at}]:[]
})
await writeFile(`${dir}/sql/notes.sql`,`begin; do $notes$ declare x jsonb; begin for x in select value from jsonb_array_elements(${quote(changes)}) loop
 if not exists(select 1 from phrases where id=(x->>'id')::bigint and updated_at=(x->>'updated_at')::timestamptz and notes is not distinct from (x->>'old')) then raise exception 'Phrase changed; take a fresh snapshot'; end if;
 perform website_write_phrase((x->>'id')::bigint,jsonb_build_object('notes',x->'notes')); end loop; end $notes$; commit;`)
const rows=[...records.values()]
for(let start=0;start<rows.length;start+=500){
 const batch=rows.slice(start,start+500)
 const sql=`begin; do $crawl$ declare x jsonb; j public.content_enrichment_jobs; v text; begin
 for x in select value from jsonb_array_elements(${quote(batch)}) loop
 select version_hash into v from private.enrichment_source_versions where source_kind=x->>'source_kind' and source_id=x->>'source_id';
 if v is distinct from x->>'version_hash' then raise exception 'Source changed; rescan before committing'; end if;
 insert into public.content_enrichment_jobs(source_kind,source_id,source_title,analyser,version_hash,priority) values(x->>'source_kind',x->>'source_id',x->>'source_title','phrases',v,10) on conflict(source_kind,source_id,analyser) do nothing;
 select * into j from public.content_enrichment_jobs where source_kind=x->>'source_kind' and source_id=x->>'source_id' and analyser='phrases' for update;
 if j.last_processed_version=v and j.status in ('completed','warnings') then continue; end if;
 if j.status='processing' and j.lease_until>now() then raise exception 'Source currently leased'; end if;
 update public.content_enrichment_jobs set version_hash=v,status='processing',cursor=0,run_id=gen_random_uuid(),lease_id=gen_random_uuid(),lease_until=now()+interval '10 minutes',error_code=null where id=j.id returning * into j;
 -- Preserve older curated provenance: this additive crawl never retires prior examples.
 if not public.website_commit_enrichment(j.id,j.lease_id,(x->>'units')::integer,false,x->'items',null) then raise exception 'Commit rejected'; end if;
 update public.content_enrichment_jobs set status=case when (x->>'review')::boolean then 'warnings' else 'completed' end,last_processed_version=v,error_code=case when (x->>'review')::boolean then 'manual_phrase_review_required' else null end where id=j.id;
 end loop; end $crawl$; commit;`
 await writeFile(`${dir}/sql/batch-${String(start/500).padStart(3,'0')}.sql`,sql)
}
const summary={generatedAt:new Date().toISOString(),discoveryHash:createHash('sha256').update(JSON.stringify(data)).digest('hex'),sources:rows.length,units:data.units,candidates:data.candidates.length,accepted:accepted.length,newUnique:accepted.filter(p=>!p.existingId).length,held:held.length,notesRemoved:changes.filter(p=>p.old).length,notesWritten:changes.filter(p=>p.notes).length,notesCleared:changes.filter(p=>!p.notes).length,batches:Math.ceil(rows.length/500)}
await writeFile(`${dir}/review.json`,JSON.stringify({summary,accepted,held},null,2));console.log(JSON.stringify(summary))
