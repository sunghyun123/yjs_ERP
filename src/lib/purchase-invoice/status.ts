// src/lib/purchase-invoice/status.ts
// 계산서 한 장의 상태와 상태별 합계. 저장하지 않고 볼 때마다 판정한다(규칙을 고치면 과거에도 바로 반영).
import type { 매입계산서Row, 매입계산서_배정Row, 매입거래처_규칙Row } from '@/types/database'
import { 계산서글, 공사색인만들기, 공사후보찾기, type 공사후보, type 후보공사 } from './suggest'

export const 상태들 = ['미확인', '확인 필요', '자동', '확정'] as const
export type 계산서상태 = (typeof 상태들)[number]

/** 위가 우선: 사람이 저장한 배정 → 공사 후보 → 거래처 규칙 → 단서 없음. */
export function 상태판정(배정들: 매입계산서_배정Row[], 후보들: 공사후보[], 규칙: 매입거래처_규칙Row | null): 계산서상태 {
  if (배정들.length) return '확정'
  if (후보들.length) return '확인 필요' // 규칙이 있는 업체도 현장명을 적어 보낼 때가 있다
  if (규칙) return '자동'
  return '미확인'
}

export type 판정된계산서 = 매입계산서Row & {
  상태: 계산서상태
  배정들: 매입계산서_배정Row[]
  규칙: 매입거래처_규칙Row | null
  후보들: 공사후보[]
}

/** 계산서마다 배정·규칙·공사 후보를 붙이고 상태를 정한다. 매입 계산서 화면과 이익 계산이 함께 쓴다. */
export function 계산서판정(
  계산서들: 매입계산서Row[], 배정들: 매입계산서_배정Row[], 규칙들: 매입거래처_규칙Row[], 공사들: 후보공사[],
): 판정된계산서[] {
  const 색인 = 공사색인만들기(공사들)
  const 배정맵 = new Map<number, 매입계산서_배정Row[]>()
  for (const b of 배정들) 배정맵.set(b.계산서_id, [...(배정맵.get(b.계산서_id) ?? []), b])
  const 규칙맵 = new Map(규칙들.map((k) => [k.공급자번호, k]))
  return 계산서들.map((r) => {
    const 내배정 = 배정맵.get(r.id) ?? []
    const 규칙 = (r.공급자번호 && 규칙맵.get(r.공급자번호)) || null
    const 후보들 = 공사후보찾기(계산서글(r.품목, r.비고), 색인)
    return { ...r, 배정들: 내배정, 규칙, 후보들, 상태: 상태판정(내배정, 후보들, 규칙) }
  })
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
