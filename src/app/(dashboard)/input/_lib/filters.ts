// 투입실적 현황 조회 필터 (2026-12-30, 사장님 요청). 수주대장 필터(orders/_lib/filters.ts)와 같은 방식의 순수 함수.
import { 투입상세, type 투입상세수량 } from '../../_lib/calc'
import { 공사구분정규화 } from '../../_lib/수주분류'
import type { 투입실적행 } from '../_types'

export const 전체 = '전체'
export const 없음 = '(없음)'

export type 투입필터조건 = {
  검색어: string
  공사구분: string
  원청사: string
  공사담당: string
  준공: '전체' | '준공 전' | '준공'
  투입구분: string
  주야: '전체' | '주간' | '야간'
}

export const 초기필터: 투입필터조건 = {
  검색어: '', 공사구분: 전체, 원청사: 전체, 공사담당: 전체, 준공: '전체', 투입구분: 전체, 주야: '전체',
}

export const 준공옵션 = ['전체', '준공 전', '준공'] as const
export const 주야옵션 = ['전체', '주간', '야간'] as const

const 이름 = (v: string | null | undefined) => v?.trim() || 없음

const 축값 = {
  공사구분: (r: 투입실적행) => 공사구분정규화(r.수주?.공사구분 ?? null),
  원청사: (r: 투입실적행) => 이름(r.수주?.원청사?.거래처명),
  공사담당: (r: 투입실적행) => 이름(r.수주?.공사담당),
}
export type 목록축 = keyof typeof 축값

/** 고른 투입구분·주야에 해당하는 수량. 필터 판정과 화면의 수량 합계가 같은 값을 쓴다. */
export function 투입수량(상세: 투입상세수량[], 투입구분: string): { 주간: number; 야간: number } {
  const 합 = { 주간: 0, 야간: 0 }
  for (const d of 상세) {
    if (투입구분 !== 전체 && d.투입구분 !== 투입구분) continue
    합.주간 += Number(d.주간수량) || 0
    합.야간 += Number(d.야간수량) || 0
  }
  return 합
}

export function 투입필터(rows: 투입실적행[], 조건: 투입필터조건): 투입실적행[] {
  const q = 조건.검색어.trim().toLowerCase()
  return rows.filter((row) => {
    if (q && !(row.수주?.공사명 ?? '').toLowerCase().includes(q) && !(row.수주?.지중no ?? '').toLowerCase().includes(q)) return false
    for (const 축 of ['공사구분', '원청사', '공사담당'] as const) {
      if (조건[축] !== 전체 && 축값[축](row) !== 조건[축]) return false
    }
    if (조건.준공 !== '전체' && (row.수주?.준공여부 ?? false) !== (조건.준공 === '준공')) return false
    if (조건.투입구분 !== 전체 || 조건.주야 !== '전체') {
      const { 주간, 야간 } = 투입수량(투입상세(row), 조건.투입구분)
      if (조건.주야 === '전체' ? !주간 && !야간 : !{ 주간, 야간 }[조건.주야]) return false
    }
    return true
  })
}

/**
 * 드롭다운 선택지. 필터 결과가 아니라 조회 기간 전체에서 뽑는다(걸수록 선택지가 사라지지 않게).
 * 기간을 바꿔 고른 값이 자료에 없어져도 선택지에는 남긴다 — 빠지면 칸이 비어 보이는데 필터는 걸려 있게 된다.
 */
export function 선택목록(rows: 투입실적행[], 축: 목록축, 고른값: string): string[] {
  const 값들 = new Set(rows.map(축값[축]))
  if (고른값 !== 전체) 값들.add(고른값)
  const 이름들 = [...값들].filter((v) => v !== 없음).sort((a, b) => a.localeCompare(b, 'ko'))
  return [전체, ...이름들, ...(값들.has(없음) ? [없음] : [])]
}

export function 필터적용중(조건: 투입필터조건): boolean {
  return (Object.keys(초기필터) as (keyof 투입필터조건)[]).some((k) => 조건[k].trim() !== 초기필터[k])
}
