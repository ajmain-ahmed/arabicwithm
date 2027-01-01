'use client'

import {Box, Button, FormControlLabel, Switch, Typography} from '@mui/material'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'
import PlayerSettingsPopover from './PlayerSettingsPopover'

export interface SettingsDialogProps {
  anchorEl: HTMLElement | null
  onClose: () => void
  showDiacritics: boolean
  onToggleDiacritics: () => void
  textFont: 'naskh' | 'garamond' | 'amiri'
  onTextFontChange: (value: 'naskh' | 'garamond' | 'amiri') => void
  jumpVideoToTappedWord: boolean
  onToggleJumpVideoToTappedWord: () => void
  onEdit?: () => void
}
export default function SettingsDialog({anchorEl,onClose,showDiacritics,onToggleDiacritics,textFont,onTextFontChange,jumpVideoToTappedWord,onToggleJumpVideoToTappedWord,onEdit}: SettingsDialogProps) {
  const {t} = useWebsiteLocale()
  return <PlayerSettingsPopover anchorEl={anchorEl} onClose={onClose}>
    <FormControlLabel label={t('Show Diacritics')} control={<Switch size="small" checked={showDiacritics} onChange={onToggleDiacritics}/>}/>
    <FormControlLabel label={t('Jump video to tapped word')} control={<Switch size="small" checked={jumpVideoToTappedWord} onChange={onToggleJumpVideoToTappedWord}/>}/>
    <Box sx={{display:'flex',alignItems:'center',gap:.5,flexWrap:'wrap',minHeight:44}}>
      <Typography sx={{fontSize:12,mr:'auto'}}>{t('Arabic Font')}</Typography>
      {(['naskh','garamond','amiri'] as const).map(font=><Button key={font} aria-pressed={textFont===font} onClick={()=>onTextFontChange(font)} sx={{minWidth:44,minHeight:44,px:.5,fontSize:11,color:'var(--awm-bark)',background:textFont===font?'rgba(184,134,11,.14)':'transparent',borderRadius:'12px'}}>{t(font[0].toUpperCase()+font.slice(1))}</Button>)}
    </Box>
    {onEdit&&<Button size="small" onClick={()=>{onClose();onEdit()}} sx={{fontSize:12,minHeight:44}}>{t('Edit episode')}</Button>}
  </PlayerSettingsPopover>
}
