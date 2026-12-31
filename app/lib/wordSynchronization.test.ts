import {it,expect} from 'vitest'
import {attachWordIntervals,activeWordInterval,spokenForm,wordSlots} from './wordSynchronization'
it('preserves authored Arabic, diacritics, glosses and phrase metadata',()=>{
 const tokens=[{arabic:'السَّلَامُ عَلَيْكُمْ،',english:'peace be upon you',headword:'phrase'}]
 const before=JSON.stringify(tokens)
 const result=attachWordIntervals(tokens,[{text:'السلام',start:1,end:1.2},{text:'عليكم',start:1.6,end:2}])
 expect(JSON.stringify(tokens)).toBe(before);expect(result[0]).toMatchObject(tokens[0])
 expect(result[0].word_timings).toHaveLength(2)
 expect(activeWordInterval(result[0].word_timings,1.4)).toBeUndefined()
 expect(activeWordInterval(result[0].word_timings,1.6)).toBe(result[0].word_timings![1])
})
it('uses actual media time for backward/forward seeks and exact half-open boundaries',()=>{
 const intervals=[{start:2,end:2.3,from:0,to:2},{start:3,end:3.5,from:3,to:5}]
 expect(activeWordInterval(intervals,3.1)).toBe(intervals[1]);expect(activeWordInterval(intervals,2.1)).toBe(intervals[0])
 for(const time of [0,2.3,2.9,3.5,NaN,Infinity,-1])expect(activeWordInterval(intervals,time)).toBeUndefined()
})
it('never fabricates equally divided timings or aligns different words',()=>{
 expect(()=>attachWordIntervals([{arabic:'واحد اثنان'}],[{text:'واحد',start:0,end:2}])).toThrow()
 expect(()=>attachWordIntervals([{arabic:'واحد'}],[{text:'اثنان',start:0,end:1}])).toThrow()
 expect(()=>attachWordIntervals([{arabic:'واحد اثنان'}],[{text:'واحد',start:0,end:2},{text:'اثنان',start:1,end:3}])).toThrow()
 expect(()=>attachWordIntervals([{arabic:'واحد'}],[{text:'واحد',start:0,end:0}])).toThrow()
})
it('keeps whitespace and punctuation offsets exact while handling disabled diacritics',()=>{
 const text='  أَهْلًا\n بِكَ!  '
 const slots=wordSlots(text);expect(slots.map(s=>text.slice(s.from,s.to))).toEqual(['أَهْلًا','بِكَ!'])
 expect(spokenForm('بِكَ!')).toBe(spokenForm('بك'));expect(wordSlots('... ،')).toEqual([])
})
