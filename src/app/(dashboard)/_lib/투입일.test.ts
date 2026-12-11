import { describe, expect, it } from 'vitest'
import { build투입일목록, parse기간, type 투입실적행 } from './투입일'

/** 숫자 칸이 전부 0인 투입실적 행 — 필요한 칸만 덮어쓴다 */
function 행(over: Partial<투입실적행> & { 지중no?: string | null; 공사명?: string } = {}): 투입실적행 {
  const { 지중no = 'G-001', 공사명 = '테스트공사', ...rest } = over
  return {
    id: 1,
    수주_id: 10,
    투입일: '2026-11-12',
    상용직_주: 0,
    상용직_야: 0,
    외주1: 0,
    기타재료비: 0,
    생성자: 'tester',
    생성일: '2026-11-12T09:00:00+00:00',
    수주: { 지중no, 공사명 },
    ...rest,
  }
}

describe('build투입일목록', () => {
  it('숫자 칸이 전부 0인 행은 실적이 아니라 버린다 (id·수주_id 는 숫자여도 실적 아님)', () => {
    expect(build투입일목록([행({ id: 999, 수주_id: 999 })])).toEqual([])
  })

  it('숫자 칸이 하나라도 0이 아니면 포함한다', () => {
    expect(build투입일목록([행({ 상용직_야: 1 })])).toEqual([
      { 지중no: 'G-001', 공사명: '테스트공사', 날짜: '2026-11-12' },
    ])
  })

  it('타입에 없는 새 숫자 칸도 실적으로 센다 — select(*)로 받아 자동 포함', () => {
    expect(build투입일목록([행({ 신규장비_주: 2 })])).toHaveLength(1)
  })

  it('실적 칸이 숫자로 하나도 안 오면(문자열 "1.5" 등) 빈 목록 대신 throw — 조용한 절단 방지', () => {
    const 문자열행 = { id: 7, 수주_id: 10, 투입일: '2026-11-12', 상용직_주: '1.5', 수주: { 지중no: 'G-001', 공사명: 'x' } }
    expect(() => build투입일목록([문자열행 as unknown as 투입실적행])).toThrow(/id=7/)
  })

  it('같은 날 같은 공사 2행은 하나로', () => {
    const out = build투입일목록([행({ id: 1, 상용직_주: 1 }), 행({ id: 2, 외주1: 500 })])
    expect(out).toHaveLength(1)
  })

  it('지중no 앞뒤 공백은 trim — 공백만 다른 두 행도 같은 열쇠', () => {
    const out = build투입일목록([
      행({ id: 1, 지중no: ' G-001 ', 상용직_주: 1 }),
      행({ id: 2, 지중no: 'G-001', 상용직_주: 1 }),
    ])
    expect(out).toEqual([{ 지중no: 'G-001', 공사명: '테스트공사', 날짜: '2026-11-12' }])
  })

  it('지중no 가 비거나 null 이면 맞출 열쇠가 없어 버린다', () => {
    expect(
      build투입일목록([
        행({ 지중no: '', 상용직_주: 1 }),
        행({ 지중no: '   ', 상용직_주: 1 }),
        행({ 지중no: null, 상용직_주: 1 }),
      ]),
    ).toEqual([])
  })

  it('다른 날·다른 공사는 각각 남고 날짜 → 지중no 순으로 정렬', () => {
    const out = build투입일목록([
      행({ id: 1, 투입일: '2026-11-13', 지중no: 'A', 상용직_주: 1 }),
      행({ id: 2, 투입일: '2026-11-12', 지중no: 'B', 상용직_주: 1 }),
      행({ id: 3, 투입일: '2026-11-12', 지중no: 'A', 상용직_주: 1 }),
    ])
    expect(out.map((x) => `${x.날짜} ${x.지중no}`)).toEqual([
      '2026-11-12 A',
      '2026-11-12 B',
      '2026-11-13 A',
    ])
  })
})

describe('parse기간', () => {
  it('정상: 한 달', () => {
    expect(parse기간('2026-11-01', '2026-11-30')).toEqual({
      ok: true,
      value: { from: '2026-11-01', to: '2026-11-30' },
    })
  })

  it('하루(from = to)는 허용', () => {
    expect(parse기간('2026-11-12', '2026-11-12').ok).toBe(true)
  })

  it('파라미터 없음·빈 문자열은 거절 (기본 기간으로 바꾸지 않는다)', () => {
    expect(parse기간(null, '2026-11-30').ok).toBe(false)
    expect(parse기간('2026-11-01', null).ok).toBe(false)
    expect(parse기간('', '2026-11-30').ok).toBe(false)
  })

  it('형식 오류 거절', () => {
    expect(parse기간('2026-0912', '2026-09-30').ok).toBe(false)
    expect(parse기간('2026/11/01', '2026-11-30').ok).toBe(false)
    expect(parse기간('2026-11-1', '2026-11-30').ok).toBe(false)
  })

  it('달력에 없는 날짜 거절 (2/30, 11/31)', () => {
    expect(parse기간('2026-02-01', '2026-02-30').ok).toBe(false)
    expect(parse기간('2026-11-01', '2026-11-31').ok).toBe(false)
  })

  it('from > to 거절', () => {
    expect(parse기간('2026-11-30', '2026-11-01').ok).toBe(false)
  })

  it('62일까지 허용, 63일 거절 (양 끝 포함)', () => {
    // 11/01 ~ 01/01 = 30 + 31 + 1 = 62일
    expect(parse기간('2026-11-01', '2027-01-01').ok).toBe(true)
    expect(parse기간('2026-11-01', '2027-01-02').ok).toBe(false)
  })
})
