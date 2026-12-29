/**
 * 투입 금액을 모으는 유일한 곳 (2026-12-29). 매출손익·엑셀·홈·공사이력카드·대시보드 API·MCP가 모두 이 함수를 거친다.
 *
 *   2025년까지: 투입 = calc합계(수량 × 단가 + 관리비 6% + 손으로 적은 외주·기타재료비)
 *   2026년부터: 투입 = calc합계(수량 × 단가 + 관리비 6%) + 자재·외주
 * 자재·외주는 DB 함수 자재외주_집계가 공사마다 '지정한 계산서'와 '손 입력' 중 큰 쪽을 골라 돌려준 값이다.
 * 설계: docs/superpowers/specs/2026-12-29-project-profit-design.md 0장
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, 공사단가Row } from '@/types/database'
import { 달상태판정, type 업로드기간 } from '@/lib/purchase-invoice/month-status'
import { calc합계, 계산서기준일, type 투입실적With상세 } from './calc'

export type 자재외주행 = { 수주_id: number; 날짜: string; 금액: number; 출처: '계산서' | '손입력' }
export type 자재외주 = { 행: 자재외주행[]; 업로드: 업로드기간[] }

/**
 * 기준일 이후 전체를 한 번에 읽는다. 실패하면 던진다 — 계산서를 뺀 투입을 정상처럼 보이면 이익이 커 보인다.
 */
export async function load자재외주(supabase: SupabaseClient<Database>): Promise<자재외주> {
  const { data, error } = await supabase.rpc('자재외주_집계', { p_기준일: 계산서기준일 })
  if (error) throw new Error(`자재·외주 금액 조회 실패: ${error.message}`)
  const 결과 = data as Partial<자재외주> | null
  if (!Array.isArray(결과?.행) || !Array.isArray(결과.업로드)) throw new Error('자재·외주 금액 조회 실패: 응답 모양이 다릅니다')
  return { 행: 결과.행, 업로드: 결과.업로드 }
}

export type 투입행 = { 수주_id: number; 날짜: string; 금액: number; 종류: '투입실적' | '자재외주' }

/** [from, to) 기간의 투입. 기간을 안 주면 받은 자료 전부. */
export function 투입모으기(
  { 투입실적, 단가목록, 자재외주 }: { 투입실적: 투입실적With상세[]; 단가목록: 공사단가Row[]; 자재외주: Pick<자재외주, '행'> },
  from = '', to = '9999-12-31',
): 투입행[] {
  return [
    ...투입실적.map((r): 투입행 => ({ 수주_id: r.수주_id, 날짜: r.투입일, 금액: calc합계(r, 단가목록), 종류: '투입실적' })),
    ...자재외주.행.map(({ 수주_id, 날짜, 금액 }): 투입행 => ({ 수주_id, 날짜, 금액, 종류: '자재외주' })),
  ].filter((r) => r.날짜 >= from && r.날짜 < to)
}

export type 계산서표시 = {
  /** 1월~12월. 이번 달까지의 달 중 계산서가 다 들어오지 않은 달만 true */
  잠정: boolean[]
  안내: string
}

/** 그 해 숫자에 붙일 안내. 기준일 전 해면 null(지금까지와 같은 계산이라 붙일 말이 없다). 이번달: 'YYYY-MM' */
export function 계산서표시만들기(year: number, 업로드: 업로드기간[], 이번달: string): 계산서표시 | null {
  if (`${year}-12-31` < 계산서기준일) return null
  const 상태들 = Array.from({ length: 12 }, (_, i) => {
    const 달 = `${year}-${String(i + 1).padStart(2, '0')}`
    return 달 > 이번달 ? null : 달상태판정(달, 업로드)
  })
  const 잠정 = 상태들.map((s) => s !== null && s !== '확정')
  const 끝 = 상태들.lastIndexOf('확정')
  // 앞쪽에 확정되지 않은 달이 끼어 있으면 'N월까지 확정'이 거짓말이 되므로 함께 적는다
  const 빈달 = 잠정.flatMap((b, i) => (b && i < 끝 ? [`${i + 1}월`] : []))
  const 확정글 = 끝 < 0 ? '계산서 확정된 달 없음' : `계산서 ${끝 + 1}월까지 확정${빈달.length ? `(${빈달.join('·')} 제외)` : ''}`
  return { 잠정, 안내: `2026년부터 자재·외주 계산서 포함 · ${확정글}` }
}
