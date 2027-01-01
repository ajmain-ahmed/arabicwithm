'use client'
import {useWebsiteLocale} from '@/app/components/WebsiteLocaleProvider'

import { Box, IconButton, Typography } from '@mui/material'
import { Add, Remove } from '@mui/icons-material'

export const TEXT_SCALES = [.8, .9, 1, 1.15, 1.3] as const
const labels = ['Small', 'Compact', 'Medium', 'Large', 'Extra large']
export function safeTextSize(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < TEXT_SCALES.length ? value : 2
}
export default function TextSizeControl({ label, value, onChange, compact = false }: { label: string; value: number; onChange: (value: number) => void; compact?: boolean }) {
  const {t}=useWebsiteLocale()
  return <Box data-text-size={label} sx={{ my: compact ? 0 : 1, display:compact?'flex':'block',alignItems:'center',justifyContent:'space-between',gap:.5 }}><Typography sx={{ fontSize: compact?12:14 }}>{label}</Typography><Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: compact?0:1 }}>
    <IconButton aria-label={t('Decrease {label}',{label})} disabled={value === 0} onClick={() => onChange(value - 1)} sx={compact?{width:44,height:44}:undefined}><Remove sx={compact?{fontSize:16}:undefined}/></IconButton>
    <Typography aria-live="polite" sx={{ fontSize: compact?11:14,minWidth:compact?42:undefined,textAlign:'center' }}>{t(labels[value])}</Typography>
    <IconButton aria-label={t('Increase {label}',{label})} disabled={value === TEXT_SCALES.length - 1} onClick={() => onChange(value + 1)} sx={compact?{width:44,height:44}:undefined}><Add sx={compact?{fontSize:16}:undefined}/></IconButton>
  </Box></Box>
}
