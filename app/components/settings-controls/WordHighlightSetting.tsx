'use client'
import {FormControlLabel,Switch} from '@mui/material'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'
import {setWordHighlighting,useWordHighlighting} from '@/app/lib/wordHighlightPreference'
export default function WordHighlightSetting(){const {t}=useWebsiteLocale();const enabled=useWordHighlighting();return <FormControlLabel label={t('Word-by-word highlighting')} control={<Switch checked={enabled} onChange={(_,value)=>setWordHighlighting(value)}/>}/>}
