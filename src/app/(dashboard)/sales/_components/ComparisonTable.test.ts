// 금액은 전부 지어낸 값이다.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type 결과 = { data: unknown[] | null; error: { message: string } | null }
const m = vi.hoisted(() => ({ role: 'admin' as string | null, createClient: vi.fn(), from: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: m.createClient }))
vi.mock('@/lib/auth/dashboard-access', () => ({
  getDashboardAccess: async () => ({ authenticated: true, entry: m.role && { role: m.role } }),
}))
import { ComparisonTable } from './ComparisonTable'

const monthly = Array.from({ length: 12 }, () => ({ 성과: 1_450_000, 투입: 1_050_000 }))
const 집계표줄 = [{ 달: '2026-01-01', 집계표_매출: 41_000_000, 집계표_비용: 52_000_000 }]
const 부가세줄 = [{ 연도: 2026, 기: 1, 조회일: '2026-06-30', 매출: 61_000_000, 매입_세금계산서: 20_000_000, 매입_계산서: 1_000_000, 매입_카드: 1_000_000, 매입_현금영수증: 1_000_000 }]

let 표결과: Record<string, 결과>
beforeEach(() => {
  m.role = 'admin'
  표결과 = { 손익비교_자료: { data: 집계표줄, error: null }, 부가세_자료: { data: 부가세줄, error: null } }
  m.from.mockImplementation((표: string) => {
    const 쿼리 = {
      select: () => 쿼리, eq: () => 쿼리, gte: () => 쿼리, lte: () => 쿼리,
      then: (f: (r: 결과) => unknown) => Promise.resolve(표결과[표]).then(f),
    }
    return 쿼리
  })
  m.createClient.mockResolvedValue({ from: m.from })
})
afterEach(() => { vi.clearAllMocks(); vi.restoreAllMocks() })

const 그리기 = async (year = 2026) =>
  renderToStaticMarkup(await ComparisonTable({ year, monthly, erp끝날: '2026-12-30' }))
const 칸들 = (html: string) => [...html.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/g)].map((x) => x[1].replace(/<[^>]+>/g, ''))

describe('ComparisonTable', () => {
  it('관리자에게 세 칸과 잰 것·자료 끝을 보인다. 손익은 원 단위로 뺀 뒤 반올림한다', async () => {
    const html = await 그리기()
    expect(html).toContain('ERP · 집계표 · 부가세 자료 비교')
    expect(html).toContain('2026년 누적 · 백만원 · 부가세 제외')
    // ERP: 17.4 - 12.6 = 4.8 → 5. 반올림한 17 - 13 = 4가 아니다
    expect(칸들(html)).toEqual([
      '', 'ERP', '투입비 집계표', '부가세 자료',
      '잰 것', '시공한 만큼', '급여·세금 포함', '급여 없음',
      '자료 끝', '마지막 입력일 : 12월 30일', '마지막 집계월 : 1월', '마지막 갱신일 : 6월 30일',
      '성과(매출)', '17', '41', '61',
      '투입(비용)', '13', '52', '23',
      '손익(차액)', '5', '-11', '38',
    ])
  })

  it.each(['staff', null])('관리자가 아니면(%s) 아무것도 그리지 않고 조회도 하지 않는다', async (role) => {
    m.role = role
    expect(await 그리기()).toBe('')
    expect(m.createClient).not.toHaveBeenCalled()
  })

  it('2025년 이전이면 그리지도 조회하지도 않는다', async () => {
    expect(await 그리기(2025)).toBe('')
    expect(m.createClient).not.toHaveBeenCalled()
  })

  it.each(['손익비교_자료', '부가세_자료'])('%s 조회가 실패하면 던지지 않고 표 자리에 오류만 보인다', async (표) => {
    const 기록 = vi.spyOn(console, 'error').mockImplementation(() => {})
    표결과[표] = { data: null, error: { message: '끊김' } }
    const html = await 그리기()
    expect(html).toContain('불러오지 못했습니다')
    expect(html).not.toContain('<table')
    expect(html).not.toContain('끊김')
    expect(기록).toHaveBeenCalled()
  })

  it('한쪽 자료만 없으면 그 칸만 —', async () => {
    표결과.부가세_자료 = { data: [], error: null }
    const 칸 = 칸들(await 그리기())
    expect(칸.filter((_, i) => i % 4 === 3)).toEqual(['부가세 자료', '급여 없음', '마지막 갱신일 : —', '—', '—', '—'])
    expect(칸[14]).toBe('41')
  })

  it('둘 다 없으면 표 대신 입력 화면 링크', async () => {
    표결과 = { 손익비교_자료: { data: [], error: null }, 부가세_자료: { data: [], error: null } }
    const html = await 그리기()
    expect(html).toContain('href="/admin/comparison"')
    expect(html).not.toContain('<table')
  })
})
