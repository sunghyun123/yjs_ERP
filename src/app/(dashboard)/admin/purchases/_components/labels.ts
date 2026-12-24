import { 계산서글, type 공사후보 } from '@/lib/purchase-invoice/suggest'
import { 분류이름, 배분항목이름 } from '@/lib/purchase-invoice/assignment'
import type { 계산서상태 } from '@/lib/purchase-invoice/status'
import type { 매입거래처_규칙Row, 매입계산서_배정Row, 매입계산서Row } from '@/types/database'

export type 공사 = { id: number; 공사번호: string | null; 지중no: string; 공사명: string }
export type 판정된계산서 = 매입계산서Row & {
  상태: 계산서상태
  배정들: 매입계산서_배정Row[]
  규칙: 매입거래처_규칙Row | null
  후보들: 공사후보[]
}

export const 상태색: Record<계산서상태, string> = {
  미확인: 'bg-red-50 text-red-700',
  '확인 필요': 'bg-amber-50 text-amber-700',
  자동: 'bg-blue-50 text-blue-700',
  확정: 'bg-green-50 text-green-700',
}

/** 이름이 같은 공사가 있어 번호(지중no)를 앞에 붙인다. 공사번호는 검색에 걸리도록 뒤에 둔다. */
export const 공사표시 = (o: 공사 | undefined) => (o ? `[${o.지중no}] ${o.공사명}${o.공사번호 ? ` · ${o.공사번호}` : ''}` : '찾을 수 없는 공사')

export function 품목요약(품목: 매입계산서Row['품목']): string {
  const 목록 = Array.isArray(품목) ? 품목 : []
  const 첫째 = 계산서글(목록.slice(0, 1), '')
  return 목록.length > 1 ? `${첫째} 외 ${목록.length - 1}건` : 첫째
}

export const 갈곳 = (r: Pick<매입계산서_배정Row, '분류' | '배분항목'>) =>
  r.배분항목 ? `${배분항목이름[r.배분항목]} 수량대로` : 분류이름[r.분류]

/** 목록의 '공사' 칸. */
export function 지정요약(r: 판정된계산서, 공사맵: Map<number, 공사>): string {
  if (r.상태 === '확정') {
    const b = r.배정들[0]
    const 첫째 = b.수주_id !== null ? 공사표시(공사맵.get(b.수주_id)) : 갈곳(b)
    return r.배정들.length > 1 ? `${첫째} 외 ${r.배정들.length - 1}줄` : 첫째
  }
  if (r.상태 === '확인 필요') return `후보: ${공사표시(공사맵.get(r.후보들[0].수주_id))}${r.후보들.length > 1 ? ` 외 ${r.후보들.length - 1}` : ''}`
  if (r.상태 === '자동' && r.규칙) return 갈곳(r.규칙)
  return ''
}
