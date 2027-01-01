import {beforeEach,describe,expect,it,vi} from 'vitest'
import {DEFAULT_VIDEO_TEXT,getVideoTextSizes,setVideoTextSizes,VIDEO_TEXT_KEY} from './videoTextPreferences'

beforeEach(()=>{localStorage.clear()})
describe('shared video text preferences',()=>{
 it('defaults to existing Small without changing other activities',()=>{
  localStorage.setItem('awm-grammar-settings',JSON.stringify({arabicSize:4}))
  expect(getVideoTextSizes()).toEqual(DEFAULT_VIDEO_TEXT)
  expect(localStorage.getItem(VIDEO_TEXT_KEY)).toBeNull()
 })
 it('retains explicit legacy sizes independently and never treats zero as missing',()=>{
  localStorage.setItem('awm-for-you-settings',JSON.stringify({arabicSize:0,englishSize:4,meanings:false}))
  expect(getVideoTextSizes()).toEqual({arabicSize:0,englishSize:4})
  setVideoTextSizes({arabicSize:1})
  expect(getVideoTextSizes()).toEqual({arabicSize:1,englishSize:4})
  expect(JSON.parse(localStorage.getItem('awm-for-you-settings')!).meanings).toBe(false)
 })
 it('uses Small for corrupt or missing preferences',()=>{
  localStorage.setItem('awm-for-you-settings','null');localStorage.setItem(VIDEO_TEXT_KEY,'broken')
  expect(getVideoTextSizes()).toEqual(DEFAULT_VIDEO_TEXT)
  localStorage.setItem(VIDEO_TEXT_KEY,JSON.stringify({arabicSize:-1,englishSize:3}))
  expect(getVideoTextSizes()).toEqual({arabicSize:0,englishSize:3})
 })
 it('resets both sizes and publishes updates without erasing legacy content',()=>{
  const listener=vi.fn();window.addEventListener('awm-video-text-sizes-changed',listener)
  setVideoTextSizes({arabicSize:4,englishSize:2});setVideoTextSizes(DEFAULT_VIDEO_TEXT)
  expect(getVideoTextSizes()).toEqual(DEFAULT_VIDEO_TEXT);expect(listener).toHaveBeenCalledTimes(2)
  window.removeEventListener('awm-video-text-sizes-changed',listener)
 })
 it('retains changes when storage is unavailable',()=>{
  const read=vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('blocked')})
  const write=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('blocked')})
  try{setVideoTextSizes({englishSize:2});expect(getVideoTextSizes().englishSize).toBe(2)}finally{read.mockRestore();write.mockRestore()}
 })
 it('retains immediate adjustments when the storage quota prevents writes',()=>{
  const write=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('quota')})
  try{setVideoTextSizes({arabicSize:3});expect(getVideoTextSizes().arabicSize).toBe(3)}finally{write.mockRestore();setVideoTextSizes(DEFAULT_VIDEO_TEXT)}
 })
})
