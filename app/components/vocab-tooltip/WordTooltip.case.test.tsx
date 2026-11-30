import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import WordTooltip from './WordTooltip'
import { readGrammaticalCase } from '@/app/lib/bookTokenGrammar'
import { forYouTokens } from '@/app/lib/forYou'

const entry = { arabic: '\u0627\u0644\u0641\u0635\u0644', english: 'chapter', transliteration: 'al-fa?lu', cefr: 'A1', pos: 'noun' }

describe('authored grammatical case in shared word details', () => {
  it.each([
    ['\u0645\u064e\u0631\u0652\u0641\u064f\u0648\u0639\u064c', 'Nominative'],
    ['\u0645\u064e\u0646\u0652\u0635\u064f\u0648\u0628\u064c', 'Accusative'],
    ['\u0645\u064e\u062c\u0652\u0631\u064f\u0648\u0631\u064c', 'Genitive'],
    ['\u0645\u064e\u062c\u0652\u0632\u064f\u0648\u0645\u064c', 'Jussive'],
  ])('hides case %s and %s while preserving vocabulary', (arabic, english) => {
    const html = renderToStaticMarkup(<WordTooltip entry={{ ...entry, grammatical_case: { arabic, english } }} />)
    expect(html).not.toContain('Grammatical case')
    expect(html).not.toContain(english)
    expect(html).not.toContain(arabic)
    expect(html).toContain(entry.arabic)
    for (const text of ['chapter', 'A1', 'Noun', 'al-fa?lu']) expect(html).toContain(text)
  })

  it.each([undefined, null, {}, { arabic: ' ', english: null }, 'invalid', { arabic: {} }])('omits unusable metadata %j', value => {
    expect(readGrammaticalCase(value)).toBeUndefined()
    expect(renderToStaticMarkup(<WordTooltip entry={{ ...entry, grammatical_case: readGrammaticalCase(value) }} />)).not.toContain('Grammatical case')
  })

  it.each([{ arabic: '?????????', english: null }, { english: 'Nominative' }])('handles partial metadata %j', grammatical_case => {
    const html = renderToStaticMarkup(<WordTooltip entry={{ ...entry, grammatical_case }} />)
    expect(html).not.toContain('Grammatical case')
    expect(html).not.toContain('Nominative')
    expect(html).not.toContain('[object Object]')
  })

  it('preserves case through standalone transcript token normalization', () => {
    const grammatical_case = { arabic: '?????????', english: 'Nominative' }
    expect(forYouTokens({ tokens: [{ ...entry, grammatical_case }] }, null)[0].grammatical_case).toEqual(grammatical_case)
  })
})
