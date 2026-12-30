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
  A1: { background: '#C8E6C9', foreground: '#315B3B', softBackground: '#C8E6C9', border: '#C8E6C9' },
  A2: { background: '#BFE5DF', foreground: '#245E55', softBackground: '#BFE5DF', border: '#BFE5DF' },
  B1: { background: '#C5DDF5', foreground: '#315780', softBackground: '#C5DDF5', border: '#C5DDF5' },
  B2: { background: '#DCD0F2', foreground: '#604580', softBackground: '#DCD0F2', border: '#DCD0F2' },
  C1: { background: '#F5E2B8', foreground: '#79591E', softBackground: '#F5E2B8', border: '#F5E2B8' },
  C2: { background: '#F2C6CE', foreground: '#873D50', softBackground: '#F2C6CE', border: '#F2C6CE' },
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

