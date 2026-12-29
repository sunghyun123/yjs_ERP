// src/lib/purchase-invoice/손입력공사.ts
// '계산서 없는 외주비' 목록. 고르기는 DB 함수(자재외주_집계)가 이미 했고, 여기서는 손 입력이 뽑힌 공사만 추린다.
import { 계산서기준일 } from '@/app/(dashboard)/_lib/calc'
import type { 자재외주행 } from '@/app/(dashboard)/_lib/투입모음'
import type { 매입계산서_배정Row, 매입계산서Row } from '@/types/database'

export type 손입력공사 = { 수주_id: number; 손입력: number; 계산서: number; 날짜들: string[] }

/** 모자란 금액이 큰 공사부터 */
export function 손입력공사들(
  자재외주행들: 자재외주행[],
  계산서들: Pick<매입계산서Row, 'id' | '작성일자'>[],
  배정들: Pick<매입계산서_배정Row, '계산서_id' | '수주_id' | '금액'>[],
): 손입력공사[] {
  const 공사들 = new Map<number, 손입력공사>()
  for (const r of 자재외주행들) {
    if (r.출처 !== '손입력') continue
    const o = 공사들.get(r.수주_id) ?? { 수주_id: r.수주_id, 손입력: 0, 계산서: 0, 날짜들: [] }
    o.손입력 += r.금액
    o.날짜들.push(r.날짜)
    공사들.set(r.수주_id, o)
  }
  const 작성일 = new Map(계산서들.map((c) => [c.id, c.작성일자]))
  for (const b of 배정들) {
    const o = b.수주_id === null ? undefined : 공사들.get(b.수주_id)
    if (o && (작성일.get(b.계산서_id) ?? '') >= 계산서기준일) o.계산서 += b.금액
  }
  return [...공사들.values()].sort((a, b) => (b.손입력 - b.계산서) - (a.손입력 - a.계산서) || a.수주_id - b.수주_id)
}
