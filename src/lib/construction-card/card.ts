// src/lib/construction-card/card.ts
/**
 * 공사이력카드 읽기·쓰기의 단일 통로 (2026-12-21, 씽크와이즈 카드 → ERP 이관)
 *
 * 카드에 저장하는 것은 ERP 어디에도 없는 글 5칸뿐이다. 나머지는 원래 자리에서 읽고, 원래 자리에 쓴다.
 *   - 공급가액·영전사 금액 → 수주 (읽기만)
 *   - 공사시행 → 공사이력.작업일자·작업내용 (작업내용만 카드에서 고친다)
 *   - 감독자·수용가·수용가_연락처 → 수주 칸 (카드에서 고친다, 결정 1)
 *     (2026-12-23: 관리자 → 수용가. 수주.관리자 칸은 DB에 남지만 카드 저장 대상에서 빠져 카드가 그 값을 건드리지 않는다)
 *
 * ⚠️ 동시 수정: 두 사람이 같은 카드를 열고 저장하면 나중 저장이 앞 저장을 말없이 덮는다.
 *    그래서 카드 수정은 "연 시점의 수정일과 지금 수정일이 같을 때만" 반영한다(.eq('수정일', …)).
 *    0행이면 RLS·삭제·남이 먼저 고침 중 하나 → conflict로 알리고 다시 열게 한다.
 * ⚠️ RLS에 막힌 쓰기는 에러가 아니라 0행 성공으로 온다 — 실제로 바뀐 행 수로 판정한다(update-공사이력.ts와 같은 규칙).
 * 클라이언트는 호출부가 넘긴다 — 테스트에서 가짜를 꽂으려는 것.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, 공사이력카드Row } from '@/types/database'

import { 카드글칸, 정리, type 카드글 } from './text'

export { 카드글칸, 정리, type 카드글 }

export const 수주담당칸 = ['감독자', '수용가', '수용가_연락처'] as const
export type 수주담당 = Record<(typeof 수주담당칸)[number], string | null>

export type 시공행 = { id: number; 작업일자: string; 성과금액: number | null; 작업내용: string | null }

export type 카드저장입력 = {
  수주_id: number
  /** 열 때 읽은 카드. 없으면(첫 작성) null */
  원본카드: Pick<공사이력카드Row, '수정일'> | null
  원본글: 카드글
  새글: 카드글
  원본담당: 수주담당
  새담당: 수주담당
  원본시공: 시공행[]
  새시공: Pick<시공행, 'id' | '작업내용'>[]
}

export type 카드저장결과 =
  | { ok: true; 수정일: string | null; 수정자: string | null }
  | { ok: false; reason: 'conflict' | 'not-updated' | 'error'; 단계: '카드' | '수주' | '공사이력' }

/** 바뀐 칸만 고른다(부분 업데이트). 비교는 정리한 값끼리. */
export function 바뀐칸<K extends string>(원본: Record<K, string | null>, 새: Record<K, string | null>, 칸: readonly K[]) {
  const out: Partial<Record<K, string | null>> = {}
  for (const k of 칸) {
    const a = 정리(원본[k])
    const b = 정리(새[k])
    if (a !== b) out[k] = b
  }
  return out
}

export function 바뀐시공(원본: 시공행[], 새: Pick<시공행, 'id' | '작업내용'>[]) {
  const 원본맵 = new Map(원본.map((r) => [r.id, 정리(r.작업내용)]))
  return 새
    .filter((r) => 원본맵.has(r.id) && 원본맵.get(r.id) !== 정리(r.작업내용))
    .map((r) => ({ id: r.id, 작업내용: 정리(r.작업내용) }))
}

type 행결과 = { data: unknown[] | null; error: { code?: string } | null }

function 로그(단계: string, 수주_id: number, error: unknown) {
  // 사용자에겐 "실패"만 보이므로 원인은 콘솔에 남긴다. 글 내용은 찍지 않는다.
  console.error(`[공사이력카드 ${단계} 실패]`, { 수주_id, error })
}

/**
 * 저장 순서: 카드 → 수주 → 공사이력. 카드가 충돌하면 아무것도 쓰지 않는다(가장 흔한 실패를 먼저 거른다).
 * 한 트랜잭션이 아니므로 카드 저장 뒤 수주 저장이 실패할 수 있다 → 단계를 돌려줘 화면이 무엇이 안 됐는지 말하게 한다.
 */
export async function save카드(supabase: SupabaseClient<Database>, 입력: 카드저장입력): Promise<카드저장결과> {
  const { 수주_id } = 입력
  const 글패치 = 바뀐칸(입력.원본글, 입력.새글, 카드글칸)
  const 담당패치 = 바뀐칸(입력.원본담당, 입력.새담당, 수주담당칸)
  const 시공패치 = 바뀐시공(입력.원본시공, 입력.새시공)

  let 수정일: string | null = null
  let 수정자: string | null = null

  // ① 카드
  if (Object.keys(글패치).length > 0) {
    let res: 행결과
    if (입력.원본카드 == null) {
      res = (await supabase
        .from('공사이력카드')
        .insert({ 수주_id, ...글패치 })
        .select('수정일, 수정자')) as unknown as 행결과
      // 그 사이 남이 먼저 만들었다(unique 수주_id) → 덮지 않고 충돌로 알린다
      if (res.error?.code === '23505') return { ok: false, reason: 'conflict', 단계: '카드' }
    } else {
      res = (await supabase
        .from('공사이력카드')
        .update(글패치)
        .eq('수주_id', 수주_id)
        .eq('수정일', 입력.원본카드.수정일)
        .select('수정일, 수정자')) as unknown as 행결과
      if (!res.error && (!res.data || res.data.length === 0)) return { ok: false, reason: 'conflict', 단계: '카드' }
    }
    if (res.error) { 로그('카드', 수주_id, res.error); return { ok: false, reason: 'error', 단계: '카드' } }
    if (!res.data || res.data.length !== 1) return { ok: false, reason: 'not-updated', 단계: '카드' }
    const row = res.data[0] as { 수정일: string; 수정자: string | null }
    수정일 = row.수정일
    수정자 = row.수정자
  }

  // ② 수주 담당 칸
  if (Object.keys(담당패치).length > 0) {
    const res = (await supabase.from('수주').update(담당패치).eq('id', 수주_id).select('id')) as unknown as 행결과
    if (res.error) { 로그('수주', 수주_id, res.error); return { ok: false, reason: 'error', 단계: '수주' } }
    if (!res.data || res.data.length !== 1) return { ok: false, reason: 'not-updated', 단계: '수주' }
  }

  // ③ 공사이력 작업내용 (같은 수주의 행만 — 다른 공사 행을 잘못 고치지 않게 수주_id도 건다)
  for (const r of 시공패치) {
    const res = (await supabase
      .from('공사이력')
      .update({ 작업내용: r.작업내용 })
      .eq('id', r.id)
      .eq('수주_id', 수주_id)
      .select('id')) as unknown as 행결과
    if (res.error) { 로그('공사이력', 수주_id, res.error); return { ok: false, reason: 'error', 단계: '공사이력' } }
    if (!res.data || res.data.length !== 1) return { ok: false, reason: 'not-updated', 단계: '공사이력' }
  }

  return { ok: true, 수정일, 수정자 }
}

export function 저장실패메시지(r: Extract<카드저장결과, { ok: false }>): string {
  if (r.reason === 'conflict') return '그 사이 다른 사람이 이 카드를 고쳤습니다. 카드를 다시 열어 확인한 뒤 저장해 주세요.'
  const 대상 = r.단계 === '카드' ? '카드' : r.단계 === '수주' ? '감독자·수용가' : '공사시행 작업내용'
  return r.reason === 'not-updated'
    ? `${대상}이(가) 저장되지 않았습니다 (권한이 없거나 이미 삭제됨).`
    : `${대상} 저장에 실패했습니다.`
}

/** 카드 금액 표기: 천원 버림(옛 씽크와이즈 카드와 같은 규칙). 원 단위로 먼저 반올림해 부동소수 오차가 1천원을 깎지 않게 한다. */
export function 천원(원: number | null): string {
  if (원 == null) return '—'
  return `${new Intl.NumberFormat('ko-KR').format(Math.floor(Math.round(원) / 1000))}천원`
}

/** 시공통보서 추출 결과 → 카드 칸 초안. 공사시행 초안(작업 목록)이 있으면 그걸, 없으면 공사개요 원문을 쓴다. */
export function 통보서초안(추출: { 시공통보일자: string | null; 공사개요: string | null; 공사시행초안: string[] }) {
  const 날짜 = 추출.시공통보일자 && /^\d{4}-\d{2}-\d{2}$/.test(추출.시공통보일자) ? 추출.시공통보일자 : null
  const 줄 = 추출.공사시행초안.map((s) => s.replace(/[\t\r\n]+/g, ' ').trim()).filter(Boolean)
  return {
    시공통보_접수일: 날짜,
    공사개요: 줄.length > 0 ? 줄.join('\n') : 정리(추출.공사개요),
  }
}
