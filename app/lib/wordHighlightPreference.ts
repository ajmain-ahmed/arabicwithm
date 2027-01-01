'use client'
import {useSyncExternalStore} from 'react'
const key='awm-word-highlighting',event='awm-word-highlighting-change'
function snapshot(){try{return localStorage.getItem(key)!=='false'}catch{return true}}
function subscribe(listener:()=>void){window.addEventListener('storage',listener);window.addEventListener(event,listener);return()=>{window.removeEventListener('storage',listener);window.removeEventListener(event,listener)}}
export function setWordHighlighting(value:boolean){try{localStorage.setItem(key,String(value))}catch{}window.dispatchEvent(new Event(event))}
export function useWordHighlighting(){return useSyncExternalStore(subscribe,snapshot,()=>true)}
