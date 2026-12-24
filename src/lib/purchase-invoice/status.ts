// src/lib/purchase-invoice/status.ts
// 계산서 한 장의 상태와 상태별 합계. 저장하지 않고 볼 때마다 판정한다(규칙을 고치면 과거에도 바로 반영).
import type { 매입계산서_배정Row, 매입거래처_규칙Row } from '@/types/database'
import type { 공사후보 } from './suggest'

export const 상태들 = ['미확인', '확인 필요', '자동', '확정'] as const
export type 계산서상태 = (typeof 상태들)[number]

/** 위가 우선: 사람이 저장한 배정 → 공사 후보 → 거래처 규칙 → 단서 없음. */
export function 상태판정(배정들: 매입계산서_배정Row[], 후보들: 공사후보[], 규칙: 매입거래처_규칙Row | null): 계산서상태 {
  if (배정들.length) return '확정'
  if (후보들.length) return '확인 필요' // 규칙이 있는 업체도 현장명을 적어 보낼 때가 있다
  if (규칙) return '자동'
  return '미확인'
}

type 금액과상태 = { 공급가액: number; 상태: 계산서상태 }

export function 상태별합계(목록: 금액과상태[]): Record<계산서상태, { 건수: number; 금액: number }> {
  const 합 = Object.fromEntries(상태들.map((s) => [s, { 건수: 0, 금액: 0 }])) as Record<계산서상태, { 건수: number; 금액: number }>
  for (const r of 목록) {
    합[r.상태].건수 += 1
    합[r.상태].금액 += r.공급가액
  }
  return 합
}

/**
 * 갈 곳이 정해진 금액의 비율(%). 취소(음수) 계산서가 있어도 0~100 안에 들도록 크기로 잰다.
 * 내림이라 1원이라도 남으면 100%가 되지 않는다. 계산서가 없으면 null(0%와 다르다).
 */
export function 처리율(목록: 금액과상태[]): number | null {
  const 전체 = 목록.reduce((s, r) => s + Math.abs(r.공급가액), 0)
  if (!전체) return null
  const 끝남 = 목록.reduce((s, r) => s + (r.상태 === '확정' || r.상태 === '자동' ? Math.abs(r.공급가액) : 0), 0)
  return Math.floor((끝남 / 전체) * 1000) / 10
}
