'use client'
import {Button} from '@mui/material'
import {SwapHoriz} from '@mui/icons-material'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'
import {toolbarToggleSx} from './toolbarStyles'

export default function ShortFullSwitch({full,onChange}:{full:boolean;onChange:(full:boolean)=>void}){
 const {t}=useWebsiteLocale()
 return <Button data-playback-mode={full?'full':'short'} aria-pressed={full} title={t('Viewing mode')} onClick={()=>onChange(!full)} sx={toolbarToggleSx}><SwapHoriz/>{t(full?'Full':'Short')}</Button>
}
