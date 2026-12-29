import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { build손익응답 } from '@/app/api/mcp/_lib/응답'
import { 이력별손익 } from '@/lib/construction-card/이력별손익'
import { 단가목록 as 새단가, 투입 } from '@/lib/project-profit/테스트자료'
import type { Database } from '@/types/database'
import { calc합계, 외주칸보임 } from './calc'
import { getMonthlyKpiData } from './monthly-kpi'
import type { 준공수주Row } from './성과재료'
import { aggregate공사별손익, load공사별손익재료 } from './공사별손익'
import { load자재외주, 계산서표시만들기, 투입모으기, type 자재외주, type 자재외주행 } from './투입모음'

const 단가목록 = 새단가.map((d) => ({ ...d, 적용시작일: '2025-01-01' }))
const 행 = (수주_id: number, 날짜: string, 금액: number, 출처: 자재외주행['출처'] = '계산서'): 자재외주행 => ({ 수주_id, 날짜, 금액, 출처 })
const 합 = (목록: { 금액: number }[]) => 목록.reduce((s, r) => s + r.금액, 0)
const 손적음 = { 외주1: 1000, 외주2: 200, 기타재료비: 30 }
/** 상용직 1명: (100 + 재료비 10) × 1.06 = 110 + 7(반올림) */
const 하루 = 117

describe('기준일 경계', () => {
  it('2025-12-31은 손으로 적은 외주비를 넣고, 2026-01-01은 넣지 않는다', () => {
    expect(calc합계(투입(1, '2025-12-31', { 상용직: [1, 0] }, 손적음), 단가목록)).toBe(하루 + 1230)
    expect(calc합계(투입(1, '2026-01-01', { 상용직: [1, 0] }, 손적음), 단가목록)).toBe(하루)
  })
  it('입력 칸은 2025년이면 늘, 2026년이면 저장된 값이 있을 때만 보인다', () => {
    const 빈값 = { 외주1: 0, 외주2: 0, 기타재료비: 0 }
    expect(외주칸보임('2025-12-31', null)).toBe(true)
    expect(외주칸보임('2026-01-01', null)).toBe(false)
    expect(외주칸보임('2026-01-01', 빈값)).toBe(false)
    for (const 칸 of ['외주1', '외주2', '기타재료비']) expect(외주칸보임('2026-01-01', { ...빈값, [칸]: 1 }), 칸).toBe(true)
  })
})

describe('투입모으기', () => {
  it('기간의 끝은 넣지 않고, 음수와 투입실적 없는 공사의 계산서도 넣는다', () => {
    const 자재외주 = { 행: [행(1, '2026-01-31', 500), 행(1, '2026-02-01', 9000), 행(2, '2026-01-01', -40)] }
    const r = 투입모으기({ 투입실적: [투입(1, '2026-01-10', { 상용직: [1, 0] }, 손적음)], 단가목록, 자재외주 }, '2026-01-01', '2026-02-01')
    expect(r.map((x) => [x.수주_id, x.종류, x.금액])).toEqual([[1, '투입실적', 하루], [1, '자재외주', 500], [2, '자재외주', -40]])
  })
})

describe('화면마다 같은 값', () => {
  const 수주 = [1, 2, 3].map((id) => ({ id, 지중no: `T-${id}`, 공사명: `시험${id}` }) as 준공수주Row)
  const 공사이력 = [
    { 작업일자: '2026-12-05', 수주_id: 1, 성과금액: 50_000 }, { 작업일자: '2026-11-05', 수주_id: 1, 성과금액: 20_000 },
    { 작업일자: '2026-12-07', 수주_id: 2, 성과금액: 3_000 },
  ]
  const 투입실적 = [
    투입(1, '2026-11-03', { 상용직: [3, 0] }, 손적음), 투입(1, '2026-12-03', { 상용직: [2, 1] }), 투입(2, '2026-12-04', { 일용직: [1, 0] }, 손적음),
  ]
  // 공사 1은 계산서, 2는 손 입력, 3은 투입실적 없이 계산서만
  const 자재외주: 자재외주 = {
    행: [행(1, '2026-11-20', 8000), 행(1, '2026-12-20', 4000), 행(1, '2026-12-21', -1000), 행(2, '2026-12-04', 1230, '손입력'), 행(3, '2026-12-09', 700)],
    업로드: [],
  }
  const 손익 = aggregate공사별손익({ 투입실적, 단가목록, 자재외주, 공사이력전체: 공사이력, 수주 }, 2026)

  it('매출손익 12월 = 홈 = 대시보드 API = MCP', async () => {
    // 홈은 1년치, 대시보드 API는 한 달치 투입실적을 넘긴다
    for (const 넘긴투입 of [투입실적, 투입실적.filter((r) => r.투입일 >= '2026-12-01')]) {
      const kpi = await getMonthlyKpiData(
        {} as SupabaseClient<Database>, new Date('2026-12-29T03:00:00Z'), Promise.resolve({ 공사이력, 수주 }),
        Promise.resolve({ year: 2026, 투입실적: 넘긴투입, 단가: 단가목록 }), Promise.resolve(자재외주),
      )
      expect(kpi.amounts.monthlyInput).toBe(손익.monthly[11].투입)
      expect(kpi.amounts.monthlyProfit).toBe(손익.monthly[11].성과 - 손익.monthly[11].투입)
    }
    expect(build손익응답(손익, 2026, 12).합계.투입).toBe(손익.monthly[11].투입)
  })
  it('매출손익 공사 합계 = 카드 합계, 달 합계 = 공사 합계', () => {
    for (const p of 손익.pivotData) {
      const 내것 = 투입모으기({
        투입실적: 투입실적.filter((r) => r.수주_id === p.id), 단가목록, 자재외주: { 행: 자재외주.행.filter((r) => r.수주_id === p.id) },
      })
      const 카드 = 이력별손익([], 내것.filter((r) => r.종류 === '투입실적').map((r) => ({ 투입일: r.날짜, 금액: r.금액 })),
        합(내것.filter((r) => r.종류 === '자재외주')))
      expect(카드.합계.투입원, p.지중no).toBe(p.투입금액)
    }
    expect(손익.pivotData.reduce((s, p) => s + p.투입금액, 0)).toBe(손익.monthly.reduce((s, m) => s + m.투입, 0))
  })
  it('투입실적이 없고 계산서만 있는 공사도 표에 나온다', () =>
    expect(손익.pivotData.find((p) => p.id === 3)).toMatchObject({ 투입금액: 700, 손익금액: -700 }))
})

describe('조회 실패를 0원이나 계산서 뺀 금액으로 보이지 않는다', () => {
  const 가짜 = (rpc: unknown) => {
    const q: Record<string, unknown> = {}
    for (const k of ['select', 'gte', 'lt', 'eq', 'order']) q[k] = () => q
    q.range = async () => ({ data: [], error: null })
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok)
    return { from: () => q, rpc } as unknown as SupabaseClient<Database>
  }
  it.each([
    ['오류', { data: null, error: { message: '권한 없음' } }],
    ['null', { data: null, error: null }],
    ['모양이 다른 응답', { data: { 행: [] }, error: null }],
  ])('DB 함수가 %s을 돌려주면 매출손익·MCP와 홈·대시보드 API가 모두 던진다', async (_, 응답) => {
    const supabase = 가짜(async () => 응답)
    await expect(load자재외주(supabase)).rejects.toThrow(/자재·외주 금액 조회 실패/)
    await expect(load공사별손익재료(supabase, 2026)).rejects.toThrow(/자재·외주 금액 조회 실패/)
    await expect(getMonthlyKpiData(supabase, new Date('2026-12-29T03:00:00Z'))).rejects.toThrow(/자재·외주 금액 조회 실패/)
  })
  it('2025년은 함수를 부르지 않아 그쪽 실패에 막히지 않는다', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: 'x' } }))
    expect((await load공사별손익재료(가짜(rpc), 2025)).자재외주.행).toEqual([])
    expect(rpc).not.toHaveBeenCalled()
  })
  it('기준일을 넘겨 부른다', async () => {
    const rpc = vi.fn(async () => ({ data: { 행: [], 업로드: [] }, error: null }))
    await load자재외주(가짜(rpc))
    expect(rpc).toHaveBeenCalledWith('자재외주_집계', { p_기준일: '2026-01-01' })
  })
})

describe('계산서표시만들기', () => {
  const 올림 = (기간시작: string, 기간끝: string, 생성일 = '2026-12-12T03:00:00Z') => ({ 기간시작, 기간끝, 생성일 })

  it('2025년까지는 표시하지 않는다', () => expect(계산서표시만들기(2025, [], '2026-12')).toBeNull())
  it('확정되지 않은 달만 잠정이고, 아직 오지 않은 달은 잠정이 아니다', () => {
    const r = 계산서표시만들기(2026, [올림('2026-01-01', '2026-10-31')], '2026-11')!
    expect(r.잠정).toEqual([...Array(10).fill(false), true, false])
    expect(r.안내).toBe('2026년부터 자재·외주 계산서 포함 · 계산서 10월까지 확정')
  })
  it('앞쪽에 빈 달이 있으면 함께 적는다', () => {
    const r = 계산서표시만들기(2026, [올림('2026-01-02', '2026-11-30')], '2026-12')!
    expect(r.안내).toMatch(/계산서 11월까지 확정\(1월 제외\)$/)
    expect([r.잠정[0], r.잠정[1], r.잠정[11]]).toEqual([true, false, true])
  })
  it('올린 적이 없으면 확정된 달이 없다고 적는다', () => {
    const r = 계산서표시만들기(2026, [], '2026-02')!
    expect(r.안내).toMatch(/확정된 달 없음$/)
    expect(r.잠정.filter(Boolean)).toHaveLength(2)
  })
  it('MCP 응답에는 묻는 기간이 잠정일 때만 경고를 붙이고, 2025년이면 안내가 없다', () => {
    const 결과 = { pivotData: [], monthly: Array.from({ length: 12 }, () => ({ 성과: 0, 투입: 0 })) }
    const 표시 = 계산서표시만들기(2026, [올림('2026-01-01', '2026-11-30')], '2026-12')
    expect(build손익응답(결과, 2026, 11, 표시).안내).not.toMatch(/잠정/)
    expect(build손익응답(결과, 2026, 12, 표시).안내).toMatch(/잠정/)
    expect(build손익응답(결과, 2026, null, 표시).안내).toMatch(/잠정/)
    expect(build손익응답(결과, 2025, null, null)).not.toHaveProperty('안내')
  })
})
