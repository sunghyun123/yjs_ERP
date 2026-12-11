/**
 * 투입일 목록 — 대시보드 월간 계획표의 '나간 일정' 판정 재료 (2026-12-11 기획 §3 PR-1).
 *
 * 대시보드는 (날짜, work_code) 공사 일정과 여기서 주는 (날짜, 지중no)를 같은 날로 맞춘다.
 * 열쇠는 공사번호가 아니라 지중no다(공사번호로 맞추면 0건 — 기획서 §1 실측).
 *
 * DB를 모르는 순수 함수만 둔다. 읽기·인증은 api/kpi/input-days/route.ts.
 */

export type 해석<T> = { ok: true; value: T } | { ok: false; error: string }

/** 달력 한 달(최대 31일) + 여유. 1000행 절단을 막는 1차 방어 — 2차는 라우트의 1000행 가드 */
export const 최대일수 = 62

const 날짜형식 = /^\d{4}-\d{2}-\d{2}$/

/** 'YYYY-MM-DD'의 일련번호(1970-01-01부터 며칠째). 달력에 없는 날짜(2026-02-30)는 null */
function 일련번호(s: string): number | null {
  if (!날짜형식.test(s)) return null
  const [y, m, d] = s.split('-').map(Number)
  // 시각이 없는 순수 달력 계산이라 UTC로 해도 시간대가 끼지 않는다
  const t = Date.UTC(y, m - 1, d)
  const back = new Date(t)
  // Date.UTC 는 2/30 을 3/2 로 넘겨 버린다 — 되돌려 읽어 같은지로 '달력에 있는 날짜'를 판정
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) return null
  return t / 86_400_000
}

/**
 * ?from&to 해석. 실패는 400 사유 문자열.
 * 파라미터가 없거나 빈 문자열이면 거절한다 — 기본값(이번 달 등)으로 바꾸면
 * 소비자가 보낸 기간과 다른 기간의 목록이 에러 없이 돌아간다.
 */
export function parse기간(
  from: string | null,
  to: string | null,
): 해석<{ from: string; to: string }> {
  if (from === null || to === null) {
    return { ok: false, error: 'from과 to는 필수입니다 (YYYY-MM-DD)' }
  }
  const a = 일련번호(from)
  if (a === null) return { ok: false, error: `from은 YYYY-MM-DD 형식의 실제 날짜여야 합니다: '${from}'` }
  const b = 일련번호(to)
  if (b === null) return { ok: false, error: `to는 YYYY-MM-DD 형식의 실제 날짜여야 합니다: '${to}'` }
  if (a > b) return { ok: false, error: `from이 to보다 늦습니다: ${from} > ${to}` }
  // 양 끝 포함 일수
  if (b - a + 1 > 최대일수) {
    return { ok: false, error: `기간은 최대 ${최대일수}일입니다: ${from}~${to} (${b - a + 1}일)` }
  }
  return { ok: true, value: { from, to } }
}

/** 이 칸들은 숫자지만 실적이 아니다(열쇠) */
const 실적아닌숫자칸 = new Set(['id', '수주_id'])

/**
 * 행의 실적 숫자 합. `select('*')`로 받은 행을 그대로 훑으므로 투입실적에 새 숫자 칸이
 * 추가돼도 여기를 고치지 않고 자동으로 포함된다(칸 목록을 손으로 적으면 새 칸이 조용히 빠진다).
 * 문자열(투입일·생성일·생성자)과 객체(수주 조인)는 숫자가 아니라 건너뛴다.
 */
function 실적합(row: Record<string, unknown>): number {
  let sum = 0
  let 숫자칸수 = 0
  for (const [k, v] of Object.entries(row)) {
    if (실적아닌숫자칸.has(k)) continue
    if (typeof v === 'number' && Number.isFinite(v)) {
      숫자칸수 += 1
      // 절댓값 — +3 과 −3 이 있는 정정 행이 합 0 으로 '실적 없음'이 되지 않게
      sum += Math.abs(v)
    }
  }
  // 실적 칸이 하나도 숫자로 안 왔다 = 응답 모양이 바뀌었다(예: numeric 이 문자열 "1.5"로 옴).
  // 그대로 두면 모든 행이 '전부 0'으로 빠져 200 + 빈 목록이 되고, 대시보드는 '아무도 안 나갔다'로 그린다
  if (숫자칸수 === 0) {
    throw new Error(`투입실적 id=${String(row.id)}에 숫자 실적 칸이 없음 — 응답 모양이 바뀌었을 수 있어 중단`)
  }
  return sum
}

export type 투입실적행 = Record<string, unknown> & {
  투입일: string
  수주: { 지중no: string | null; 공사명: string | null } | null
}

export type 투입일 = { 지중no: string; 공사명: string; 날짜: string }

/**
 * 투입실적 행 → (지중no, 날짜) 목록.
 *  - 숫자 칸이 전부 0인 행은 버린다 — 빈 행을 '나감'으로 칠하면 틀린 초록불이 된다(실측 8행)
 *  - 지중no가 비면 버린다 — 대시보드 일정과 맞출 열쇠가 없다
 *  - (지중no.trim(), 날짜)로 한 번만 — 같은 날 같은 공사 2행이어도 '그날 나갔다'는 하나
 *  - 날짜 → 지중no 순 정렬(응답이 실행마다 같은 순서가 되게)
 */
export function build투입일목록(rows: 투입실적행[]): 투입일[] {
  const seen = new Map<string, 투입일>()
  for (const row of rows) {
    const 지중no = (row.수주?.지중no ?? '').trim()
    if (지중no === '') continue
    if (실적합(row) === 0) continue
    const key = `${지중no}|${row.투입일}`
    if (seen.has(key)) continue
    seen.set(key, { 지중no, 공사명: (row.수주?.공사명 ?? '').trim(), 날짜: row.투입일 })
  }
  return [...seen.values()].sort((a, b) =>
    a.날짜 !== b.날짜 ? (a.날짜 < b.날짜 ? -1 : 1) : a.지중no < b.지중no ? -1 : a.지중no > b.지중no ? 1 : 0,
  )
}
