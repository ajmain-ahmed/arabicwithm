import { expect, it } from 'vitest'
import { canonicalUnits, normalizePhrase } from './canonical'
import { extractPhrases } from './phrases'
import notes from './usageNotes.json'
it('holds an arbitrary authored phrase label below the automatic write threshold', () => {
  const units = canonicalUnits({kind:'episode',id:'test',title:'test',language:'ar',url:'/',content:[{tokens:[{arabic:'كرة السلة',english:'basketball',transliteration:'kurat as-salla',pos:'phrase'}]}]})
  expect(extractPhrases(units)[0].confidence).toBeLessThan(0.98)
})
it('discovers advanced expressions in Arabic translations and preserves source context', () => {
  const units = canonicalUnits({kind:'transcript',id:'test',title:'test',language:'en',url:'/',content:[{translation:'كَانَ الْعَمَلُ عَلَى قَدَمٍ وَسَاقٍ.',tokens:[{english:'Work was in full swing.'}]}]})
  const phrase = extractPhrases(units).find(p => normalizePhrase(p.arabic)==='على قدم وساق')!
  expect(phrase.english).toBe('in full swing')
  expect(phrase.cefr).toBe('C1')
  expect(phrase.unit.english).toBe('Work was in full swing.')
})
it('uses contextual learner guidance rather than extraction metadata', () => {
  expect(notes['كيف تجرؤ']).toContain('confrontational')
  expect(Object.values(notes).join(' ')).not.toMatch(/corpus backfill|authored phrase|provider|confidence/i)
})
