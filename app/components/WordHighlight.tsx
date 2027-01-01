'use client'
import {Fragment} from 'react'
import {activeWordInterval,wordSlots,type WordInterval} from '@/app/lib/wordSynchronization'
import {useWordHighlighting} from '@/app/lib/wordHighlightPreference'

/** Inline spans add no padding/margin and preserve the caller's selection/popover. */
export default function WordHighlight({text,timings,time,active=true}:{text:string;timings?:WordInterval[];time:number;active?:boolean}){
 const enabled=useWordHighlighting()
 const current=enabled&&active?activeWordInterval(timings,time):undefined
 // Validate offsets against this display string: turning diacritics off changes
 // offsets. Map by word ordinal, never transplant offsets onto changed text.
 const slots=wordSlots(text),ordinal=current?timings?.indexOf(current):-1
 return <>{slots.map((slot,index)=>{const before=text.slice(index?slots[index-1].to:0,slot.from);return <Fragment key={slot.from}>{before}<span className="awm-spoken-word" data-spoken-word={index===ordinal?'true':undefined} style={{borderRadius:'0.24em',backgroundColor:index===ordinal?'rgba(212,168,67,0.24)':'transparent',boxDecorationBreak:'clone',WebkitBoxDecorationBreak:'clone'}}>{text.slice(slot.from,slot.to)}</span></Fragment>})}{text.slice(slots.at(-1)?.to??0)}</>
}
