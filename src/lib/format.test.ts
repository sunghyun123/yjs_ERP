import { describe, expect, it } from 'vitest'
import { format천원, sum천원, to천원 } from './format'

describe('to천원', () => {
  it('천원으로 반올림한다', () => {
    expect(to천원(1_499)).toBe(1)
    expect(to천원(1_500)).toBe(2)
    expect(to천원(49_303_999)).toBe(49_304)
  })
  it('음수: 버림이 아니라 반올림이고 -0을 만들지 않는다', () => {
    expect(to천원(-2_600)).toBe(-3)
    expect(Object.is(to천원(-500), 0)).toBe(true)
    expect(Object.is(to천원(-400), 0)).toBe(true)
  })
  it('요율 곱셈의 부동소수 오차로 1천원이 깎이지 않는다', () => {
    expect(to천원(39_386_500 - 1e-7)).toBe(39_387)
  })
})

describe('sum천원', () => {
  it('원 합계가 아니라 반올림된 행을 더한다(1,500원 두 줄 = 2+2)', () => {
    expect(sum천원([1_500, 1_500])).toBe(4)
    expect(sum천원([12_400, -2_600, null])).toBe(9)
    expect(sum천원([])).toBe(0)
  })
})

describe('format천원', () => {
  it('쉼표만 찍고 단위는 붙이지 않는다', () => {
    expect(format천원(49_303_400)).toBe('49,303')
    expect(format천원(-1_234_000)).toBe('-1,234')
  })
  it('반올림해서 0이면 0, null은 —', () => {
    expect(format천원(0)).toBe('0')
    expect(format천원(400)).toBe('0')
    expect(format천원(-400)).toBe('0')
    expect(format천원(null)).toBe('—')
  })
})
