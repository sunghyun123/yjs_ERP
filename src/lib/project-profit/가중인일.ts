// src/lib/project-profit/가중인일.ts
// 투입실적 한 행 → 급여·공용·공통비를 나누는 무게. 야간과 주말은 평일 주간의 1.5배다.
import type { 투입상세수량 } from '@/app/(dashboard)/_lib/calc'

export const 할증 = 1.5
export const 인일구분 = '상용직'

/** 토·일만 주말이다(공휴일은 평일로 본다). 날짜 글자만으로 셈해 시간대가 끼지 않게 한다. */
export function 주말인가(날짜: string): boolean {
  const [y, m, d] = 날짜.split('-').map(Number)
  const 요일 = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return 요일 === 0 || 요일 === 6
}

/** 주말 야간도 1.5배다. 두 할증을 겹쳐 곱하지 않는다. */
export function 가중인일(투입일: string, 상세목록: 투입상세수량[]): number {
  let 합 = 0
  for (const r of 상세목록) {
    if (r.투입구분 !== 인일구분) continue
    const 주 = Number(r.주간수량) || 0
    const 야 = Number(r.야간수량) || 0
    합 += 주말인가(투입일) ? (주 + 야) * 할증 : 주 + 야 * 할증
  }
  return 합
}
