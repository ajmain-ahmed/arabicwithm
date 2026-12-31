// Isolated HTTP contract fixture. Production authorization runs unchanged;
// only this child Next process points at these synthetic accounts and records.
import https from 'node:https'
import {randomUUID,createHash} from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'

const reliabilityRules=new Map(),reliabilityHits=[];let reliabilityEmptySearch=false
let expiredMembership=false
let brandMembership='active'
let allowanceBudget = 900000
const allowanceReports = new Map()
const webPort = Number(process.env.AWM_TEST_WEB_PORT ?? 3000)
const backendPort = Number(process.env.AWM_TEST_BACKEND_PORT ?? 4310)
const webUrl = `http://127.0.0.1:${webPort}`
const backendUrl = `https://localhost:${backendPort}`
const fixtureBuild = path.resolve('.next-browser')
if (!fixtureBuild.startsWith(`${process.cwd()}${path.sep}`)) throw new Error('Fixture cache must stay in the workspace.')
if (process.env.AWM_TEST_REUSE_BUILD !== '1') rmSync(fixtureBuild, { recursive: true, force: true })
mkdirSync(fixtureBuild, { recursive: true })
// Production builds clean distDir, so keep fixture TLS outside that directory.
const certificateDir = path.resolve('supabase/.temp', `fixture-tls-${backendPort}`)
mkdirSync(certificateDir, { recursive: true })
const certificate = path.join(certificateDir, 'fixture-cert.pem')
const privateKey = path.join(certificateDir, 'fixture-key.pem')
const openssl = process.env.OPENSSL_PATH ?? (process.platform === 'win32' ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl')
const generated = spawnSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-keyout', privateKey, '-out', certificate, '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' })
if (generated.status !== 0) throw new Error('OpenSSL is required for the local HTTPS media fixture.')

const ids = {
  free: '11111111-1111-4111-8111-111111111111',
  premium: '22222222-2222-4222-8222-222222222222',
  reviewer: '33333333-3333-4333-8333-333333333333',
  admin: '44444444-4444-4444-8444-444444444444',
}
const bookId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const grammarNotes=[
 {id:'12345678-1234-4123-8123-123456789001',rule_key:'adjective-government',title_en:'A governing adjective',title_ar:'إِعْمَالُ الصِّفَةِ الْمُشَبَّهَةِ',rule_cefr:'C1',category:'nahw',explanation:'جَمِيلٌ governs لَوْنُهَا, its raised subject (فَاعِلٌ). The colour is masculine, so the adjective is masculine here.',detail:'Compare the flower with its colour.',confidence:0.95,status:'candidate',example_count:1},
 {id:'12345678-1234-4123-8123-123456789002',rule_key:'ishtighal',title_en:'A fronted noun resumed by a pronoun',title_ar:'الِاشْتِغَالُ',rule_cefr:'C2',category:'nahw',explanation:'The fronted noun is resumed by the pronoun attached to the verb. This is الِاشْتِغَالُ. Trace the pronoun to identify the relationship.',detail:'',confidence:0.8,status:'candidate',example_count:1},
 {id:'12345678-1234-4123-8123-123456789003',rule_key:'agreement',title_en:'Adjective agreement',title_ar:'مُطَابَقَةُ النَّعْتِ',rule_cefr:'A1',category:'nahw',explanation:'An adjective follows the noun it describes in gender and number. Here both words are feminine singular.',detail:'',confidence:0.99,status:'approved',example_count:1},
]
const grammarExamples=grammarNotes.map((note,index)=>({id:`abcdefab-abcd-4abc-8abc-${String(index).padStart(12,'0')}`,grammar_note_id:note.id,arabic:index===0?'الْوَرْدَةُ جَمِيلٌ لَوْنُهَا.':index===1?'زَيْدًا أَكْرَمْتُهُ.':'الْوَرْدَةُ جَمِيلَةٌ.',english:index===0?'The flower has a beautiful colour.':index===1?'Zayd, I honoured him.':'The flower is beautiful.',explanation:note.explanation,highlight:index===0?'جَمِيلٌ لَوْنُهَا':index===1?'زَيْدًا أَكْرَمْتُهُ':'الْوَرْدَةُ جَمِيلَةٌ',source_kind:'chapter',source_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',source_title:'First Chapter',parent_title:'Test Book',source_url:'/admin/books/preview/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',original_url:null,source_timestamp:null,example_cefr:'B2',review_status:note.status==='approved'?'approved':'candidate'}))
const enrichmentJobs=[{id:'87654321-4321-4432-8432-123456789001',source_kind:'chapter',source_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',source_title:'First Chapter',analyser:'grammar',status:'warnings',cursor:12,error_code:'analysis_provider_not_configured'}]
const chapterId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const showId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const metadata = new Map()
const registrations=new Map()
let confirmationRequired=true,profileDelay=0
const handles=new Map(),profiles=new Map(),roles=new Map(),accessAudit=[]
const roleFor=id=>roles.get(id)??(id===ids.admin||(process.env.AWM_TEST_LEARN_CONTINUITY==='1'&&id==='55555555-5555-4555-8555-555555555555')?'admin':id===ids.reviewer?'editor':'user')
const spotlightRequests=[];let spotlightSelection='normal';const rpcLog=[],tableLog=[];let failSearch=false
let failAudioSave = false
let forYouPlayback=false
let discoveryClips=[]
let englishTranscriptSeek=false,englishSubtitleLayout=false
let dataContractClips=null,failForYouRequest=false,englishTranscriptRawOnly=false,englishTranscriptMode=false,spotlightMode=false,spotlightEnglish=true
const manualPremium=new Map(), memoryStarts=new Map(), memorySnapshots=new Map(), memoryReviews=new Map(), ownReviews=new Map(), earned=new Set(), wordTotals=new Map()
const puzzleCompletions = new Set()
const effective=id=>(id===ids.premium&&['active','cancel-at-period-end'].includes(brandMembership))||roleFor(id)==='admin'||manualPremium.get(id)===true
const usage=id=>[...memoryStarts.values()].filter(row=>row.userId===id).length
function account(id) {
  const kind = Object.keys(ids).find(key => ids[key] === id) ?? 'free'
  return { id, aud: 'authenticated', role: 'authenticated', email: registrations.get(id)?.email??`${kind}@fixture.example`, email_confirmed_at: registrations.get(id)?.confirmed===false?null:'2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: { full_name: `${kind} learner`, ...metadata.get(id) }, identities: [] }
}
function authSession(id){const expires=Math.floor(Date.now()/1000)+3600,encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');return {access_token:`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:id,aud:'authenticated',exp:expires,role:'authenticated'})}.${Buffer.from('fixture-signature').toString('base64url')}`,refresh_token:'fixture-refresh',expires_in:3600,expires_at:expires,token_type:'bearer',user:account(id)}}
const content = Array.from({ length: 30 }, (_, i) => ({ paragraph: i + 1, tokens: [{ arabic: 'كِتَابٌ', headword: 'كِتَاب', english: 'book', pos: 'noun', cefr: 'a1' }], translation: `A book. Paragraph ${i + 1}.` }))
if (process.env.AWM_TEST_TOKEN_CASE === '1') {
  content[0].tokens[0] = { ...content[0].tokens[0], arabic: '?????????', english: 'chapter', grammatical_case: { arabic: '?????????', english: 'Nominative' } }
}

let failImportAfter=null
const formDrafts=new Map()
const importJobs=new Map()
const featuredObjects=new Map()
const bookCoverObjects=new Map(),bookCoverWrites=[],bookCoverAttempts=[];let bookCoverFailure='none',bookCoverSaveFailure=false
const tables = {
  email_preferences: [],
  book_release_reminders: [],
  app_notifications: [],
  featured_show_config: [],
  book_audio_progress: [],
  youtube_transcripts: [],
  user_video_library: [],
  transcript_groups: [{id:'5b98c563-5c35-4696-98e1-06aa000eb622',name:'English',parent_id:null}],
  for_you_candidates: [],
  admin_manual_transcripts: [],
  transcript_segments: [],
  books: [{ id: bookId, slug: 'test-book', title: 'Test Book', title_ar: 'كتاب', author: 'Fixture Author', description:'A clear book description.', level: 'A1', tags: [], premium_exempt: false, free_chapter_count: 5 }],
  chapters: [{ id: chapterId, book_id: bookId, slug: 'chapter-1', title: 'First Chapter', chapter_number: 1, content }],
  shows: [{ id: showId, slug: 'test-show', title: 'Test Show', title_ar: 'كتاب', level: 'A1', tags: [] }],
  episodes: Array.from({ length: 4 }, (_, i) => ({ id: `dddddddd-dddd-4ddd-8ddd-ddddddddddd${i}`, show_id: showId, slug: `clip-${i}`, title: `Clip ${i}`, youtube_id: ['abcdefghij0', 'abcdefghij1', 'abcdefghij2', 'abcdefghij3'][i], level: 'A1', tags: [], transcript: [{ timestamp: '0:00', tokens: [{ arabic: '\u0647\u0630\u0627', english: 'this', pos: 'pronoun', cefr: 'a1' }, { arabic: ['\u0643\u062a\u0627\u0628','\u0642\u0644\u0645','\u0628\u064a\u062a','\u0645\u0627\u0621'][i], english: ['book','pen','house','water'][i], pos: 'noun', cefr: 'a1' }], translation: ['This is a book.','This is a pen.','This is a house.','This is water.'][i] }], created_at: '2026-01-01T00:00:00Z' })),
  book_chapter_audio: ['ar', 'en'].map(language => ({ chapter_id: chapterId, language, is_published: true, source_type: 'supabase_storage', storage_bucket: 'audiobooks', storage_path: `fixture/${language}/chapter.wav`, duration_seconds: 60, narrator: 'Fixture Narrator', external_url: null, external_video_id: null })),
}
// Seed discovery metadata before the homepage warms the public library cache.
tables.books = Array.from({ length: 6 }, (_, i) => ({ ...tables.books[0],
  id: i ? `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb${i}` : bookId,
  slug: i ? `layout-book-${i}` : 'test-book', title: i ? `Book ${i + 1}` : 'Test Book',
  category: i < 3 ? 'Mystery' : 'History', tags: i % 2 ? ['Short Reads'] : [],
}))

if (process.env.AWM_TEST_READER_IMPROVEMENTS === '1') {
  tables.chapters.push({
    ...tables.chapters[0],
    id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
    slug: 'chapter-3',
    title: 'Middle Chapter',
    chapter_number: 3,
    is_published: true,
  })
}
tables.chapters.push({ id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', book_id: bookId, slug: 'chapter-6', title: 'Sixth Chapter', chapter_number: 6, content })
function userFromToken(token) { try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub } catch { return null } }
function json(res, data, status = 200) { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)) }
// Real decodable, seekable media lets Chromium verify its actual playback state.
const rate = 8000, sampleCount = rate * 60
const wave = Buffer.alloc(44 + sampleCount * 2)
wave.write('RIFF'); wave.writeUInt32LE(wave.length - 8, 4); wave.write('WAVEfmt ', 8); wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22); wave.writeUInt32LE(rate, 24); wave.writeUInt32LE(rate * 2, 28); wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34); wave.write('data', 36); wave.writeUInt32LE(sampleCount * 2, 40)
for (let i = 0; i < sampleCount; i++) wave.writeInt16LE(Math.round(Math.sin(i * Math.PI * 2 * 220 / rate) * 150), 44 + i * 2)
const audioObjects = new Map(['ar', 'en'].map(language => [`audiobooks/fixture/${language}/chapter.wav`, wave]))
function configureAudiobookAudit(format){
    const second='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    for(const [chapter,index] of [[chapterId,1],[second,2]])for(const language of ['ar','en']){
      const path=`fixture/${language}/chapter-${index}.wav`
      const bytes=Buffer.from(wave.subarray(0,44+rate*(index===1?60:45)*2))
      bytes.writeUInt32LE(bytes.length-8,4);bytes.writeUInt32LE(bytes.length-44,40)
      audioObjects.set(`audiobooks/${path}`,bytes)
      const row={chapter_id:chapter,language,is_published:true,source_type:'supabase_storage',storage_bucket:'audiobooks',storage_path:path,duration_seconds:index===1?60:45,narrator:'Fixture Narrator',external_url:null,external_video_id:null}
      if(format==='bucket')row.storage_path=`audiobooks/${path}`
      if(format==='full')row.storage_path=`${backendUrl}/storage/v1/object/public/audiobooks/${path}`
      if(format==='external'){row.source_type='external_url';row.storage_path=null;row.external_url=`https://127.0.0.1:${backendPort}/fixture-media/audiobooks/${path}`}
      if(format==='youtube'){row.source_type='youtube';row.storage_path=null;row.external_video_id=language==='ar'?'abcdefghij0':'abcdefghij1'}
      tables.book_chapter_audio=tables.book_chapter_audio.filter(r=>r.chapter_id!==chapter||r.language!==language);tables.book_chapter_audio.push(row)
    }
    tables.book_audio_progress=[]
}
if(process.env.AWM_TEST_AUDIO_AUDIT==='1')configureAudiobookAudit()
if(process.env.AWM_TEST_AUDIO_TIMING==='1'){
 tables.book_chapter_audio=tables.book_chapter_audio.filter(row=>row.language==='ar')
 const canonical=value=>Array.isArray(value)?`[${value.map(canonical).join(',')}]`:value&&typeof value==='object'?`{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`:JSON.stringify(value)??'null'
 tables.book_chapter_audio.find(row=>row.language==='ar').timing_data={version:1,contentHash:createHash('sha256').update(canonical(content)).digest('hex'),durationMs:60000,segments:content.map((_,blockIndex)=>({blockIndex,startMs:blockIndex*2000,endMs:blockIndex*2000+1500}))}
 if(process.env.AWM_TEST_BILINGUAL==='1'){
  const arabicAudio=tables.book_chapter_audio.find(row=>row.language==='ar')
  tables.book_chapter_audio.push({...arabicAudio,language:'en',storage_path:'fixture/en/chapter.wav'})
 }
 tables.book_audio_progress.push({user_id:ids.premium,chapter_id:chapterId,language:'ar',position_seconds:25,completed:false})
}
// Optional larger catalogue exercises viewport-gated covers and pagination.
if(process.env.AWM_TEST_WATCH_THUMBNAILS==='1'){
 const original=tables.shows[0]
 for(let i=1;i<12;i++)tables.shows.push({...original,id:`watch-show-${i}`,slug:`watch-show-${i}`,title:`Watch Show ${i}`,cover:`cartoons/watch-show-${i}.webp`})
 const episode=tables.episodes[0]
 for(let i=4;i<36;i++)tables.episodes.push({...episode,id:`watch-episode-${i}`,slug:`watch-episode-${i}`,title:`Watch Episode ${i}`,cover:`episodes/watch-episode-${i}.webp`})
}
const cover = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64')
let failProfilePresets=false
const presetImage=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPY0cYNAANDAUoYZ+SRAAAAAElFTkSuQmCC','base64')
const profilePresetObjects=new Map()
function resetProfilePresets(){
 profilePresetObjects.clear()
 for(const name of ['fox','owl','tea','boat','scroll','lantern','oasis','cat','flower','bird'])profilePresetObjects.set(`profile-pictures/${name}.png`,{bytes:presetImage,type:'image/png'})
 profilePresetObjects.set('profile-pictures/birds/nested.png',{bytes:presetImage,type:'image/png'})
 for(const name of ['oasis','sea'])profilePresetObjects.set(`profile-banners/${name}.png`,{bytes:presetImage,type:'image/png'})
}
resetProfilePresets()
function configureFeaturedCarousel(){
    featuredObjects.clear();tables.featured_show_config=[]
    tables.shows=tables.shows.filter(show=>!show.slug.startsWith('hero-fixture-'))
    for(let i=0;i<5;i++){
      const id=`77777777-7777-4777-8777-77777777777${i}`,slug=`hero-fixture-${i}`
      tables.shows.push({id,slug,title:`Hero Fixture ${i}`,level:'A1',tags:[]})
      featuredObjects.set(`featured/${slug}.webp`,{bytes:cover,type:'image/webp',updated_at:'2026-01-01T00:00:00Z'})
      for(const width of [828,1600])featuredObjects.set(`variants/featured/${slug}-${width}.avif`,{bytes:cover,type:'image/webp',updated_at:'2026-01-01T00:00:00Z'})
      tables.featured_show_config.push({show_id:id,storage_path:`featured/${slug}.webp`,position_x:20+i*10,position_y:30+i*10,updated_at:'2026-01-01T00:00:00Z'})
    }
    profiles.set(ids.free,{is_public:true,share_reading:false})
}
if(process.env.AWM_FEATURED_CAROUSEL_FIXTURE==='1')configureFeaturedCarousel()
const backend = https.createServer({ key: readFileSync(privateKey), cert: readFileSync(certificate) }, async (req, res) => {
 try {
  res.setHeader('Access-Control-Allow-Origin', webUrl)
  res.setHeader('Access-Control-Allow-Headers', 'authorization, apikey, x-client-info, content-type, content-profile, accept-profile, range, prefer, accept, x-supabase-api-version, x-upsert')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD')
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
  const url = new URL(req.url, backendUrl)
  if(url.pathname==='/fixture/reliability'){
   const chunks=[];for await(const chunk of req)chunks.push(chunk)
   const value=JSON.parse(Buffer.concat(chunks).toString()||'{}')
   if(value.reset){reliabilityRules.clear();reliabilityHits.length=0;reliabilityEmptySearch=false}
   if(value.emptySearch!==undefined)reliabilityEmptySearch=value.emptySearch
   if(value.publicTranscript){
    const id='abababab-abab-4bab-8bab-abababababab'
    tables.youtube_transcripts=tables.youtube_transcripts.filter(row=>row.id!==id)
    tables.transcript_segments=tables.transcript_segments.filter(row=>row.transcript_id!==id)
    tables.youtube_transcripts.push({id,youtube_id:'abcdefghij0',title:'Reliability transcript',channel:'Fixture',provider:'manual',status:'ready',translation_status:'ready',searchable:true,explore_published:true,source_origin:'website_admin_transcript',raw_transcript:{source_language:'ar'},updated_at:'2026-11-09T00:00:00Z'})
    tables.transcript_segments.push({id:500001,transcript_id:id,position:0,original_text:'Published fixture sentence',english_text:'Published fixture translation',start_seconds:0,end_seconds:20})
   }
   for(const rule of value.rules??[])reliabilityRules.set(rule.path,{...rule})
   return json(res,{hits:reliabilityHits})
  }
  const fault=reliabilityRules.get(url.pathname)
  if(fault)reliabilityHits.push({path:url.pathname,method:req.method,at:Date.now(),failed:fault.remaining!==0})
  if(fault&&fault.remaining!==0){
   if(fault.remaining>0)fault.remaining--
   if(fault.delay)await new Promise(resolve=>setTimeout(resolve,fault.delay))
   if(fault.hang)return
   if(fault.status)return json(res,{code:fault.code??'PGRST001',message:'Injected backend connection failure'},fault.status)
  }

  const chunks = []; for await (const chunk of req) chunks.push(chunk)
  let body = {}; try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}') } catch {}
  const userId = userFromToken((req.headers.authorization ?? '').replace(/^Bearer /, ''))
  if(url.pathname==='/youtube/v3/videos'){
    const id=url.searchParams.get('id')
    return json(res,{items:[{id,snippet:{title:'Fixture Arabic video',channelTitle:'Fixture channel'},contentDetails:{duration:'PT5M',contentRating:{ytRating:'ytUnspecified'}},status:{privacyStatus:'public',uploadStatus:'processed',liveBroadcastContent:'none'}}]})
  }
  if(url.pathname==='/fixture/listen-discovery'){
    tables.book_chapter_audio=[]
    tables.book_audio_progress=[]
    return json(res,{})
  }
  if(url.pathname==='/fixture/book-release'){
    if(body.reset){
      tables.books=tables.books.filter(book=>book.slug==='test-book'||book.slug.startsWith('layout-book-')).map(book=>({...book,is_completed:true}))
      tables.chapters=tables.chapters.filter(chapter=>tables.books.some(book=>book.id===chapter.book_id))
      tables.book_chapter_audio=tables.book_chapter_audio.filter(audio=>tables.chapters.some(chapter=>chapter.id===audio.chapter_id))
      tables.book_release_reminders=[];tables.app_notifications=[]
      metadata.set(ids.free,{my_list_books:['test-book'],book_progress:{'test-book':{chapterSlug:'chapter-1',page:3,totalPages:10,updatedAt:'2026-11-03T12:00:00Z'}}})
    }
    if(body.seedBookSlug){
      const book=tables.books.find(book=>book.slug===body.seedBookSlug)
      if(!book)return json(res,{message:'Book not found'},404)
      for(const number of [1,2]){
        const id=randomUUID()
        tables.chapters.push({id,book_id:book.id,slug:`private-chapter-${number}`,title:`Private Chapter ${number}`,chapter_number:number,content})
        for(const language of number===1?['ar','en']:['ar'])tables.book_chapter_audio.push({chapter_id:id,language,is_published:true,source_type:'supabase_storage',storage_bucket:'audiobooks',storage_path:`fixture/${language}/chapter.wav`,duration_seconds:60,narrator:'Fixture Narrator'})
      }
      metadata.set(ids.free,{my_list_books:[book.slug],book_progress:{[book.slug]:{chapterSlug:'private-chapter-1',page:3,totalPages:10,updatedAt:'2026-11-03T12:00:00Z'}}})
    }
    return json(res,{reminders:tables.book_release_reminders,notifications:tables.app_notifications,books:tables.books})
  }
  if(url.pathname==='/fixture/book-exempt'){
    const targets=[['ad76c3ab-177b-4180-99ce-bfd7facabb10','bos3','Bolder Deeds'],['e4ba3b2a-1a62-45ad-a2bb-1eff8a36fed7','bos1','Lord of The Boy'],['f3b08eae-fdfc-4746-81b9-7b7d5088ff69','bos2','The Fragrant Scent'],['6fb6426f-2d56-44e0-88f6-86c39e3d1f18','bpd','Between People & Days']]
    if(body.reset){
      tables.books=tables.books.filter(book=>!targets.some(([id])=>id===book.id)).map(book=>({...book,premium_exempt:false}))
      tables.chapters=tables.chapters.filter(chapter=>tables.books.some(book=>book.id===chapter.book_id))
      tables.book_chapter_audio=tables.book_chapter_audio.filter(audio=>tables.chapters.some(chapter=>chapter.id===audio.chapter_id))
      metadata.delete(ids.free)
    }
    if(body.seed){
      const existing=tables.books.find(book=>book.slug==='layout-book-1');existing.premium_exempt=true
      for(const [id,slug,title] of [...targets,[existing.id,existing.slug,existing.title]]){
        if(!tables.books.some(book=>book.id===id))tables.books.push({...tables.books[0],id,slug,title,description:'A meaningful description for this canonical fixture book.',premium_exempt:true,is_completed:true})
        let chapter=tables.chapters.find(chapter=>chapter.book_id===id)
        if(!chapter){chapter={id:randomUUID(),book_id:id,slug:'chapter-99',title:'Late Chapter',chapter_number:99,content};tables.chapters.push(chapter)}
        for(const language of ['ar','en'])if(!tables.book_chapter_audio.some(audio=>audio.chapter_id===chapter.id&&audio.language===language))tables.book_chapter_audio.push({chapter_id:chapter.id,language,is_published:true,source_type:'supabase_storage',storage_bucket:'audiobooks',storage_path:`fixture/${language}/chapter.wav`,duration_seconds:60,narrator:'Fixture Narrator'})
      }
      metadata.set(ids.free,{my_list_books:targets.map(([,slug])=>slug),book_progress:{bos1:{chapterSlug:'chapter-99',page:3,totalPages:10,language:'ar',updatedAt:'2026-11-03T12:00:00Z'}}})
    }
    if(body.normalExempt!==undefined)tables.books.find(book=>book.slug==='test-book').premium_exempt=body.normalExempt
    return json(res,{positions:tables.book_audio_progress})
  }
  if(url.pathname==='/fixture/profile-presets'){
    if(body.reset){resetProfilePresets();failProfilePresets=false}
    if(body.fail!==undefined)failProfilePresets=body.fail
    if(body.emptyBanners)for(const key of profilePresetObjects.keys())if(key.startsWith('profile-banners/'))profilePresetObjects.delete(key)
    if(body.add)profilePresetObjects.set(body.add,{bytes:presetImage,type:'image/png'})
    return json(res,{})
  }
  if(url.pathname==='/fixture/featured-carousel'){configureFeaturedCarousel();return json(res,{})}
  if(url.pathname==='/fixture/admin-audit'){
    for (const chapter of tables.chapters) if(Array.isArray(chapter.content)) for(const block of chapter.content) for(const token of block.tokens??[]) token.entry_type??='word'
    tables.phrases=[{id:1,phrase_ar_di:'?????????',phrase_tr:'marhaban',english:'Hello',cefr:'a1',notes:'Audit phrase'}]
    tables.hanswehr_dictionary=[{id:1,word:'??????',definition:'book'}]
    tables.content_suggestions=[{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',author_id:ids.reviewer,content_type:'book',parent_id:bookId,target_id:chapterId,line_index:0,location:'Test Book / First Chapter',original_block:content[0],original_arabic:'???????',original_english:'A book.',suggested_arabic:null,suggested_english:'A volume.',comment:'Audit suggestion',reason:'Clarification',status:'pending',created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-01T00:00:00Z'}]
    return json(res,{})
  }
  if(url.pathname==='/fixture/featured'){
    featuredObjects.clear();tables.featured_show_config=[]
    featuredObjects.set('featured/test-show.webp',{bytes:cover,type:'image/webp',updated_at:'2026-01-01T00:00:00Z'})
    featuredObjects.set('featured/ORPHAN.webp',{bytes:cover,type:'image/webp',updated_at:'2026-01-01T00:00:00Z'})
    return json(res,{})
  }
  if(url.pathname==='/fixture/publication'&&process.env.AWM_TEST_CHAPTER_PUBLICATION==='1'){const chapter=tables.chapters.find(row=>row.slug===body.slug);if(chapter&&typeof body.published==='boolean')chapter.is_published=body.published;return json(res,{chapters:tables.chapters.map(({id,slug,is_published})=>({id,slug,is_published})),contentDigest:createHash('sha256').update(JSON.stringify(tables.chapters.map(c=>c.content))).digest('hex')})}
  if(url.pathname==='/fixture/reader-pagination'){tables.chapters[0].content=Array.from({length:body.blocks??120},(_,i)=>({paragraph:i+1,tokens:[{arabic:'\u0627\u0644\u0643\u062a\u0627\u0628',english:'book',pos:'noun',cefr:'a1'}],translation:`Reader block ${i+1}.`}));return json(res,{})}
  if(url.pathname==='/fixture/audiobook-audit'){configureAudiobookAudit(body.format);return json(res,{})}
  if(url.pathname==='/fixture/website-update') {
    const second='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    for(const language of ['ar','en']) if(!tables.book_chapter_audio.some(row=>row.chapter_id===second&&row.language===language)) tables.book_chapter_audio.push({...tables.book_chapter_audio.find(row=>row.language===language),chapter_id:second})
    return json(res,{})
  }
  if(url.pathname==='/fixture/mobile-more'){configureMobileMore();return json(res,{})}
  if(url.pathname==='/fixture/book-cover-state'){
    if(body.failure!==undefined)bookCoverFailure=body.failure
    if(body.failSave!==undefined)bookCoverSaveFailure=body.failSave
    return json(res,{attempts:bookCoverAttempts,contentDigest:createHash('sha256').update(JSON.stringify({chapters:tables.chapters,audio:tables.book_chapter_audio})).digest('hex'),writes:bookCoverWrites,objects:[...bookCoverObjects].map(([name,value])=>({name,hash:createHash('sha256').update(value.bytes).digest('hex')})),books:tables.books.map(({id,slug,cover,is_completed,title,description})=>({id,slug,cover,is_completed,title,description}))})
  }
  if(url.pathname==='/fixture/metadata-localisation'){tables.content_localisations=[];return json(res,{})}
  if(url.pathname==='/fixture/localisation'){
    tables.books[0].title_ar='كِتَابُ الْأَمْثَالِ'
    tables.books[0].category='Non-Fiction'
    tables.shows[0].category='Action'
    return json(res,{})
  }
  if(url.pathname==='/fixture/member-branding'){brandMembership=body.state||'active';return json(res,{})}
  if(url.pathname==='/fixture/expired-membership'){expiredMembership=Boolean(body.expired);return json(res,{})}
  if(url.pathname==='/fixture/spotlight'){englishTranscriptMode=false;englishSubtitleLayout=false;spotlightMode=true;spotlightSelection=body.selection??'normal';spotlightRequests.length=0;tables.admin_manual_transcripts=Array.from({length:4},(_,i)=>({transcript_id:`99999999-9999-4999-8999-99999999999${i+4}`,group_id:'5b98c563-5c35-4696-98e1-06aa000eb622'}));spotlightEnglish=body.english!==false;tables.transcript_groups=[{id:'5b98c563-5c35-4696-98e1-06aa000eb622',name:'English'},{id:'77777777-7777-4777-8777-777777777778',name:'Imports'},{id:'77777777-7777-4777-8777-777777777779',name:'Stories'}];rpcLog.length=0;return json(res,{})}
  if(url.pathname==='/fixture/english-for-you'){
    englishTranscriptSeek=Boolean(body.seek);englishSubtitleLayout=Boolean(body.subtitleLayout);englishTranscriptMode=true;englishTranscriptRawOnly=Boolean(body.rawTranslationOnly);spotlightMode=true;rpcLog.length=0;tableLog.length=0
    const root='5b98c563-5c35-4696-98e1-06aa000eb622',child='77777777-7777-4777-8777-777777777775'
    tables.transcript_groups=[{id:root,name:'Renamed English',parent_id:null},{id:child,name:'Nested examples',parent_id:root}]
    tables.admin_manual_transcripts=Array.from({length:4},(_,i)=>({transcript_id:`99999999-9999-4999-8999-99999999999${i+4}`,group_id:child}))
    const example=JSON.parse(readFileSync('e2e/english-for-you-data.json','utf8'))
    const subtitleExamples=englishSubtitleLayout?JSON.parse(readFileSync('e2e/english-upload-subtitle-data.json','utf8')).segments:null
    for(let i=4;i<8;i++){
      const id=`99999999-9999-4999-8999-99999999999${i}`
      const content=subtitleExamples??Array.from({length:englishTranscriptSeek?10:4},(_,position)=>englishTranscriptSeek?{...example,translation:example.translation+' '+position,tokens:example.tokens.map((token,index)=>index?token:{...token,english:'Sentence '+position,arabic:token.arabic+' '+position})}:example)
      tables.youtube_transcripts=tables.youtube_transcripts.filter(row=>row.id!==id)
      tables.transcript_segments=tables.transcript_segments.filter(row=>row.transcript_id!==id)
      tables.youtube_transcripts.push({id,status:'ready',explore_published:true,source_origin:'website_admin_transcript',raw_transcript:englishSubtitleLayout?{content}:{source_language:'en',content}})
      tables.transcript_segments.push(...content.map((canonical,position)=>({id:100+i*10+position,transcript_id:id,position,original_text:englishSubtitleLayout?canonical.translation:example.translation,english_text:englishSubtitleLayout?canonical.translation:example.translation,start_seconds:englishSubtitleLayout?canonical.start_seconds:position*15,end_seconds:englishSubtitleLayout?canonical.end_seconds:(position+1)*15,canonical_paragraph:englishTranscriptRawOnly?{tokens:canonical.tokens}:canonical})))
    }
    return json(res,{})
  }
  if(url.pathname==='/fixture/video-import-ready'){
    const row=tables.youtube_transcripts.find(row=>row.id===body.id)
    if(!row)return json(res,{message:'Import not found'},404)
    const paragraph={tokens:[{pos:'interjection',arabic:'مَرْحَبًا',english:'hello',headword:null,entry_type:'word',transliteration:'marḥaban'}],timestamp:'00:00',translation:'Hello.',paragraph:1}
    Object.assign(row,{status:'ready',translation_status:'ready',quality_notes:['Sentence timestamps are AI estimates.'],canonical_transcript:[paragraph],updated_at:new Date().toISOString()})
    tables.transcript_segments=tables.transcript_segments.filter(segment=>segment.transcript_id!==row.id)
    tables.transcript_segments.push({id:900001,transcript_id:row.id,position:0,original_text:'مَرْحَبًا',english_text:'Hello.',start_seconds:0,end_seconds:2,canonical_paragraph:paragraph})
    return json(res,{id:row.id})
  }
  if(url.pathname==='/fixture/request-log')return json(res,{rpc:rpcLog,tables:tableLog,spotlight:spotlightRequests})
  if(url.pathname==='/fixture/search-failure'){failSearch=body.fail;return json(res,{})}
  if (url.pathname === '/fixture/audio-save-failure') { failAudioSave = Boolean(body.fail); return json(res, {}) }
  if(url.pathname==='/fixture/import-failure'){failImportAfter=body.after??null;return json(res,{})}
  if(url.pathname==='/fixture/reset-overhaul'){failImportAfter=null;formDrafts.clear();importJobs.clear();handles.clear();profiles.clear();roles.clear();accessAudit.length=0;manualPremium.clear();memoryStarts.clear();memorySnapshots.clear();memoryReviews.clear();ownReviews.clear();earned.clear();wordTotals.clear();metadata.clear();tables.youtube_transcripts.length=0;tables.user_video_library.length=0;tables.transcript_groups.length=0;tables.admin_manual_transcripts.length=0;tables.transcript_segments.length=0;return json(res,{})}
  if(url.pathname==='/fixture/word-search'){
    const words=['\u0643\u062a\u0627\u0628','\u0645\u062f\u0631\u0633\u0629','\u062c\u0645\u064a\u0644','\u0633\u0631\u064a\u0639','\u0637\u0639\u0627\u0645','\u0643\u0628\u064a\u0631','\u0635\u063a\u064a\u0631','\u0637\u0631\u064a\u0642','\u0645\u062f\u064a\u0646\u0629','\u0639\u0644\u0645']
    tables.episodes.forEach(episode=>{episode.transcript=[{timestamp:'0:00',tokens:words.map((arabic,i)=>({arabic,lemma:arabic,headword:arabic,english:`Meaning ${i}`,pos:'noun',cefr:'a1'})),translation:'Stored fixture example.'}]})
    return json(res,{})
  }
  if(url.pathname==='/fixture/dynamic-for-you'){
    for(const video of tables.youtube_transcripts){
      for(const [index,start] of [180,480,900,30,90].entries()){
        const tokens=[{arabic:'\u0643\u0650\u062a\u064e\u0627\u0628',english:'book',start_seconds:start,end_seconds:start+5},{arabic:'\u062c\u064e\u062f\u0650\u064a\u062f',english:'new',start_seconds:start+5,end_seconds:start+10}]
        const position=index+3
        video.raw_transcript.content[position]={tokens}
        tables.transcript_segments.push({id:10000+tables.transcript_segments.length,position,transcript_id:video.id,start_seconds:start,end_seconds:start+10,original_text:'\u0643\u062a\u0627\u0628 \u062c\u062f\u064a\u062f',english_text:`Minute ${start/60}`,tokens})
      }
    }
    return json(res,{})
  }
  if(url.pathname==='/fixture/for-you-discovery'){
    dataContractClips=null
    discoveryClips=Array.from({length:25},(_,i)=>({video:{id:`88888888-8888-4888-8888-${String(i).padStart(12,'0')}`,youtube_id:`discovery${String(i).padStart(2,'0')}`,title:`Discovery ${i}`,channel:'Fixture'},clip_start_ms:0,clip_end_ms:12000,segments:[{id:10000+i,position:0,start_seconds:0,end_seconds:12,original_text:'\u0647\u0630\u0627 \u0643\u062a\u0627\u0628 \u062c\u062f\u064a\u062f \u0645\u0641\u064a\u062f \u062c\u062f\u0627',english_text:`Discovery sentence ${i}`,source_tokens:['\u0647\u0630\u0627','\u0643\u062a\u0627\u0628','\u062c\u062f\u064a\u062f','\u0645\u0641\u064a\u062f','\u062c\u062f\u0627'].map(arabic=>({arabic,english:'word'}))}]}))
    return json(res,{})
  }
  if(url.pathname==='/fixture/for-you-data'){
    const samples=JSON.parse(readFileSync('app/lib/fixtures/forYouAffectedCandidates.json','utf8'))
    failForYouRequest=body.fail===true
    const group='77777777-7777-4777-8777-777777777770'
    tables.transcript_groups=[{id:'5b98c563-5c35-4696-98e1-06aa000eb622',name:'English',parent_id:null},{id:group,name:'Fallback sources'}]
    tables.youtube_transcripts=samples.map(s=>{const content=[];content[s.position]={tokens:s.source_tokens};return {id:s.transcript_id,status:'ready',explore_published:true,source_origin:'website_admin_transcript',raw_transcript:{content}}})
    tables.transcript_segments=samples.map(s=>({...s,transcript_id:s.transcript_id}))
    dataContractClips=samples.map(s=>({video:{id:s.transcript_id,youtube_id:s.youtube_id,title:s.title,channel:null},clip_start_ms:s.start_seconds*1000,clip_end_ms:s.end_seconds*1000,segments:[{...s,source_tokens:undefined}]}))
    dataContractClips.unshift({video:{id:'99999999-9999-4999-8999-999999999998',youtube_id:'badclip0000'},clip_start_ms:0,clip_end_ms:10000,segments:[{id:999998,position:0,original_text:'bad',start_seconds:0,end_seconds:10,canonical_paragraph:null}]})
    return json(res,{ok:true})
  }
  if(url.pathname==='/fixture/for-you-playback'){
    dataContractClips=null
    discoveryClips=[]
    forYouPlayback=true
    tables.transcript_groups=[{id:'5b98c563-5c35-4696-98e1-06aa000eb622',name:'English',parent_id:null},{id:'77777777-7777-4777-8777-777777777770',name:'Fixture A'},{id:'77777777-7777-4777-8777-777777777771',name:'Fixture B'}]
    for(let i=0;i<7;i++){
      const id=`99999999-9999-4999-8999-99999999999${i}`
      const segments=[{id:800+i*10,position:0,start_seconds:375,end_seconds:390,original_text:'Earlier sentence',english_text:'Earlier sentence',tokens:[{arabic:'سَابِقٌ',english:'earlier'}]},
      {id:801+i*10,position:1,start_seconds:495,end_seconds:505,original_text:'Opening sentence',english_text:'Opening sentence',tokens:[{arabic:'كِتَابٌ',english:'book',start_seconds:495,end_seconds:500},{arabic:'جَدِيدٌ',english:'new',start_seconds:500,end_seconds:505}]},
      {id:802+i*10,position:2,start_seconds:505,end_seconds:522,original_text:'Later sentence',english_text:'Later sentence',tokens:[{arabic:'قَلَمٌ',english:'pen'}]}]
      if(process.env.AWM_TEST_WORD_ALIGNMENT==='1')segments[2].original_text='Later sentence with speech'
      tables.youtube_transcripts=tables.youtube_transcripts.filter(row=>row.id!==id)
      tables.transcript_segments=tables.transcript_segments.filter(row=>row.transcript_id!==id)
      tables.youtube_transcripts.push({id,status:'ready',explore_published:true,source_origin:'website_admin_transcript',raw_transcript:{content:segments.map(segment=>({tokens:segment.tokens,...(process.env.AWM_TEST_WORD_ALIGNMENT==='1'?{text:segment.tokens.map(token=>token.arabic).join(' ')}:{})}))}})
      tables.transcript_segments.push(...segments.map(segment=>({...segment,transcript_id:id})))
    }
    return json(res,{})
  }
  if(url.pathname==='/fixture/standalone-transcripts'){
    const raw={content:[{text:'مرحبا',offset:1234,duration:5000,english:'Hello',tokens:[{arabic:'مرحبا',english:'hello',pos:'noun',headword:'مرحبا',entry_type:'word',transliteration:'marhaban'}]}]}
    const id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    tables.youtube_transcripts.push({id,youtube_id:'ZBynl03Vp-w',canonical_url:'https://www.youtube.com/watch?v=ZBynl03Vp-w',title:'Existing standalone transcript',channel:'Original channel',thumbnail:`${backendUrl}/storage/v1/object/public/covers/test.webp`,provider:'manual',source_origin:'website_admin_transcript',episode_id:null,status:'ready',translation_status:'ready',searchable:true,raw_transcript:raw,duration_seconds:10,created_at:'2026-10-07T00:00:00Z',updated_at:'2026-10-07T00:00:00Z'})
    tables.transcript_segments.push({id:1,transcript_id:id,position:0,start_seconds:1.234,end_seconds:6.234,original_text:'مرحبا',english_text:'Hello'})
    if(process.env.AWM_TEST_TRANSCRIPT_BULK==='1'){const second='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeef';tables.youtube_transcripts.push({...tables.youtube_transcripts.at(-1),id:second,youtube_id:'BULKTEST001',title:'Second standalone transcript'});tables.admin_manual_transcripts.push({transcript_id:id,group_id:null},{transcript_id:second,group_id:null})}
    return json(res,{})
  }
  if(url.pathname==='/fixture/gemini-enrichment-legacy'){
    const row=tables.youtube_transcripts.find(row=>row.error_code==='request_uncertain')
    row.raw_transcript={lang:'ar',content:[{text:'fixture',english:'Hello',offset:0,duration:1000}]}
    row.provider_job_id='saved-acquisition';row.enrichment_retry_kind='legacy'
    return json(res,{id:row.id})
  }
  if(url.pathname==='/fixture/app-imports'){
    const groupId='77777777-7777-4777-8777-777777777779'
    if(!tables.transcript_groups.some(row=>row.id===groupId)){
      tables.transcript_groups.push({id:'77777777-7777-4777-8777-777777777778',name:'Imported',parent_id:null,system_key:'imported'})
      tables.transcript_groups.push({id:groupId,name:'Imports',parent_id:null,system_key:'app_imports'})
    }
    const existing=tables.youtube_transcripts.filter(row=>row.source_origin==='user_import'&&row.status==='ready').length
    const canonical=[{tokens:[{pos:'interjection',arabic:'\u0645\u064e\u0631\u0652\u062d\u064e\u0628\u064b\u0627',english:'hello',headword:null,entry_type:'word',transliteration:'marhaban'}],timestamp:'00:01',translation:'Hello',paragraph:1}]
    for(let i=existing+1;i<=existing+(body.count??35);i++){
      const id=`99999999-9999-4999-8999-${String(i).padStart(12,'0')}`,youtube_id=`IMPT${String(i).padStart(7,'0')}`
      tables.youtube_transcripts.push({id,youtube_id,canonical_url:`https://www.youtube.com/watch?v=${youtube_id}`,title:`App import ${String(i).padStart(2,'0')}`,channel:'Arabic fixture',thumbnail:`${backendUrl}/storage/v1/object/public/covers/test.webp`,provider:'gemini',source_origin:'user_import',status:'ready',translation_status:'ready',canonical_transcript:canonical,raw_transcript:{lang:'ar',content:[{text:canonical[0].tokens[0].arabic,offset:1000,duration:2000,english:'Hello'}]},duration_seconds:null,searchable:false,explore_published:false,created_at:new Date(Date.parse('2026-11-02T00:00:00Z')+i*1000).toISOString(),updated_at:'2026-11-02T00:00:00Z'})
      tables.admin_manual_transcripts.push({transcript_id:id,group_id:groupId})
    }
    if(!existing){const id='99999999-9999-4999-8999-999999999998';tables.youtube_transcripts.push({id,youtube_id:'IMPTFAIL001',canonical_url:'https://www.youtube.com/watch?v=IMPTFAIL001',title:'Failed app import',provider:'gemini',source_origin:'user_import',status:'failed',error_code:'request_uncertain',canonical_transcript:null,raw_transcript:null,searchable:false,explore_published:false,created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-01T00:00:00Z'});tables.admin_manual_transcripts.push({transcript_id:id,group_id:groupId})}
    return json(res,{groupId,canonical})
  }
  if(url.pathname==='/fixture/earned'){earned.add(body.userId);wordTotals.set(body.userId,body.words??100);return json(res,{})}
  if (url.pathname.startsWith('/auth/v1/admin/users/')) {
    const id=url.pathname.split('/').at(-1)
    if(req.method==='PUT')metadata.set(id,{...metadata.get(id),...body.user_metadata})
    return json(res, { user: account(id) })
  }
  if(url.pathname==='/fixture/for-you-allowance'){if(req.method==='POST'){allowanceBudget=body.remainingMs??900000;allowanceReports.clear()}return json(res,{remainingMs:Math.max(0,allowanceBudget-Math.max(0,...allowanceReports.values()))})}
  if(url.pathname==='/fixture/registration'){
    if(typeof body.confirmationRequired==='boolean')confirmationRequired=body.confirmationRequired
    if(typeof body.profileDelay==='number')profileDelay=body.profileDelay
    if(body.confirmEmail)for(const row of registrations.values())if(row.email===body.confirmEmail)row.confirmed=true
    return json(res,{ok:true})
  }
  if(url.pathname==='/auth/v1/signup'){
    const id=randomUUID();registrations.set(id,{email:body.email,password:body.password,confirmed:!confirmationRequired})
    return json(res,confirmationRequired?{user:account(id)}:authSession(id))
  }
  if (url.pathname === '/auth/v1/user') {
    if (req.method === 'PUT' && userId) metadata.set(userId, { ...metadata.get(userId), ...body.data })
    return userId ? json(res, account(userId)) : json(res, { message: 'Auth session missing!' }, 401)
  }
  if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
    if(url.searchParams.get('grant_type')==='refresh_token'){
      const id=String(body.refresh_token??'').replace(/^fixture-refresh:/,'')
      return Object.values(ids).includes(id)?json(res,authSession(id)):json(res,{message:'Invalid refresh token'},400)
    }
    const id = [...Object.values(ids),...registrations.keys()].find(id => account(id).email === body.email)
    if (!id) return json(res,{message:'Invalid credentials'},400)
    const registration=registrations.get(id)
    if(registration&&!registration.confirmed)return json(res,{message:'Email not confirmed',error_code:'email_not_confirmed'},400)
    if(registration&&registration.password!==body.password)return json(res,{message:'Invalid credentials'},400)
    return json(res,authSession(id))
  }
  if (url.pathname === '/auth/v1/logout') return json(res, {})
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    if(url.pathname.endsWith('/set_book_release_reminder')){
      if(!userId)return json(res,{message:'Sign in'},401)
      const book=tables.books.find(row=>row.id===body.p_book_id)
      if(!book)return json(res,{message:'Book not found'},400)
      const reminder=tables.book_release_reminders.find(row=>row.book_id===book.id&&row.user_id===userId)
      if(body.p_subscribe&&!book.is_completed&&!reminder)tables.book_release_reminders.push({user_id:userId,book_id:book.id,created_at:new Date().toISOString(),fulfilled_at:null})
      if(!body.p_subscribe&&reminder&&!reminder.fulfilled_at)tables.book_release_reminders=tables.book_release_reminders.filter(row=>row!==reminder)
      return json(res,tables.book_release_reminders.some(row=>row.book_id===book.id&&row.user_id===userId&&!row.fulfilled_at))
    }
    let rpc = url.pathname.split('/').at(-1)
    // Synthetic clock contract only: these are supplied test timestamps,
    // never an audio-alignment algorithm or production timing estimates.
    if(rpc==='word_alignment_read'&&process.env.AWM_TEST_WORD_ALIGNMENT==='1'){
      if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
      const secondWord=tables.episodes.find(row=>row.id===body.p_id)?.transcript?.[0]?.tokens?.[1]?.arabic??'كتاب'
      return json(res,body.p_kind==='episode'?
        [{text:'هذا',start:.2,end:.5,segment_position:0},{text:secondWord,start:.8,end:1.1,segment_position:0}]:
        [{text:'سَابِقٌ',start:375.2,end:375.5,segment_position:0},{text:'كِتَابٌ',start:495.2,end:495.5,segment_position:1},{text:'جَدِيدٌ',start:495.8,end:496.1,segment_position:1},{text:'قَلَمٌ',start:505.2,end:505.5,segment_position:2}])
    }
    if (rpc === 'complete_word_search') {
      if (req.headers.authorization !== 'Bearer fixture-service-key') return json(res, { message: 'Forbidden' }, 403)
      const key = `${body.p_user_id}:${body.p_completion_id}`
      const duplicate = puzzleCompletions.has(key)
      puzzleCompletions.add(key)
      return json(res, { duplicate })
    }
    rpcLog.push(rpc)
    if(process.env.AWM_TEST_FULL_RELIABILITY==='1'&&rpc==='website_read_canonical_grammar'){
      if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
      const note=grammarNotes.find(row=>row.id===body.p_id&&row.status==='approved'&&!row.merged_into)
      if(!note)return json(res,null)
      const examples=tables.content_enrichment_examples.filter(e=>e.grammar_note_id===note.id&&e.active&&e.review_status==='approved'&&(!body.p_kind||e.source_kind===body.p_kind)&&(!body.p_source||e.source_id===body.p_source)&&(e.source_kind!=='chapter'||body.p_signed_in))
      return json(res,{...note,mechanics:null,recognition_tip:null,transformations:null,examples})
    }
    if(process.env.AWM_TEST_CONTENT_ENRICHMENT==='1'&&['website_edit_canonical_grammar','website_grammar_related','website_edit_grammar_example'].includes(rpc)){
      if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
      const note=grammarNotes.find(value=>value.id===body.p_id)
      if(rpc==='website_grammar_related')return json(res,note.related_ids??[])
      if(rpc==='website_edit_canonical_grammar'){
        Object.assign(note,body.p_fields)
        if(body.p_fields.status==='approved')for(const example of grammarExamples)if(example.grammar_note_id===note.id&&body.p_fields.reviewed_examples?.includes(example.id))example.review_status='approved'
        return json(res,{ok:true})
      }
      const example=grammarExamples.find(value=>value.id===body.p_id)
      if(!example.arabic.includes(body.p_fields.highlight))return json(res,{message:'Invalid exact highlight'},400)
      Object.assign(example,body.p_fields,{review_status:'candidate'})
      return json(res,{ok:true})
    }
    if(process.env.AWM_TEST_CONTENT_ENRICHMENT==='1'&&rpc.startsWith('website_')&&['website_admin_grammar','website_scan_enrichment','website_claim_enrichment'].includes(rpc)){
      if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
      if(rpc==='website_scan_enrichment')return json(res,{scanned:4,queued:8,after:'vocabulary:1',done:true})
      if(rpc==='website_claim_enrichment')return json(res,[])
      const filter=body.p_filter??{},note=grammarNotes.find(value=>value.id===body.p_id)
      if(body.p_action==='list')return json(res,{notes:grammarNotes.filter(value=>!value.merged_into&&(!filter.status||value.status===filter.status||(filter.status==='candidate'&&value.status==='approved'&&grammarExamples.some(example=>example.grammar_note_id===value.id&&example.review_status==='candidate')))&&(!filter.cefr||value.rule_cefr===filter.cefr)&&(!filter.category||value.category===filter.category)&&(!filter.search||`${value.title_en} ${value.title_ar} ${value.explanation}`.toLowerCase().includes(filter.search.toLowerCase()))),jobs:enrichmentJobs,distribution:Object.fromEntries(['A1','A2','B1','B2','C1','C2'].map(level=>[level,grammarNotes.filter(value=>value.rule_cefr===level&&value.status==='candidate'&&!value.merged_into).length])),job_counts:{warnings:enrichmentJobs.filter(value=>value.status==='warnings').length,queued:enrichmentJobs.filter(value=>value.status==='queued').length}})
      if(body.p_action==='examples')return json(res,grammarExamples.filter(value=>value.grammar_note_id===body.p_id).slice((filter.page??0)*25,(filter.page??0)*25+25))
      if(body.p_action==='edit'){Object.assign(note,body.p_fields);if(body.p_fields.status==='approved')for(const example of grammarExamples)if(example.grammar_note_id===note.id&&body.p_fields.reviewed_examples?.includes(example.id))example.review_status='approved';return json(res,{ok:true})}
      if(body.p_action==='example_status'){const example=grammarExamples.find(value=>value.id===body.p_id);example.review_status=body.p_fields.status;return json(res,{ok:true})}
      if(body.p_action==='retry'){const job=enrichmentJobs.find(value=>value.id===body.p_id);job.status='queued';job.error_code=null;return json(res,{ok:true})}
      if(body.p_action==='merge'){note.merged_into=body.p_fields.target;note.status='rejected';for(const example of grammarExamples)if(example.grammar_note_id===note.id)example.grammar_note_id=note.merged_into;return json(res,{ok:true})}
    }
    if(rpc==='website_phrase_of_day'){
      if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
      return json(res,tables.phrases?.[0]??null)
    }
    if(rpc==='website_write_phrase'){
      if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
      const phrase=tables.phrases.find(value=>value.id===body.p_id);if(!phrase)return json(res,{message:'Missing phrase'},400)
      Object.assign(phrase,body.p_fields);return json(res,phrase.id)
    }
    if(rpc==='home_for_you_spotlight'){
      spotlightRequests.push(body)
      if(spotlightSelection==='error')return json(res,{code:'XX000',message:'Synthetic selection failure'},500)
      if(spotlightSelection==='empty'||spotlightSelection==='raw-only'&&!body.p_allow_source_tokens)return json(res,null)
      const clips=Array.from({length:4},(_,i)=>({video:{id:`99999999-9999-4999-8999-99999999999${i}`,youtube_id:`abcdefghij${i}`,title:'Spotlight fixture',channel:'Fixture'},clip_start_ms:0,clip_end_ms:45000,segments:[0,1,2].map(j=>({id:100+i*10+j,position:j,start_seconds:j*15,end_seconds:(j+1)*15,original_text:j?'Second Arabic subtitle':'First Arabic subtitle',english_text:'A subtitle.',canonical_paragraph:spotlightSelection==='raw-only'?null:{tokens:[{arabic:'\u0643\u062a\u0627\u0628',english:'book'},{arabic:'\u062c\u0645\u064a\u0644',english:'beautiful'}]},source_tokens:[{arabic:'\u0643\u062a\u0627\u0628',english:'book'},{arabic:'\u062c\u0645\u064a\u0644',english:'beautiful'}]}))}))
      return json(res,clips.sort((a,b)=>createHash('md5').update(a.video.id+body.p_seed).digest('hex').localeCompare(createHash('md5').update(b.video.id+body.p_seed).digest('hex')))[0])
    }
    if(rpc==='transcript_for_you_groups'&&process.env.AWM_TEST_FULL_RELIABILITY==='1'){
      const english=body.p_group_ids?.some(id=>['5b98c563-5c35-4696-98e1-06aa000eb622','77777777-7777-4777-8777-777777777775'].includes(id))
      return json(res,(english?[4,5,6,7]:[0,1]).map(i=>({video:{id:`99999999-9999-4999-8999-99999999999${i}`,youtube_id:`abcdefghij${i}`,title:english?'English source':'Arabic source',channel:'Fixture'},clip_start_ms:0,clip_end_ms:60000,segments:english?tables.transcript_segments.filter(row=>row.transcript_id===`99999999-9999-4999-8999-99999999999${i}`).map(row=>({...row,source_tokens:row.canonical_paragraph.tokens})):[{id:42+i,position:0,start_seconds:0,end_seconds:60,original_text:'هذا كتاب جديد على المكتب',english_text:'This is a new book on the desk.',source_tokens:[{arabic:'هذا',english:'this'},{arabic:'كتاب',english:'book'},{arabic:'جديد',english:'new'},{arabic:'على',english:'on'},{arabic:'المكتب',english:'the desk'}]}]})).filter(clip=>!body.p_excluded?.includes(clip.segments[0].id)).slice(0,body.p_limit??5))
    }
    if(rpc==='transcript_for_you_groups'&&spotlightMode){
        const clips=Array.from({length:8},(_,i)=>({video:{id:`99999999-9999-4999-8999-99999999999${i}`,youtube_id:`abcdefghij${i}`,title:'Spotlight fixture',channel:'Fixture'},clip_start_ms:0,clip_end_ms:45000,segments:[0,1,2].map(j=>({id:100+i*10+j,position:j,start_seconds:j*15,end_seconds:(j+1)*15,original_text:j?'Second Arabic subtitle':'First Arabic subtitle',english_text:'A subtitle.',source_tokens:[{arabic:'\u0643\u062a\u0627\u0628',english:'book'}]}))}))
      if(englishTranscriptMode){const example=JSON.parse(readFileSync('e2e/english-for-you-data.json','utf8'));for(const clip of clips)if(Number(clip.video.id.at(-1))>=4){clip.segments=clip.segments.map(segment=>{
       const stored=tables.transcript_segments.find(row=>row.transcript_id===clip.video.id&&row.position===segment.position)
       return {...segment,...(englishSubtitleLayout?{start_seconds:stored.start_seconds,end_seconds:stored.end_seconds}:{}),original_text:englishSubtitleLayout?stored.original_text:example.translation,english_text:englishSubtitleLayout?stored.english_text:example.translation,canonical_paragraph:englishSubtitleLayout?stored.canonical_paragraph:englishTranscriptRawOnly?{tokens:example.tokens}:englishTranscriptSeek?stored?.canonical_paragraph:example}
      });if(englishSubtitleLayout){clip.clip_start_ms=clip.segments[0].start_seconds*1000;clip.clip_end_ms=clip.segments.at(-1).end_seconds*1000}}}
      const englishGroups=new Set(['5b98c563-5c35-4696-98e1-06aa000eb622']);for(let changed=true;changed;){changed=false;for(const g of tables.transcript_groups)if(g.parent_id&&englishGroups.has(g.parent_id)&&!englishGroups.has(g.id)){englishGroups.add(g.id);changed=true}}
      const english=new Set(tables.admin_manual_transcripts.filter(m=>englishGroups.has(m.group_id)).map(m=>m.transcript_id))
      tables.for_you_candidates=clips.flatMap(c=>c.segments.map(s=>({segment_id:s.id,transcript_id:c.video.id})))
      return json(res,clips.filter(c=>(spotlightEnglish||!english.has(c.video.id))&&(!body.p_group_ids?.length||english.has(c.video.id))&&!body.p_excluded?.includes(c.segments[0].id)).sort((a,b)=>createHash('md5').update(a.video.id+body.p_seed).digest('hex').localeCompare(createHash('md5').update(b.video.id+body.p_seed).digest('hex'))).slice(0,body.p_limit))
    }
    const learning = JSON.parse(readFileSync('e2e/learning-data.json','utf8'))
    if(rpc==='transcript_for_you_groups'&&dataContractClips){if(failForYouRequest){failForYouRequest=false;return json(res,{code:'XX000',message:'fixture private database failure'},500)}return json(res,dataContractClips.filter(c=>!body.p_excluded?.includes(c.segments[0].id)).slice(0,body.p_limit??5))}
    if(rpc==='transcript_for_you_groups'&&discoveryClips.length)return json(res,discoveryClips.filter(c=>!body.p_excluded?.includes(c.segments[0].id)).sort((a,b)=>Number(body.p_recent?.includes(a.video.id))-Number(body.p_recent?.includes(b.video.id))||createHash('md5').update(a.video.id+body.p_seed).digest('hex').localeCompare(createHash('md5').update(b.video.id+body.p_seed).digest('hex'))).slice(0,5))
    if(rpc==='transcript_for_you_groups'&&forYouPlayback)return json(res,[0,1,2,3,4,5,6].filter(i=>!body.p_excluded?.includes(801+i*10)).filter(i=>!body.p_group_ids?.length||body.p_group_ids.includes(`77777777-7777-4777-8777-77777777777${i%2}`)).slice(0,5).map(i=>({video:{id:`99999999-9999-4999-8999-99999999999${i}`,youtube_id:`abcdefghij${i}`,title:'Playback fixture',channel:'Fixture'},clip_start_ms:495000,clip_end_ms:522000,segments:tables.transcript_segments.filter(row=>row.transcript_id===`99999999-9999-4999-8999-99999999999${i}`&&row.start_seconds>=495).map(row=>({...row,source_tokens:row.tokens}))})))
    if(rpc==='transcript_for_you_groups')return json(res,[0,1].map(i=>({video:{id:`99999999-9999-4999-8999-99999999999${i}`,youtube_id:`abcdefghij${i}`,title:'Test For You',channel:'Fixture'},clip_start_ms:0,clip_end_ms:60000,segments:[{id:42+i,position:0,start_seconds:0,end_seconds:60,original_text:'\u0643\u0650\u062a\u064e\u0627\u0628\u064c',english_text:'A book.',source_tokens:[{arabic:'\u0643\u0650\u062a\u064e\u0627\u0628\u064c',english:'book'}]}]})))
    if(rpc==='website_search_content_v1') {
      if(reliabilityEmptySearch)return json(res,[])
      if(failSearch)return json(res,{code:'57014',message:'statement timeout'},500)
      const hits=[{key:'b:'+bookId,kind:'book',title:'Test Book',source:'Test Book',arabic:'',english:'A graded book.',href:'/books/test-book'},
      {key:'c:'+chapterId,kind:'chapter',title:'First Chapter',source:'Test Book',arabic:'',english:'A book. Paragraph 1.',href:'/books/test-book/chapter-1#sentence-0'},
      {key:'e:'+tables.episodes[0].id,kind:'episode',title:'Clip 0',source:'Test Show',arabic:'',english:'This is a book.',href:'/cartoons/test-show/clip-0?t=12'},
      {key:'s:'+showId,kind:'show',title:'Test Show',source:'Test Show',arabic:'',english:'Test show.',href:'/cartoons/test-show'}];
      return json(res,hits.filter(h=>h.key>(body.p_after??'') && (h.kind!=='chapter'||body.p_books)))
    }
    if(rpc==='nahw_candidates') return json(res,learning.nahw.slice(0,body.p_limit??40))
    if(rpc==='website_grammar_candidates') {
      const examples=[
        {tokens:[{arabic:'كَتَبَ'},{arabic:'الطَّالِبُ'},{arabic:'دَرْسًا'}],translation:'The student wrote a lesson.',target:1,role:'Doer / subject of the verb',key:'subject'},
        {tokens:[{arabic:'قَرَأَ'},{arabic:'عَلِيٌّ'},{arabic:'الْكِتَابَ'}],translation:'Ali read the book.',target:2,role:'Direct object',key:'object'},
        {tokens:[{arabic:'الْمُعَلِّمُ'},{arabic:'فِي'},{arabic:'الْمَدْرَسَةِ'}],translation:'The teacher is in the school.',target:0,role:'Topic',key:'topic'},
      ]
      const rows=examples.map((p,i)=>({id:i+1,sentence_hash:String(i+1).repeat(32),chapter_id:i%2?null:chapterId,paragraph_index:i%2?null:i,segment_id:i%2?44:null,cefr_rank:i+1,payload:{tokens:p.tokens,translation:p.translation,facts:[{token_index:p.target,mode:'sentence_role',key:p.key,english:p.role,arabic:['فَاعِلٌ','مَفْعُولٌ بِهِ','مُبْتَدَأٌ'][i]},{token_index:p.target,mode:'word_type',key:'noun',english:'Noun',arabic:'اِسْمٌ'},{token_index:p.target,mode:'grammatical_case',key:i===1?'accusative':'nominative',english:i===1?'Accusative':'Nominative',arabic:i===1?'مَنْصُوبٌ':'مَرْفُوعٌ'}]}}))
      return json(res,rows.filter(r=>!(body.p_recent??[]).includes(r.sentence_hash)&&(!body.p_cefr||r.cefr_rank<=body.p_cefr)))
    }
    if(rpc==='prepared_practice_candidates') return json(res,body.p_offset ? [] : body.p_kind==='sarf'?learning.sarf:learning.patterns)
    if(['admin_save_manual_draft','admin_load_manual_draft','admin_list_manual_drafts','admin_delete_manual_draft'].includes(rpc)){
      if(roleFor(body.p_actor)!=='admin')return json(res,{message:'Forbidden'},403)
      if(rpc==='admin_list_manual_drafts'){
        const owned=[...formDrafts.values()].filter(d=>d.actor===body.p_actor),filtered=owned.filter(d=>!body.p_search||(d.payload.title||'Untitled draft').toLowerCase().includes(body.p_search.toLowerCase())).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
        return json(res,{count:owned.length,total:filtered.length,rows:body.p_rows?filtered.slice(body.p_page*30,body.p_page*30+30).map(d=>({id:d.id,draft_id:d.id,draft_version:d.updatedAt,youtube_id:d.payload.url,canonical_url:'',title:d.payload.title.trim()||'Untitled draft',channel:d.payload.channel,thumbnail:'',duration_seconds:null,provider:'manual',status:'draft',translation_status:'unavailable',searchable:false,created_at:d.createdAt,updated_at:d.updatedAt,error_code:null,group_id:'drafts'})):[]})
      }
      const previous=formDrafts.get(body.p_id)
      if(previous&&previous.actor!==body.p_actor)return json(res,{message:'Forbidden'},403)
      if(rpc==='admin_load_manual_draft')return previous?json(res,{id:previous.id,payload:previous.payload,updatedAt:previous.updatedAt}):json(res,{message:'Draft not found'},404)
      if(rpc==='admin_delete_manual_draft'){
        if(previous&&previous.updatedAt!==body.p_version)return json(res,{message:'draft_conflict'},409)
        formDrafts.delete(body.p_id);return json(res,true)
      }
      if(previous&&JSON.stringify(previous.payload)===JSON.stringify(body.p_payload))return json(res,{id:previous.id,updatedAt:previous.updatedAt})
      if(previous&&previous.updatedAt!==body.p_version)return json(res,{message:'draft_conflict'},409)
      const updatedAt=new Date().toISOString(),draft={id:body.p_id,actor:body.p_actor,payload:structuredClone(body.p_payload),updatedAt,createdAt:previous?.createdAt??updatedAt}
      formDrafts.set(body.p_id,draft);return json(res,{id:draft.id,updatedAt})
    }
    if(rpc==='admin_retry_gemini_enrichment'){
      if(roleFor(body.p_actor)!=='admin')return json(res,{message:'Forbidden'},403)
      const row=tables.youtube_transcripts.find(row=>row.id===body.p_id)
      if(!body.p_acknowledge_cost)return json(res,{message:'cost_acknowledgement_required'},400)
      if(row.updated_at!==body.p_version)return json(res,{message:'transcript_conflict'},409)
      if(row.enrichment_retry_kind!=='legacy')return json(res,{message:'enrichment_retry_not_allowed'},400)
      row.status='indexing';row.error_code=null;row.enrichment_retry_kind=null;row.updated_at=new Date().toISOString()
      return json(res,null)
    }
    if(rpc==='website_for_you_diagnostics')return json(res,{totalTranscripts:tables.youtube_transcripts.length,adminTranscripts:tables.admin_manual_transcripts.length,publishedTranscripts:0,eligibleTranscripts:0,eligibleSegments:0,uniqueVideos:0,sources:[]})
    if(rpc==='admin_list_manual_transcripts'){
      const eligible=tables.youtube_transcripts.filter(row=>row.source_origin==='user_import'||(row.provider==='manual'&&row.source_origin==='website_admin_transcript'&&!row.episode_id&&!tables.episodes.some(episode=>episode.youtube_id===row.youtube_id))).map(row=>({...row,has_saved_transcript:row.status==='ready'&&Array.isArray(row.canonical_transcript)&&row.canonical_transcript.length>0,can_edit:!row.episode_id,group_id:tables.admin_manual_transcripts.find(m=>m.transcript_id===row.id)?.group_id??null})).sort((a,b)=>String(b.created_at??'').localeCompare(String(a.created_at??''))||b.id.localeCompare(a.id))
      const filtered=eligible.filter(row=>(!body.p_ungrouped||!row.group_id)&&(!body.p_group||body.p_group===row.group_id)&&(!body.p_search||row.title.toLowerCase().includes(body.p_search.toLowerCase())))
      return json(res,{rows:filtered.slice(body.p_page*30,body.p_page*30+30),total:filtered.length,ungrouped:eligible.filter(row=>!row.group_id).length,groups:tables.transcript_groups.map(group=>({...group,direct_count:eligible.filter(row=>row.group_id===group.id).length,transcript_count:eligible.filter(row=>row.group_id===group.id).length}))})
    }
    if(rpc==='admin_manage_transcript_group'){const id=body.p_id??randomUUID();if(body.p_delete)tables.transcript_groups=tables.transcript_groups.filter(group=>group.id!==id);else if(body.p_id)tables.transcript_groups.find(group=>group.id===id).name=body.p_name;else tables.transcript_groups.push({id,name:body.p_name,parent_id:null});return json(res,id)}
    if(rpc==='admin_bulk_move_transcripts'){
      if(roleFor(body.p_actor)!=='admin')return json(res,{message:'Forbidden'},403)
      const chosen=body.p_items.map(item=>({item,row:tables.youtube_transcripts.find(row=>row.id===item.id),membership:tables.admin_manual_transcripts.find(row=>row.transcript_id===item.id)}))
      if(chosen.some(({item,row,membership})=>!row||row.updated_at!==item.updated_at||!membership||membership.group_id!==body.p_source))return json(res,{message:'Selection changed; reload the group'},409)
      for(const {membership} of chosen)membership.group_id=body.p_destination
      return json(res,chosen.length)
    }
    if(rpc==='admin_record_transcript_origin')return json(res,null)
    if(rpc==='admin_move_standalone_transcript'){
      const row=tables.youtube_transcripts.find(row=>row.id===body.p_id),membership=tables.admin_manual_transcripts.find(row=>row.transcript_id===body.p_id)
      if(row.updated_at!==body.p_updated_at||(membership?.group_id??null)!==body.p_previous_group)return json(res,{message:'transcript_group_conflict'},409)
      if(membership)membership.group_id=body.p_group;else tables.admin_manual_transcripts.push({transcript_id:row.id,group_id:body.p_group})
      return json(res,row.updated_at)
    }
    if(['admin_begin_manual_import','website_begin_manual_import','admin_append_manual_import','admin_finish_manual_import','website_finish_manual_import','admin_resume_manual_import'].includes(rpc)){
      if(roleFor(body.p_actor)!=='admin')return json(res,{message:'Forbidden'},403)
      if(rpc==='admin_begin_manual_import'||rpc==='website_begin_manual_import'){
        const existing=importJobs.get(body.p_key);if(existing&&tables.youtube_transcripts.some(row=>row.id===existing.id))return json(res,existing.state)
        if(tables.youtube_transcripts.some(row=>row.youtube_id===body.p_youtube_id))return json(res,{code:'P0001',message:'This video already exists'},400)
        const id=randomUUID(),importId=randomUUID(),raw=structuredClone(body.p_raw),state={importId,id,expected:raw.content.length,committed:0,tokens:0,completed:false,enrichment:'unavailable'}
        const job={id,raw,state,searchable:body.p_searchable,explorePublished:body.p_explore_published??true};importJobs.set(body.p_key,job);importJobs.set(importId,job)
        tables.youtube_transcripts.push({id,youtube_id:body.p_youtube_id,canonical_url:`https://www.youtube.com/watch?v=${body.p_youtube_id}`,title:body.p_title,channel:body.p_channel,thumbnail:`${backendUrl}/storage/v1/object/public/covers/test.webp`,provider:'manual',source_origin:'website_admin_transcript',episode_id:null,status:'indexing',translation_status:'unavailable',searchable:false,raw_transcript:null,duration_seconds:body.p_duration??null,created_at:'2026-10-07T00:00:00Z',updated_at:'2026-10-07T00:00:00Z'})
        tables.admin_manual_transcripts.push({transcript_id:id,group_id:body.p_group??null});return json(res,state)
      }
      const job=rpc==='admin_resume_manual_import'?[...importJobs.values()].find(job=>job.id===body.p_id):importJobs.get(body.p_import)
      if(!job)return json(res,{message:'Import not found'},400)
      if(rpc==='admin_resume_manual_import')return json(res,job.state)
      if(rpc==='admin_append_manual_import'){
        if(failImportAfter!==null&&body.p_offset>=failImportAfter)return json(res,{code:'57014',message:'Simulated database statement timeout'},408)
        if(body.p_offset<job.state.committed)return json(res,job.state)
        const batch=job.raw.content.slice(body.p_offset,body.p_offset+body.p_limit)
        batch.forEach((chunk,i)=>{const later=job.raw.content.find(c=>c.offset>chunk.offset);tables.transcript_segments.push({id:tables.transcript_segments.length+1,transcript_id:job.id,position:body.p_offset+i,original_text:chunk.text,english_text:chunk.english??null,start_seconds:chunk.offset/1000,end_seconds:chunk.duration==null?later?later.offset/1000:null:(chunk.offset+chunk.duration)/1000})})
        job.state.committed+=batch.length;job.state.tokens+=batch.reduce((n,c)=>n+c.text.split(/\s+/).filter(Boolean).length,0);return json(res,job.state)
      }
      if(job.state.committed!==job.state.expected)return json(res,{message:'Import verification failed'},400)
      const row=tables.youtube_transcripts.find(row=>row.id===job.id);row.status='ready';row.searchable=job.searchable;row.explore_published=job.explorePublished;row.raw_transcript=structuredClone(job.raw);row.original_json=job.raw._source_json;delete row.raw_transcript._source_json;row.enrichment_status='unavailable';row.translation_status='ready';job.state.completed=true;return json(res,job.state)
    }
    if(rpc==='admin_import_youtube_transcript'||rpc==='admin_import_grouped_transcript'||rpc==='admin_import_manual_source'){
      if(roleFor(body.p_actor)!=='admin')return json(res,{message:'Forbidden'},403)
      const existing=tables.youtube_transcripts.find(row=>row.youtube_id===body.p_youtube_id)
      if(existing)return json(res,existing.id)
      const id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
      tables.youtube_transcripts.push({id,youtube_id:body.p_youtube_id,canonical_url:`https://www.youtube.com/watch?v=${body.p_youtube_id}`,title:body.p_title,channel:body.p_channel,thumbnail:`${backendUrl}/storage/v1/object/public/covers/test.webp`,provider:'manual',source_origin:'website_admin_transcript',episode_id:null,status:'ready',translation_status:'ready',searchable:body.p_searchable,raw_transcript:body.p_raw,duration_seconds:Math.max(...body.p_raw.content.map(chunk=>chunk.offset+chunk.duration))/1000,created_at:'2026-10-07T00:00:00Z',updated_at:'2026-10-07T00:00:00Z'})
      if(rpc==='admin_import_grouped_transcript'||rpc==='admin_import_manual_source')tables.admin_manual_transcripts.push({transcript_id:id,group_id:body.p_group??null})
      if(rpc==='admin_import_manual_source'){
        const row=tables.youtube_transcripts.find(row=>row.id===id);row.original_json=body.p_raw._source_json;delete row.raw_transcript._source_json;row.enrichment_status='unavailable'
        body.p_raw.content.forEach((chunk,position)=>tables.transcript_segments.push({id:position+1,transcript_id:id,position,original_text:chunk.text,english_text:chunk.english??null,start_seconds:chunk.offset/1000,end_seconds:chunk.duration===null?null:(chunk.offset+chunk.duration)/1000}))
        return json(res,{id,enrichment:'unavailable'})
      }
      return json(res,id)
    }
    if(rpc==='website_save_manual_source'){
      if(roleFor(body.p_actor)!=='admin')return json(res,{message:'Forbidden'},403)
      const row=tables.youtube_transcripts.find(row=>row.id===body.p_id)
      if(!row||row.updated_at!==body.p_updated_at)return json(res,{message:'transcript_edit_conflict'},409)
      Object.assign(row,{title:body.p_title,channel:body.p_channel,searchable:body.p_searchable,explore_published:body.p_explore_published,raw_transcript:structuredClone(body.p_raw),youtube_id:body.p_youtube_id,updated_at:new Date().toISOString()})
      row.original_json=row.raw_transcript._source_json;delete row.raw_transcript._source_json
      tables.transcript_segments=tables.transcript_segments.filter(s=>s.transcript_id!==row.id)
      row.raw_transcript.content.forEach((c,position)=>tables.transcript_segments.push({id:tables.transcript_segments.length+1,transcript_id:row.id,position,original_text:c.text,english_text:c.english??null,start_seconds:c.offset/1000,end_seconds:c.duration===null?null:(c.offset+c.duration)/1000}))
      return json(res,{updatedAt:row.updated_at,enrichment:'unavailable'})
    }
    if(rpc==='admin_manual_enrichment'||rpc==='admin_retry_manual_enrichment'){const row=tables.youtube_transcripts.find(row=>row.id===body.p_id);return json(res,row?{status:row.enrichment_status??'unavailable',diagnostics:[],originalJson:row.original_json??null}:null)}
    if(rpc==='review_content_suggestion'&&process.env.AWM_TEST_ADMIN_AUDIT==='1'){
      if(roleFor(body.p_actor)!=='admin')return json(res,{message:'Forbidden'},403)
      const row=tables.content_suggestions.find(row=>row.id===body.p_id)
      if(!row)return json(res,{ok:false,message:'Not found'})
      row.admin_response=body.p_response;row.status=body.p_action==='reject'?'rejected':body.p_action==='accept'?'accepted':row.status
      return json(res,{ok:true})
    }
    if (rpc === 'account_role') {
      await new Promise(resolve => setTimeout(resolve, 350))
      return json(res, roleFor(body.p_user_id))
    }
    if(rpc==='set_public_handle'){
      if(!userId)return json(res,{message:'Not authenticated'},403)
      if([...handles.entries()].some(([id,handle])=>id!==userId&&handle===body.p_handle))return json(res,{message:'PUBLIC_ID_TAKEN'},409)
      handles.set(userId,body.p_handle);return json(res,body.p_handle)
    }
    if(rpc==='admin_set_account_access'){
      if(roleFor(body.p_actor)!=='admin')return json(res,{message:'Forbidden'},403)
      manualPremium.set(body.p_target,body.p_premium);roles.set(body.p_target,body.p_role)
      accessAudit.push({enabled:body.p_premium,reason:body.p_notes,changed_at:new Date().toISOString()})
      return json(res,{role:body.p_role,manual:body.p_premium,premium:effective(body.p_target)})
    }
    if(rpc==='website_for_you_usage'){const unlimited=effective(body.p_user_id);if(!unlimited)allowanceReports.set(body.p_lease,Math.max(allowanceReports.get(body.p_lease)??0,body.p_total_ms));return json(res,{unlimited,remainingMs:unlimited?null:Math.max(0,allowanceBudget-[...allowanceReports.values()].reduce((a,b)=>a+b,0)),busy:false,day:'2026-10-26'})}
    if(rpc==='register_gemini_youtube_transcript'){
      if(!body.p_user)return json(res,{message:'Sign in to import a video.'},401)
      let row=tables.youtube_transcripts.find(row=>row.youtube_id===body.p_youtube_id)
      if(!row){
        row={id:randomUUID(),youtube_id:body.p_youtube_id,canonical_url:`https://www.youtube.com/watch?v=${body.p_youtube_id}`,title:'Fixture Arabic video',channel:'Fixture channel',thumbnail:'',duration_seconds:null,provider:'gemini',status:'queued',translation_status:'unavailable',searchable:false,explore_published:false,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),error_code:null,quality_notes:[],source_origin:'user_import',created_by:body.p_user,source_url:body.p_source_url,raw_transcript:{source_language:'ar'},canonical_transcript:null}
        tables.youtube_transcripts.push(row)
      }
      if(!tables.user_video_library.some(link=>link.user_id===body.p_user&&link.transcript_id===row.id))tables.user_video_library.push({user_id:body.p_user,transcript_id:row.id,added_at:new Date().toISOString()})
      return json(res,row.id)
    }
    if(rpc==='account_has_premium')return json(res,effective(body.p_user_id))
    if(rpc==='admin_set_manual_premium'){
      if(body.p_actor!==ids.admin)return json(res,{message:'Forbidden'},403)
      manualPremium.set(body.p_target,body.p_enabled);return json(res,effective(body.p_target))
    }
    if(rpc==='admin_manual_premium_details')return json(res,{enabled:manualPremium.get(body.p_target)===true,history:accessAudit})
    if(rpc==='admin_user_directory'){
      const users=Object.entries(ids).map(([kind,id])=>({id,email:kind+'@fixture.example',name:kind+' learner',avatar:null,joined:'2026-01-01',last_sign_in:null,role:roleFor(id),premium:effective(id),manual_premium:manualPremium.get(id)===true,paid_premium:kind==='premium',subscription_status:kind==='premium'?'active':null,current_period_end:kind==='premium'?'2099-01-01':null,cancel_at_period_end:false,activity:null,banned_until:null}))
      const filtered=users.filter(u=>(body.p_tab==='all'||body.p_tab==='premium'&&u.premium||u.role===body.p_tab)&&(!body.p_search||u.name.includes(body.p_search)||u.email.includes(body.p_search)))
      return json(res,{users:filtered,total:filtered.length,counts:{all:users.length,premium:users.filter(u=>u.premium).length,editor:1,admin:1}})
    }
    if(rpc==='website_memory_session_usage')return json(res,usage(body.p_user_id))
    if(rpc==='website_begin_memory_session'){
      const id=body.p_user_id,state=body.p_state,previous=memoryStarts.get(state.sessionId)
      if(previous)return json(res,{accepted:true,state:previous.state,used:usage(id)})
      if(!effective(id)&&usage(id)>=1)return json(res,{accepted:false,used:usage(id)})
      memoryStarts.set(state.sessionId,{userId:id,state});memorySnapshots.set(id,state)
      return json(res,{accepted:true,state,used:usage(id)})
    }
    if(rpc==='website_save_memory_session'){
      const row=memoryStarts.get(body.p_state.sessionId)
      if(!row||row.userId!==body.p_user_id)return json(res,{message:'Start this session first'},403)
      row.state=body.p_state;memorySnapshots.set(body.p_user_id,body.p_state);return json(res,body.p_state)
    }
    if(rpc==='website_complete_memory_card_v2'){
      const row=memoryStarts.get(body.p_session.sessionId),id=body.p_user_id
      if(!row||row.userId!==id)return json(res,{message:'Forbidden'},403)
      const key=id+':'+body.p_completion_id
      if(!memoryReviews.has(key))memoryReviews.set(key,{userId:id,xp:body.p_rating==='known'?5:1})
      row.state={...body.p_session,sessionXp:[...memoryReviews.values()].filter(r=>r.userId===id).reduce((n,r)=>n+r.xp,0)};memorySnapshots.set(id,row.state)
      return json(res,{accepted:true,awarded:memoryReviews.get(key).xp,used:usage(id),totalXp:row.state.sessionXp})
    }
    if(rpc==='website_learning_history'&&earned.has(body.p_user_id))return json(res,{daily:[],activeDates:[],totals:{readingSeconds:0,videoSeconds:0,wordLookups:wordTotals.get(body.p_user_id)??100}})
    if (rpc === 'website_learning_history') return json(res, { daily: [], activeDates: [], totals: { readingSeconds: 0, videoSeconds: 0, wordLookups: 0 } })
    if (rpc === 'learning_xp_totals') return json(res, { xp: 0, wordSearchXp: 0, wordSearches: 0 })
    if (rpc === 'website_memory_totals') {const rows=[...memoryReviews.values()].filter(r=>r.userId===body.p_user_id);return json(res,{cards:rows.length,xp:rows.reduce((n,r)=>n+r.xp,0)})}
    if (rpc === 'website_memory_allowance') return json(res, { completed: 0, remaining: 30 })
    return json(res, null)
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const table = url.pathname.split('/').at(-1)
    if(table==='content_localisations'){
      if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
      tables.content_localisations??=[]
      if(req.method==='POST'){
        const inserted=[]
        for(const row of Array.isArray(body)?body:[body]){
          const existing=tables.content_localisations.find(item=>['entity_type','entity_id','locale','field'].every(key=>item[key]===row[key]))
          if(existing)continue
          const saved={...row,updated_at:new Date().toISOString(),created_at:new Date().toISOString()};tables.content_localisations.push(saved);inserted.push(saved)
        }
        return json(res,inserted,201)
      }
      if(req.method==='PATCH'){
        const selected=tables.content_localisations.filter(row=>[...url.searchParams].filter(([,value])=>value.startsWith('eq.')).every(([key,value])=>String(row[key])===value.slice(3)))
        for(const row of selected)Object.assign(row,body)
        return json(res,selected)
      }
    }
    if(process.env.AWM_TEST_PUBLIC_VISIBILITY==='1'&&table==='chapters'&&(url.searchParams.has('is_published')||(url.searchParams.get('select')??'').includes('is_published')))return json(res,{code:'42703',message:'column chapters.is_published does not exist'},400)
    if(table==='public_profiles'&&profileDelay)await new Promise(resolve=>setTimeout(resolve,profileDelay))
    tableLog.push(table)
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      if(table==='user_video_library'&&req.method==='DELETE'){
        tables.user_video_library=tables.user_video_library.filter(row=>![...url.searchParams].filter(([,value])=>value.startsWith('eq.')).every(([key,value])=>String(row[key])===value.slice(3)))
        return json(res,null)
      }
      if(table==='youtube_transcripts'&&req.method==='PATCH'){
        if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
        const row=tables.youtube_transcripts.find(row=>[...url.searchParams].every(([key,value])=>!value.startsWith('eq.')||String(row[key])===value.slice(3)))
        const valid=row&&(!url.searchParams.has('lease_id')||row.lease_id==null)
        if(valid)Object.assign(row,body)
        return json(res,(req.headers.accept??'').includes('application/vnd.pgrst.object+json')?(valid?row:null):(valid?[row]:[]))
      }
      if(table==='email_preferences'){
        if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
        const existing=tables.email_preferences.find(row=>row.email===body.email&&row.purpose===body.purpose)
        if(!existing)tables.email_preferences.push(body)
        else if(!(req.headers.prefer??'').includes('ignore-duplicates'))Object.assign(existing,body)
        return json(res,[])
      }
      if(process.env.AWM_TEST_ADMIN_AUDIT==='1'&&['shows','episodes','chapters','phrases','hanswehr_dictionary'].includes(table)){
        if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
        if(req.method==='POST'){
          const row={...(table==='chapters'?{is_published:false}:{}),...body,id:body.id??randomUUID(),created_at:new Date().toISOString()};tables[table]??=[];tables[table].push(row)
          return json(res,row,201)
        }
        const selected=(tables[table]??[]).filter(row=>[...url.searchParams].filter(([,value])=>value.startsWith('eq.')).every(([key,value])=>String(row[key])===value.slice(3)))
        if(req.method==='DELETE')tables[table]=tables[table].filter(row=>!selected.includes(row))
        else for(const row of selected)Object.assign(row,body)
        return json(res,selected[0]??null)
      }
      if(table==='books'){
        if(process.env.AWM_TEST_BOOK_COVERS==='1'&&bookCoverSaveFailure)return json(res,{message:'Synthetic book save failure'},500)
        if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
        let book
        if(req.method==='POST'){
          book={...body,id:body.id??randomUUID(),is_completed:body.is_completed??false,created_at:new Date().toISOString(),tags:body.tags??[]}
          tables.books.push(book)
          if(book.is_completed)tables.app_notifications.push({id:randomUUID(),user_id:null,kind:'book',source_id:book.id,title:'New Book',message:book.title,route:`/read/book/${book.id}`})
        }else if(req.method==='PATCH'){
          book=tables.books.find(row=>row.id===url.searchParams.get('id')?.slice(3))
          if(!book)return json(res,null)
          const before=book.is_completed??true
          Object.assign(book,body)
          if(process.env.AWM_TEST_BOOK_COVERS==='1')book.updated_at=new Date().toISOString()
          if(before===false&&book.is_completed===true)for(const reminder of tables.book_release_reminders.filter(row=>row.book_id===book.id&&!row.fulfilled_at)){
            if(!tables.app_notifications.some(row=>row.user_id===reminder.user_id&&row.kind==='book'&&row.source_id===book.id))tables.app_notifications.push({id:randomUUID(),user_id:reminder.user_id,kind:'book',source_id:book.id,title:`${book.title} is now available`,message:'The book you asked us to remind you about has been released.',route:`/read/book/${book.id}`,created_at:new Date().toISOString()})
            reminder.fulfilled_at=new Date().toISOString()
          }
        }
        return json(res,(req.headers.accept??'').includes('application/vnd.pgrst.object+json')?book??null:book?[book]:[])
      }
      if(table==='featured_show_config'){
        if(req.method==='DELETE')tables.featured_show_config=tables.featured_show_config.filter(row=>row.storage_path!==url.searchParams.get('storage_path')?.slice(3))
        else {const index=tables.featured_show_config.findIndex(row=>row.show_id===body.show_id);if(index<0)tables.featured_show_config.push(body);else tables.featured_show_config[index]=body}
      }
      if(table==='book_audio_progress') {
        const index=tables.book_audio_progress.findIndex(row=>row.user_id===body.user_id&&row.chapter_id===body.chapter_id&&row.language===body.language)
        if(index<0)tables.book_audio_progress.push(body);else tables.book_audio_progress[index]=body
      }
      if (table === 'book_chapter_audio') {
        if (failAudioSave) return json(res, { message: 'Simulated database save failure', code: 'XX000' }, 500)
        if(req.method==='DELETE'){
          tables[table]=tables[table].filter(row=>!(row.chapter_id===url.searchParams.get('chapter_id')?.slice(3)&&row.language===url.searchParams.get('language')?.slice(3)))
          return json(res,null)
        }
        const index = tables[table].findIndex(row => row.chapter_id === body.chapter_id && row.language === body.language)
        if (index < 0) tables[table].push(body); else tables[table][index] = { ...tables[table][index], ...body }
      }
      if(table==='public_profiles')profiles.set(body.user_id,body)
      if(table==='book_reviews'){
        const id=body.user_id??userId,book=body.book_id??(url.searchParams.get('book_id')??'').replace(/^eq\./,'')
        const key=id+':'+book
        if(req.method==='DELETE')ownReviews.delete(key);else ownReviews.set(key,body)
      }
      return json(res, null, 201)
    }
    const owner = (url.searchParams.get('user_id') ?? '').replace(/^eq\./, '')
    let rows = tables[table] ?? []
    if(req.headers.authorization!=='Bearer fixture-service-key'){
      if(table==='book_release_reminders')rows=rows.filter(row=>row.user_id===userId)
      if(table==='app_notifications')rows=rows.filter(row=>row.user_id===null||row.user_id===userId)
      if(table==='chapters')rows=userId?rows.filter(row=>row.is_published===true&&tables.books.find(book=>book.id===row.book_id)?.is_completed!==false):[]
    }
    if(table==='account_roles')rows=[{user_id:owner,role:roleFor(owner)}]
    if(table==='memory_sessions')rows=memorySnapshots.has(owner)?[{user_id:owner,state:memorySnapshots.get(owner)}]:[]
    if(table==='book_reviews')rows=[...ownReviews.values()]
    if (table === 'subscriptions') rows = owner === ids.premium ? [{ user_id: owner, status: ['expired','cancelled'].includes(brandMembership)?'canceled':'active', current_period_end: ['expired','cancelled'].includes(brandMembership)?'2000-01-01T00:00:00Z':'2099-01-01T00:00:00Z', cancel_at_period_end: brandMembership==='cancel-at-period-end', customer_id: 'fixture' }] : owner===ids.free&&expiredMembership?[{user_id:owner,status:'canceled',current_period_end:'2000-01-01T00:00:00Z',customer_id:'expired-fixture'}]:[]
    if (table === 'public_profiles') rows = [{ user_id: owner, display_name: `${Object.keys(ids).find(k => ids[k] === owner)} learner`, is_public: false, share_reading: false, ...profiles.get(owner) }]
    if(table==='leaderboard_public_profiles')rows=[...handles.entries()].map(([user_id,handle])=>({user_id,handle}))
    if (table === 'learning_profiles') rows = [{ user_id: owner, legacy_active_seconds: 0, tracked_active_seconds: 0, weekly_goal_seconds: null }]
    for (const [key, filter] of url.searchParams) {
      if (filter.startsWith('eq.')) rows = rows.filter(row => String(row[key]) === filter.slice(3))
      if (filter.startsWith('in.(')) { const values = filter.slice(4, -1).split(','); rows = rows.filter(row => values.includes(String(row[key]))) }
      if (filter.startsWith('gt.')) rows = rows.filter(row => Number(row[key]) > Number(filter.slice(3)))
      if (filter.startsWith('lte.')) rows = rows.filter(row => Number(row[key]) <= Number(filter.slice(4)))
    }
    if(table==='episodes'&&url.searchParams.get('select')?.includes('block:transcript->')){const index=Number(url.searchParams.get('select').match(/block:transcript->(\d+)/)?.[1]);rows=rows.map(row=>({id:row.id,show_id:row.show_id,level:row.level,block:Array.isArray(row.transcript)?row.transcript[index]??null:null,legacyBlock:row.transcript?.scriptBlocks?.[index]??null}))}
    if(table==='episodes'&&url.searchParams.get('select')?.includes('b0:transcript->0'))rows=rows.map(row=>({...Object.fromEntries(['id','show_id','slug','title','level'].map(k=>[k,row[k]])),...Object.fromEntries(Array.from({length:32},(_,i)=>[[`b${i}`,Array.isArray(row.transcript)?row.transcript[i]??null:null],[`l${i}`,row.transcript?.scriptBlocks?.[i]??null]]).flat())}))
    if(table==='youtube_transcripts'&&url.searchParams.get('select')?.includes('source_language:raw_transcript->>source_language'))rows=rows.map(row=>({...row,source_language:row.raw_transcript?.source_language??null}))
    if(table==='user_video_library')rows=rows.map(row=>({...row,youtube_transcripts:tables.youtube_transcripts.find(video=>video.id===row.transcript_id)??null}))
    if (table === 'phrases' && process.env.AWM_TEST_PHRASE_PAGINATION === '1' && url.searchParams.has('or')) {
      const filters = [...url.searchParams.get('or').matchAll(/([a-z_]+)\.(imatch|ilike)\.("(?:\\.|[^"\\])*")/g)]
      rows = rows.filter(row => filters.some(([, field, operator, value]) => {
        const pattern = JSON.parse(value)
        return operator === 'imatch' ? new RegExp(pattern, 'iu').test(row[field] ?? '')
          : String(row[field] ?? '').toLowerCase().includes(pattern.slice(1, -1).replace(/\\(.)/g, '$1').toLowerCase())
      }))
    }
    res.setHeader('Content-Range', `0-${Math.max(0, rows.length - 1)}/${rows.length}`)
    if (req.method === 'HEAD') { res.writeHead(200); res.end(); return }
    if(url.searchParams.has('offset')||url.searchParams.has('limit'))rows=rows.slice(Number(url.searchParams.get('offset')??0),Number(url.searchParams.get('offset')??0)+Number(url.searchParams.get('limit')??rows.length))
    return json(res, (req.headers.accept ?? '').includes('application/vnd.pgrst.object+json') ? rows[0] ?? null : rows)
  }
  const presetList=url.pathname.match(/^\/storage\/v1\/object\/list\/(profile-pictures|profile-banners)$/)
  if(presetList){
    if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
    if(failProfilePresets)return json(res,{message:'PRIVATE_STORAGE_DETAIL'},500)
    const bucket=presetList[1],prefix=body.prefix?body.prefix+'/':'',rows=[],folders=new Set()
    for(const [key,value] of profilePresetObjects){if(!key.startsWith(bucket+'/'+prefix))continue;const name=key.slice(bucket.length+1+prefix.length)
      if(name.includes('/')){folders.add(name.split('/')[0]);continue}
      rows.push({id:key,name,metadata:{size:value.bytes.length,mimetype:value.type}})
    }
    for(const name of folders)rows.push({id:null,name,metadata:null})
    if(!prefix)rows.push({id:'bad',name:'not-an-image.txt',metadata:{size:20,mimetype:'text/plain'}})
    rows.sort((a,b)=>a.name.localeCompare(b.name));return json(res,rows.slice(body.offset??0,(body.offset??0)+(body.limit??100)))
  }
  const presetInfo=url.pathname.match(/^\/storage\/v1\/object\/info\/(profile-pictures|profile-banners)\/(.+)$/)
  if(presetInfo){
    if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
    const key=presetInfo[1]+'/'+decodeURIComponent(presetInfo[2]),item=profilePresetObjects.get(key)
    return item?json(res,{id:key,name:presetInfo[2],size:item.bytes.length,content_type:item.type}):json(res,{message:'Missing preset'},404)
  }
  const presetDownload=url.pathname.match(/^\/storage\/v1\/object\/(profile-pictures|profile-banners)\/(.+)$/)
  if(presetDownload){
    if(req.headers.authorization!=='Bearer fixture-service-key'||req.method!=='GET')return json(res,{message:'Forbidden'},403)
    const item=profilePresetObjects.get(presetDownload[1]+'/'+decodeURIComponent(presetDownload[2]));if(!item)return json(res,{message:'Missing preset'},404)
    res.writeHead(200,{'Content-Type':item.type});res.end(item.bytes);return
  }
  if(process.env.AWM_TEST_BOOK_COVERS==='1'&&/^\/storage\/v1\/object\/(?:public\/)?covers\/(?:books|cartoons|episodes|variants\/(?:books|cartoons|episodes))\//.test(url.pathname)){
    const name=decodeURIComponent(url.pathname.replace(/^\/storage\/v1\/object\/(?:public\/)?covers\//,''))
    if(req.method==='POST'){
      if(req.headers.authorization!=='Bearer fixture-service-key')return json(res,{message:'Forbidden'},403)
      bookCoverAttempts.push(name)
      if(bookCoverFailure==='hang')return
      if(bookCoverFailure==='primary'||bookCoverFailure==='variant'&&name.startsWith('variants/'))return json(res,{message:'Synthetic storage failure'},500)
      const raw=Buffer.concat(chunks),boundary=req.headers['content-type']?.match(/boundary=(?:"([^"]+)"|([^;]+))/)
      let bytes=raw
      if(boundary){const marker=Buffer.from(`--${boundary[1]??boundary[2]}`);let offset=raw.indexOf(marker);while(offset>=0){const next=raw.indexOf(marker,offset+marker.length),headerEnd=raw.indexOf('\r\n\r\n',offset);if(next<0)break;if(raw.subarray(offset,headerEnd).toString().includes('filename=')){bytes=raw.subarray(headerEnd+4,next-2);break}offset=next}}
      bookCoverObjects.set(name,{bytes});bookCoverWrites.push(name);return json(res,{Key:'covers/'+name,Id:name})
    }
    const stored=bookCoverObjects.get(name)
    if(stored){res.writeHead(200,{'Content-Type':'image/webp'});res.end(stored.bytes);return}
    if(name==='books/test-book.webp'){res.writeHead(200,{'Content-Type':'image/webp'});res.end(cover);return}
    return json(res,{message:'Not found'},404)
  }
  if(url.pathname==='/storage/v1/object/list/covers')return json(res,[...featuredObjects].filter(([name])=>name.startsWith(body.prefix+'/')).map(([name,value])=>({id:name,name:name.split('/').at(-1),updated_at:value.updated_at})).slice(body.offset??0,(body.offset??0)+(body.limit??100)))
  if(url.pathname==='/storage/v1/object/covers'&&req.method==='DELETE'){for(const name of body.prefixes??[])featuredObjects.delete(name);return json(res,[])}
  if((/^\/storage\/v1\/object\/covers\/(?:featured|variants\/featured)\//.test(url.pathname))&&req.method==='POST'){
    const name=decodeURIComponent(url.pathname.slice('/storage/v1/object/covers/'.length))
    let bytes=Buffer.concat(chunks),type=req.headers['content-type']
    if(type?.startsWith('multipart/form-data')){
      const form=await new Response(bytes,{headers:{'content-type':type}}).formData()
      const file=[...form.values()].find(value=>value instanceof Blob)
      if(file){bytes=Buffer.from(await file.arrayBuffer());type=file.type}
    }
    featuredObjects.set(name,{bytes,type,updated_at:new Date().toISOString()});return json(res,{Key:'covers/'+name,Id:name})
  }
  if((/^\/storage\/v1\/object\/public\/covers\/(?:featured|variants\/featured)\//.test(url.pathname))){
    const value=featuredObjects.get(decodeURIComponent(url.pathname.slice('/storage/v1/object/public/covers/'.length)))
    if(!value)return json(res,{message:'Not found'},404)
    res.writeHead(200,{'Content-Type':value.type});res.end(value.bytes);return
  }
  if(url.pathname.startsWith('/storage/v1/object/profile-media/')&&req.method==='POST'){
    const path=url.pathname.slice('/storage/v1/object/profile-media/'.length)
    if(!userId||!path.startsWith(userId+'/'))return json(res,{message:'Forbidden'},403)
    return json(res,{Key:`profile-media/${path}`,Id:path})
  }
  if (url.pathname.startsWith('/storage/v1/object/upload/sign/')) {
    const objectPath = decodeURIComponent(url.pathname.split('/object/upload/sign/')[1])
    if (req.method === 'POST') return json(res, { url: `/object/upload/sign/${objectPath}?token=fixture-upload` })
    if (req.method === 'PUT') {
      const boundary = req.headers['content-type']?.match(/boundary=(?:"([^"]+)"|([^;]+))/)
      if (!boundary) return json(res, { message: 'Missing multipart boundary' }, 400)
      const raw = Buffer.concat(chunks), marker = Buffer.from(`--${boundary[1] ?? boundary[2]}`)
      let offset = raw.indexOf(marker)
      while (offset >= 0) {
        const next = raw.indexOf(marker, offset + marker.length)
        if (next < 0) break
        const headerEnd = raw.indexOf('\r\n\r\n', offset)
        const headers = raw.subarray(offset, headerEnd).toString()
        if (headerEnd >= 0 && headerEnd < next && headers.includes('filename=')) {
          audioObjects.set(objectPath, raw.subarray(headerEnd + 4, next - 2))
          return json(res, { Key: objectPath })
        }
        offset = next
      }
      return json(res, { message: 'Missing audio file' }, 400)
    }
  }
  if (url.pathname.startsWith('/storage/v1/object/info/')) {
    const bytes = audioObjects.get(decodeURIComponent(url.pathname.split('/object/info/')[1]))
    return bytes ? json(res, { size: bytes.length, content_type: 'audio/wav' }) : json(res, { message: 'Object not found' }, 404)
  }
  if (url.pathname === '/storage/v1/bucket/audiobooks') return json(res, { id: 'audiobooks', name: 'audiobooks', public: false })
  if (url.pathname.startsWith('/storage/v1/object/sign/') && req.method === 'POST') return json(res, { signedURL: `${url.pathname.replace('/storage/v1', '')}?token=fixture-only` })
  if (url.pathname.startsWith('/storage/v1/object/sign/') || url.pathname.startsWith('/fixture-media/')) {
    const bytes = audioObjects.get(decodeURIComponent(url.pathname.startsWith('/fixture-media/')?url.pathname.slice('/fixture-media/'.length):url.pathname.split('/object/sign/')[1]))
    if (!bytes) return json(res, { message: 'Object not found' }, 404)
    const match = req.headers.range?.match(/bytes=(\d+)-(\d*)/)
    const start = match ? Number(match[1]) : 0, end = match?.[2] ? Math.min(Number(match[2]), bytes.length - 1) : bytes.length - 1
    res.writeHead(match ? 206 : 200, { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(match ? { 'Content-Range': `bytes ${start}-${end}/${bytes.length}` } : {}) }); res.end(bytes.subarray(start, end + 1)); return
  }
  if (url.pathname.startsWith('/storage/v1/object/')) { res.writeHead(200, { 'Content-Type': 'image/webp' }); res.end(cover); return }
  console.error('Unhandled fixture endpoint:', req.method, url.pathname)
  json(res, { message: 'Unknown fixture endpoint' }, 404)
 } catch (error) {
   // Deadline and navigation tests intentionally close in-flight requests.
   if (req.aborted || error?.code === 'ECONNRESET') return
   console.error('Fixture request failed:', error)
   if (!res.headersSent) json(res, { message: 'Fixture request failed' }, 500)
   else res.end()
 }
})
function configureMobileMore(){
  const template=tables.episodes[0]
  tables.episodes=Array.from({length:13},(_,i)=>({...template,id:`dddddddd-dddd-4ddd-8ddd-${String(i).padStart(12,'0')}`,slug:`clip-${i}`,title:`Clip ${i}`}))
}
if(process.env.AWM_TEST_MOBILE_MORE==='1')configureMobileMore()
if(process.env.AWM_TEST_BOOK_COVERS==='1')for(const book of tables.books)book.is_completed??=true
if(process.env.AWM_TEST_STRUCTURED_BOOKS==='1'){
  const structured=JSON.parse(readFileSync(new URL('../test-fixtures/structured-chapter.json',import.meta.url),'utf8'))
  const structuredId='abababab-abab-4bab-8bab-000000000001'
  tables.chapters.push({id:structuredId,book_id:bookId,slug:'grammar-structured',title:'Structured grammar lesson',chapter_number:3,content:structured},
    {id:'abababab-abab-4bab-8bab-000000000002',book_id:bookId,slug:'grammar-future',title:'Future grammar schema',chapter_number:4,content:{...structured,schema_version:'2.0.0'}},
    {id:'abababab-abab-4bab-8bab-000000000003',book_id:bookId,slug:'grammar-broken',title:'Invalid grammar chapter',chapter_number:5,content:{schema_version:'1.0.0',sections:'invalid'}})
  for(const row of tables.book_chapter_audio.filter(row=>row.chapter_id===chapterId))tables.book_chapter_audio.push({...row,chapter_id:structuredId})
}

for(const chapter of tables.chapters)chapter.is_published??=true
if(process.env.AWM_TEST_FULL_RELIABILITY==='1'){
  process.env.AWM_TEST_CONTENT_ENRICHMENT='1'
  for(const book of tables.books)book.is_completed??=true
  tables.grammar_notes=grammarNotes.map(row=>({...row,merged_into:null}))
  tables.content_enrichment_examples=grammarExamples.map(row=>({...row,active:true}))
  tables.content_enrichment_examples.push({...grammarExamples[2],id:randomUUID(),active:true,source_kind:'episode',source_id:tables.episodes[0].id,source_title:tables.episodes[0].title,parent_title:'Test Show'})
}
if(process.env.AWM_TEST_CONTENT_ENRICHMENT==='1')tables.phrases=[{id:1,phrase_ar_di:'فِي الْوَاقِعِ',phrase_tr:'fī l-wāqiʿ',english:'In fact',cefr:'B1',notes:'Curated note'}]
if(process.env.AWM_TEST_CHAPTER_PUBLICATION==='1'){
 const structured=JSON.parse(readFileSync('test-fixtures/structured-chapter.json','utf8'))
 tables.chapters.push(
 {id:'abababab-abab-4bab-8bab-000000000010',book_id:bookId,slug:'draft-token',title:'Unpublished token chapter',chapter_number:10,content,is_published:false},
 {id:'abababab-abab-4bab-8bab-000000000011',book_id:bookId,slug:'draft-incomplete',title:'Incomplete chapter',chapter_number:11,content:{schema_version:'1.1.0'},is_published:false},
 {id:'abababab-abab-4bab-8bab-000000000012',book_id:bookId,slug:'draft-structured',title:'Unpublished structured chapter',chapter_number:12,content:structured,is_published:false})
 if(existsSync('test-fixtures/ag-ch-002.json'))tables.chapters.push({id:'abababab-abab-4bab-8bab-000000000013',book_id:bookId,slug:'ag-ch-002',title:'Actual ag-ch-002',chapter_number:13,content:JSON.parse(readFileSync('test-fixtures/ag-ch-002.json','utf8')),is_published:false})
 const hiddenBookId='aaaaaaaa-aaaa-4aaa-8aaa-000000000002'
 tables.books.push({id:hiddenBookId,slug:'unreleased-book',title:'Unreleased Book',is_completed:false})
 tables.chapters.push({id:'abababab-abab-4bab-8bab-000000000014',book_id:hiddenBookId,slug:'hidden-parent',title:'Published chapter in unreleased Book',chapter_number:1,content,is_published:true})
 tables.chapters.push({id:'abababab-abab-4bab-8bab-000000000015',book_id:hiddenBookId,slug:'hidden-legacy',title:'Draft legacy chapter',chapter_number:2,content,is_published:false},{id:'abababab-abab-4bab-8bab-000000000016',book_id:hiddenBookId,slug:'hidden-structured',title:'Draft structured chapter',chapter_number:3,content:structured,is_published:false})
}


backend.listen(backendPort, '127.0.0.1', () => {
  const env={ ...process.env, AWM_BROWSER_TEST: '1', SUPABASE_URL: backendUrl, NEXT_PUBLIC_SUPABASE_URL: backendUrl, SUPABASE_SERVICE_KEY: 'fixture-service-key', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fixture-public-key', NEXT_PUBLIC_SITE_URL: webUrl, NEXT_PUBLIC_TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', YOUTUBE_DATA_API_KEY: 'fixture-youtube-key', YOUTUBE_DATA_API_BASE_URL: backendUrl, NODE_EXTRA_CA_CERTS: certificate }
  let next
  const finish=code=>{backend.close();process.exit(code??0)}
  const serve=()=>{
    const args=process.env.AWM_TEST_PRODUCTION==='1'?['start']:['dev',...(process.env.AWM_TEST_WEBPACK==='1'?['--webpack']:[])]
    next=spawn(process.execPath,['node_modules/next/dist/bin/next',...args,'--hostname','127.0.0.1','--port',String(webPort)],{stdio:'inherit',env})
    next.on('exit',finish)
  }
  if(process.env.AWM_TEST_PRODUCTION==='1' && process.env.AWM_TEST_REUSE_BUILD!=='1'){
    // vinext and Next write different generated declarations under .next/types.
    // Restore Next's declarations before checking the isolated production build.
    const types=spawnSync(process.execPath,['node_modules/next/dist/bin/next','typegen'],{stdio:'inherit',env:{...env,AWM_BROWSER_TEST:'0'}})
    if(types.status!==0){finish(types.status??1);return}
    next=spawn(process.execPath,['node_modules/next/dist/bin/next','build',...(process.env.AWM_TEST_WEBPACK==='1'?['--webpack']:[])],{stdio:'inherit',env})
    next.on('exit',code=>{if(code===0)serve();else finish(code)})
  }else serve()
  const stop = () => { next.kill(); backend.close(); setTimeout(() => process.exit(), 500).unref() }
  process.on('SIGINT', stop); process.on('SIGTERM', stop)
})

if(process.env.AWM_TEST_DAILY_PHRASE==='1')tables.phrases=[{id:71,phrase_ar_di:'إِنَّا لِلَّهِ وَإِنَّا إِلَيْهِ رَاجِعُونَ',english:'We belong to God and to Him we return.',word_glosses:[{arabic:'إِنَّا',english:'indeed we'},{arabic:'لِلَّهِ',english:'belong to God'},{arabic:'وَإِنَّا',english:'and indeed we'},{arabic:'إِلَيْهِ',english:'to Him'},{arabic:'رَاجِعُونَ',english:'return'}]}]
if (process.env.AWM_TEST_PHRASE_PAGINATION === '1') tables.phrases = Array.from({ length: 2501 }, (_, index) => ({
  id: index + 1, phrase_ar_di: 'عَلَى الْفَوْرِ', phrase_tr: 'ʿalā l-fawr',
  english: index >= 2493 ? `Unique ${['webkit', 'chrome', 'firefox', 'edge'][Math.floor((index - 2493) / 2)]} ${(index - 2493) % 2 ? 1440 : 390} expression` : `Reusable expression number ${index + 1}`,
  cefr: 'B1', notes: 'Synthetic pagination fixture', word_glosses: [{ arabic: 'عَلَى', english: 'on' }, { arabic: 'الْفَوْرِ', english: 'the instant' }],
}))
if (process.env.AWM_TEST_LEARN_PROFILE === '1' || process.env.AWM_TEST_LEARN_CONTINUITY === '1') for (const episode of tables.episodes) episode.transcript = [{ timestamp: '0:00', translation: 'A book, a pen, the sun, the sea, a house and a flower.', tokens: ['كِتَابٌ','قَلَمٌ','شَمْسٌ','بَحْرٌ','بَيْتٌ','وَرْدٌ'].map((arabic, index) => ({ arabic, english: ['book','pen','sun','sea','house','flower'][index], pos: 'noun', cefr: 'A1', headword: arabic })) }]

if(process.env.AWM_TEST_LOCALISATION==='1'){
 tables.books[0].title_ar='كِتَابُ الْأَمْثَالِ'
 tables.books[0].category='Non-Fiction'
 tables.books[0].level='A1'
 tables.books.push({...tables.books[0],id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaa00002',slug:'level-example',title:'Level comparison book',title_ar:'كتاب المستوى',is_completed:true})
 tables.shows[0].category='Action'
 const id='66666666-6666-4666-8666-666666666661',title='Stored transcript'
 tables.youtube_transcripts.push({id,title,youtube_id:'abcdefghij0',canonical_url:'https://www.youtube.com/watch?v=abcdefghij0',channel:'Fixture channel',thumbnail:'',duration_seconds:60,provider:'manual',status:'ready',translation_status:'ready',searchable:true,explore_published:false,created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z',error_code:null})
 tables.transcript_segments.push({id:999001,transcript_id:id,position:0,original_text:'هذا كتاب.',english_text:'This is a book.',start_seconds:0,end_seconds:4})
 tables.content_localisations??=[]
 tables.content_localisations.push({entity_type:'transcript',entity_id:id,locale:'ar',field:'title',value:'نص محفوظ',status:'approved',source_hash:createHash('sha256').update(title).digest('hex'),reviewed_at:'2026-01-01T00:00:00Z'})
}

if(process.env.AWM_TEST_LEARN_CONTINUITY==='1')for(const episode of tables.episodes){
 const tokens=episode.transcript[0].tokens
 episode.transcript=tokens.map((token,index)=>({timestamp:String(index),tokens:[{arabic:'\u0647\u0630\u0627',english:'this',pos:'pronoun',cefr:'a1'},token],translation:`This is a ${token.english}.`}))
}
