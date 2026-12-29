// src/lib/purchase-invoice/지정의심.ts
// 다른 공사에 잘못 지정한 것으로 의심되는 계산서를 찾는다. 알리기만 한다 — 저장을 막거나 투입 금액을 바꾸지 않는다.
//   A(큰공사): 공사에 지정한 계산서 합계 > 계약금액
//   B(이름없음): 500만원 이상인데 계산서 글이 그 공사를 가리키지 않음
// 배정에 메모를 적으면 '확인한 것'으로 보고 뺀다. 기준을 정한 이유는 docs/superpowers/specs/2026-12-29-project-profit-design.md 13장.
import { 계산서기준일 } from '@/app/(dashboard)/_lib/calc'
import type { 매입계산서_배정Row, 매입계산서Row } from '@/types/database'
import { 금액읽기, type 줄 } from './assignment'
import { 계산서글, 공사색인만들기, 공사후보찾기, type 후보공사 } from './suggest'

export const 큰계산서 = 5_000_000

export type 의심공사 = 후보공사 & { 수주금액_공급가: number | null; 준공액_공급가: number | null }
type 배정 = Pick<매입계산서_배정Row, 'id' | '분류' | '수주_id' | '금액' | '메모'>
export type 의심계산서 = Pick<매입계산서Row, 'id' | '작성일자' | '품목' | '비고'> & { 배정들: 배정[] }

export type 의심줄<C> = { 계산서: C; 배정id: number; 수주_id: number; 금액: number; 메모: string; 이름없음: boolean }
/** 계약금액이 null이면 비교하지 못한 공사다. 합계는 확인한 것까지 더한 값, 줄들은 아직 확인하지 않은 것만. */
export type 큰공사<C> = { 수주_id: number; 계약금액: number | null; 합계: number; 확인한금액: number; 줄들: 의심줄<C>[] }
export type 지정의심<C> = { 큰공사: 큰공사<C>[]; 이름없음: 의심줄<C>[]; 확인함: 의심줄<C>[]; 건수: number }

export type 의심기준 = { 계약금액: (수주_id: number) => number | null; 이름있음: (글: string, 수주_id: number) => boolean }

const 붙이기 = (글: string) => 글.normalize('NFKC').toLowerCase().replace(/\s/g, '')

/** 공사 목록이 바뀔 때만 다시 만든다(색인을 만드는 데 시간이 든다). */
export function 의심기준만들기(공사들: 의심공사[]): 의심기준 {
  const 색인 = 공사색인만들기(공사들)
  const 공사맵 = new Map(공사들.map((o, i) => [o.id, { ...o, 붙인이름: 붙이기(o.공사명), 항목: 색인.항목들[i] }]))
  return {
    계약금액: (id) => {
      const o = 공사맵.get(id)
      const 큰쪽 = Math.max(o?.수주금액_공급가 ?? 0, o?.준공액_공급가 ?? 0)
      return 큰쪽 > 0 ? 큰쪽 : null
    },
    이름있음: (글, id) => {
      const o = 공사맵.get(id)
      if (!o) return false
      if (o.붙인이름 && 붙이기(글).includes(o.붙인이름)) return true
      // 저장된 후보는 3개까지라 4번째 공사를 '없음'으로 잘못 본다. 이 공사만 남기되 흔한 낱말인지는 전체 공사로 센다.
      return 공사후보찾기(글, { ...색인, 항목들: [o.항목] }).length > 0
    },
  }
}

const 큰것부터 = (a: { 금액: number }, b: { 금액: number }) => Math.abs(b.금액) - Math.abs(a.금액)
const 더하기 = (줄들: { 금액: number }[]) => 줄들.reduce((s, z) => s + z.금액, 0)

export function 지정의심찾기<C extends 의심계산서>(계산서들: C[], 기준: 의심기준): 지정의심<C> {
  const 공사별 = new Map<number, 의심줄<C>[]>()
  for (const 계산서 of 계산서들) {
    if (계산서.작성일자 < 계산서기준일) continue
    for (const b of 계산서.배정들) {
      if (b.분류 !== '공사' || b.수주_id === null) continue
      const 이름없음 = Math.abs(b.금액) >= 큰계산서 && !기준.이름있음(계산서글(계산서.품목, 계산서.비고), b.수주_id)
      const 줄 = { 계산서, 배정id: b.id, 수주_id: b.수주_id, 금액: b.금액, 메모: b.메모.trim(), 이름없음 }
      공사별.set(b.수주_id, [...(공사별.get(b.수주_id) ?? []), 줄])
    }
  }

  const 결과: 지정의심<C> = { 큰공사: [], 이름없음: [], 확인함: [], 건수: 0 }
  for (const [수주_id, 줄들] of 공사별) {
    const 계약금액 = 기준.계약금액(수주_id)
    const 합계 = 더하기(줄들)
    const 남은줄 = 줄들.filter((z) => !z.메모)
    const 확인한줄 = 줄들.filter((z) => z.메모)
    const 넘음 = 계약금액 === null || 합계 > 계약금액
    // 합계도 함께 본다. 취소 계산서에만 메모를 적으면 남은 줄의 합이 실제보다 커진다.
    if (넘음 && 남은줄.length && (계약금액 === null || 더하기(남은줄) > 계약금액)) {
      결과.큰공사.push({ 수주_id, 계약금액, 합계, 확인한금액: 더하기(확인한줄), 줄들: 남은줄.sort(큰것부터) })
    } else {
      결과.이름없음.push(...남은줄.filter((z) => z.이름없음))
    }
    결과.확인함.push(...확인한줄.filter((z) => 넘음 || z.이름없음))
  }
  // 계약금액을 많이 넘은 공사부터, 비교하지 못한 공사는 맨 뒤
  const 비율 = (o: 큰공사<C>) => (o.계약금액 === null ? 0 : o.합계 / o.계약금액)
  결과.큰공사.sort((a, b) => 비율(b) - 비율(a))
  결과.이름없음.sort(큰것부터)
  결과.확인함.sort(큰것부터)
  결과.건수 = 결과.큰공사.length + 결과.이름없음.length
  return 결과
}

/** 올림이라 1원만 넘어도 100%로 보이지 않는다. */
export const 계약대비 = (합계: number, 계약금액: number) => Math.ceil((합계 * 100) / 계약금액)

export type 경고 = { 계약대비: number | null; 계약없음: boolean; 이름없음: boolean }

/** 지정 창에 적은 대로 저장했다고 치고 목록과 같은 함수로 본다. 열쇠는 줄의 키, 경고가 없는 줄은 들어 있지 않다. */
export function 지정창경고<C extends 의심계산서>(계산서: C, 줄들: 줄[], 계산서들: C[], 기준: 의심기준): Map<number, 경고> {
  const 배정들 = 줄들.flatMap((z): 배정[] => {
    const 금액 = 금액읽기(z.금액)
    return 금액 === null ? [] : [{ id: z.키, 분류: z.분류, 수주_id: z.수주_id, 금액, 메모: z.메모 }]
  })
  const 의심: 지정의심<의심계산서> = 지정의심찾기(계산서들.map((c): 의심계산서 => (c.id === 계산서.id ? { ...c, 배정들 } : c)), 기준)

  const 경고들 = new Map<number, 경고>()
  for (const o of 의심.큰공사) {
    for (const z of o.줄들) {
      if (z.계산서.id !== 계산서.id) continue
      경고들.set(z.배정id, { 계약대비: o.계약금액 === null ? null : 계약대비(o.합계, o.계약금액), 계약없음: o.계약금액 === null, 이름없음: z.이름없음 })
    }
  }
  for (const z of 의심.이름없음) if (z.계산서.id === 계산서.id) 경고들.set(z.배정id, { 계약대비: null, 계약없음: false, 이름없음: true })
  return 경고들
}
