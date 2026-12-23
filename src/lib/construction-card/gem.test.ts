import { describe, expect, it } from 'vitest'
import { gem링크검사, 보여줄Gem링크 } from './gem'

describe('gem링크검사', () => {
  it('https 링크는 앞뒤 공백을 지우고 통과', () => {
    expect(gem링크검사('  https://gemini.google.com/gem/abc  ')).toEqual({ ok: true, 값: 'https://gemini.google.com/gem/abc' })
  })
  it('빈칸·공백뿐·null은 지움(null)', () => {
    expect(gem링크검사('')).toEqual({ ok: true, 값: null })
    expect(gem링크검사('   ')).toEqual({ ok: true, 값: null })
    expect(gem링크검사(null)).toEqual({ ok: true, 값: null })
  })
  it('javascript: 주소는 거절', () => {
    expect(gem링크검사('javascript:alert(1)').ok).toBe(false)
  })
  it('http·스킴 없음·대문자 HTTPS는 거절(DB check와 같은 규칙)', () => {
    expect(gem링크검사('http://gemini.google.com').ok).toBe(false)
    expect(gem링크검사('gemini.google.com/gem/abc').ok).toBe(false)
    expect(gem링크검사('HTTPS://gemini.google.com').ok).toBe(false)
  })
  it('중간 공백은 거절', () => {
    expect(gem링크검사('https://gemini.google.com/gem/a b').ok).toBe(false)
  })
})

describe('보여줄Gem링크', () => {
  it('정상 링크는 그대로, 없거나 위험하면 null(버튼 숨김)', () => {
    expect(보여줄Gem링크('https://x.y/z')).toBe('https://x.y/z')
    expect(보여줄Gem링크(null)).toBeNull()
    expect(보여줄Gem링크('javascript:alert(1)')).toBeNull()
  })
})
