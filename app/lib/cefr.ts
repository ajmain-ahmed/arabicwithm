import { formatCefr } from './display'

export const CEFR_LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const

export type CefrLevel = (typeof CEFR_LEVELS)[number]

export interface CefrPalette {
  background: string
  foreground: string
  softBackground: string
  border: string
}

/** Accessible, visually distinct colours shared by every CEFR label. */
export const CEFR_PALETTE: Record<CefrLevel, CefrPalette> = {
  A0: { background: '#52665d', foreground: '#fff', softBackground: '#e8eeeb', border: '#8fa198' },
  A1: { background: '#22C55E', foreground: '#000', softBackground: '#e2f8ea', border: '#22C55E' },
  A2: { background: '#14B8A6', foreground: '#000', softBackground: '#def7f3', border: '#14B8A6' },
  B1: { background: '#3B82F6', foreground: '#000', softBackground: '#e5effe', border: '#3B82F6' },
  B2: { background: '#8B5CF6', foreground: '#000', softBackground: '#efe8fe', border: '#8B5CF6' },
  C1: { background: '#F59E0B', foreground: '#000', softBackground: '#fff2dc', border: '#F59E0B' },
  C2: { background: '#EF4444', foreground: '#000', softBackground: '#fde8e8', border: '#EF4444' },
}

const FALLBACK_PALETTE: CefrPalette = {
  background: '#5f5954',
  foreground: '#fff',
  softBackground: '#efedeb',
  border: '#aaa39e',
}

export function parseCefrLevel(value: string | undefined | null): CefrLevel | null {
  const match = formatCefr(value).match(/(?:^|[^A-Z0-9])(A0|A1|A2|B1|B2|C1|C2)(?=$|[^A-Z0-9])/)
  return match?.[1] as CefrLevel | undefined ?? null
}

export function getCefrPalette(value: string | undefined | null): CefrPalette {
  const level = parseCefrLevel(value)
  return level ? CEFR_PALETTE[level] : FALLBACK_PALETTE
}

/** Filter controls use the same solid colours as badges in either theme. */
export function cefrControlSx(value: string) {
  const palette=getCefrPalette(value)
  const colors={backgroundColor:palette.background,color:palette.foreground,borderColor:palette.border}
  return {...colors,'&:hover':colors,'&.Mui-selected':{...colors,outline:'2px solid currentColor',outlineOffset:-3},'&:disabled':{...colors,cursor:'not-allowed'}}
}

