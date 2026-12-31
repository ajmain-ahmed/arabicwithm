/** Times are absolute media seconds, never sentence-relative estimates. */
export interface WordInterval { start: number; end: number; from: number; to: number }
export interface AlignedWord { text: string; start: number; end: number }
export interface WordTimed { word_timings?: WordInterval[] }

export function alignedBounds(tokens:WordTimed[]=[]):{start:number;end:number}|undefined {
 const words=tokens.flatMap(token=>token.word_timings??[])
 return words.length?{start:words[0].start,end:words[words.length-1].end}:undefined
}

export function readWordIntervals(value:unknown,text:string):WordInterval[]|undefined {
 if(!Array.isArray(value)||value.length!==wordSlots(text).length||!value.length)return undefined
 const slots=wordSlots(text);let end=0
 for(let i=0;i<value.length;i++){
  const word=value[i]
  if(!word||typeof word!=='object'||!Number.isFinite(word.start)||!Number.isFinite(word.end)||word.start<end||word.end<=word.start||word.from!==slots[i].from||word.to!==slots[i].to)return undefined
  end=word.end
 }
 return value as WordInterval[]
}

export function spokenForm(text: string): string {
  return text.normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670\u06d6-\u06ed]/gu,'').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase()
}

export function wordSlots(text: string) {
  return [...text.matchAll(/\S+/gu)].filter(match=>spokenForm(match[0])).map(match=>({text:match[0],from:match.index!,to:match.index!+match[0].length}))
}

/** Apply per-token intervals to an existing paragraph without rebuilding it. */
export function intervalsForText(text:string,tokens:({arabic:string}&WordTimed)[]):WordInterval[]|undefined {
 const slots=wordSlots(text),source=tokens.flatMap(token=>wordSlots(token.arabic)),timings=tokens.flatMap(token=>token.word_timings??[])
 if(slots.length!==source.length||slots.length!==timings.length||slots.some((slot,index)=>spokenForm(slot.text)!==spokenForm(source[index].text)))return undefined
 return slots.map((slot,index)=>({...timings[index],from:slot.from,to:slot.to}))
}

/** Reject incomplete/mismatched/overlapping output rather than invent timings.
 * Original strings, diacritics, dictionary metadata and translations are untouched. */
export function attachWordIntervals<T extends {arabic:string}>(tokens:T[], words:AlignedWord[]):(T&WordTimed)[] {
  const slots=tokens.flatMap(token=>wordSlots(token.arabic))
  if(slots.length!==words.length)throw new Error('Alignment word count does not match source text')
  let previousEnd=0
  for(let i=0;i<words.length;i++){
    const word=words[i]
    if(spokenForm(slots[i].text)!==spokenForm(word.text)||!Number.isFinite(word.start)||!Number.isFinite(word.end)||word.start<previousEnd||word.end<=word.start)throw new Error('Unreliable word alignment')
    previousEnd=word.end
  }
  let offset=0
  return tokens.map(token=>({...token,word_timings:wordSlots(token.arabic).map(slot=>{const word=words[offset++];return {from:slot.from,to:slot.to,start:word.start,end:word.end}})}))
}

export function activeWordInterval(intervals:WordInterval[]|undefined,time:number):WordInterval|undefined {
  if(!Number.isFinite(time)||time<0||!intervals)return undefined
  let lo=0,hi=intervals.length-1
  while(lo<=hi){const mid=(lo+hi)>>>1,word=intervals[mid];if(time<word.start)hi=mid-1;else if(time>=word.end)lo=mid+1;else return word}
  return undefined // Silence and gaps remain unhighlighted.
}
