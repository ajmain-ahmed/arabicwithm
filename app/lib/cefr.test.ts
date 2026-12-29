import { describe, expect, it } from 'vitest'
import { CEFR_LEVELS, CEFR_PALETTE, getCefrPalette, parseCefrLevel, cefrControlSx } from './cefr'

describe('CEFR colour palette', () => {
  it('uses the requested colour codes with normal-text contrast in either theme',()=>{
    const expected={A1:'#22C55E',A2:'#14B8A6',B1:'#3B82F6',B2:'#8B5CF6',C1:'#F59E0B',C2:'#EF4444'} as const
    const luminance=(hex:string)=>{
      const values=hex.slice(1).match(/../g)!.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
      return values[0]*.2126+values[1]*.7152+values[2]*.0722
    }
    for(const level of Object.keys(expected) as (keyof typeof expected)[]){
      expect(CEFR_PALETTE[level].background).toBe(expected[level])
      expect(CEFR_PALETTE[level].foreground).toBe('#000')
      expect((luminance(expected[level])+.05)/.05).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('assigns every CEFR level a distinct colour', () => {
    const colors = CEFR_LEVELS.map((level) => CEFR_PALETTE[level].background)
    expect(new Set(colors).size).toBe(CEFR_LEVELS.length)
  })
  it('keeps filter colours consistent across selected, hover and disabled states',()=>{
    for(const level of CEFR_LEVELS){
      const sx=cefrControlSx(level)
      expect(sx.backgroundColor).toBe(CEFR_PALETTE[level].background)
      expect(sx['&:hover'].backgroundColor).toBe(sx.backgroundColor)
      expect(sx['&.Mui-selected'].backgroundColor).toBe(sx.backgroundColor)
      expect(sx['&:disabled'].backgroundColor).toBe(sx.backgroundColor)
    }
  })

  it('normalises lowercase and composite level labels', () => {
    expect(parseCefrLevel('a1')).toBe('A1')
    expect(parseCefrLevel('A2-B1')).toBe('A2')
    expect(getCefrPalette('b2')).toBe(CEFR_PALETTE.B2)
  })

  it('provides a neutral fallback for non-CEFR labels', () => {
    expect(parseCefrLevel('Beginner')).toBeNull()
    expect(getCefrPalette('Beginner').background).toBe('#5f5954')
  })
})
