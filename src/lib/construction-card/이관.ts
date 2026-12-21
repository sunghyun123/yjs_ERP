// src/lib/construction-card/이관.ts
/**
 * 씽크와이즈 공사이력카드 → ERP 공사이력카드 이관 규칙 (일회성, 2026-12-21)
 * 읽기·쓰기는 scripts/import-공사이력카드.ts가 한다. 이 파일은 트리를 칸으로 나누는 판정만 하고 vitest로 못 박는다.
 *
 * 카드 뼈대(공사이력카드_작성지침.md): 제목 `JY26-015. 공사명_3862` / 접수 / 진행사항 / 공사시행 / 향후계획
 * 칸 나누기:
 *   접수 → 시공통보 접수일(`26.01.08 시공통보서 접수`), 공사내용/개략 하위 트리 → 공사개요
 *          금액 가지(공급가액·보험료·영전사)는 옮기지 않는다 — ERP가 수주에서 계산한다. 공급가액만 대조해 다르면 경고.
 *   진행사항·향후계획 → 하위 트리를 들여쓴 글로
 *   담당·연락 → 추가연락처
 *   공사시행 → 같은 날짜의 공사이력 행 작업내용(비어 있을 때만). 날짜가 없거나 그날 이력이 없으면
 *              새 이력을 만들지 않는다(성과금액·KPI에 섞이므로) → 진행사항 끝에 '[공사시행 기록]'으로 붙인다.
 *   그 밖의 가지 → 진행사항 끝에 '[기타]'로 붙이고 경고
 * 견본 문구('(내용 입력)', '(입력)', `26.MM.DD`)는 버린다.
 */
import { 정리, type 카드글 } from './text'

export type 트리 = { t: string; c: 트리[] }
export type 내보낸카드 = { fno: number; map: string; guid: string; title: string; tree: 트리 }

export type 이관수주 = { id: number; 지중no: string; 수주금액_공급가: number | null }
export type 이관이력 = { id: number; 수주_id: number; 작업일자: string; 작업내용: string | null }

export type 이관계획 = {
  지중no: string | null
  출처: string // `맵이름 · 카드 제목`
  상태: '새카드' | 'ERP에_이미있음' | '수주없음' | '번호없음' | '중복_건너뜀'
  수주_id: number | null
  카드: 카드글
  작업내용: { id: number; 작업일자: string; 작업내용: string }[]
  경고: string[]
}

const 지중no꼴 = /[A-Z]{2}\d{2}-\d{3}/
// 실제 카드의 날짜 표기(2026-12-21 내보낸 1,693장 실측): 26.01.08 / 26/01/08 / 2025-12-06 / 12.10 / 08/01일 / 12.01(화) / 9/15
const 날짜토큰 = String.raw`(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{2})[./](\d{1,2})[./](\d{1,2})|(\d{1,2})[./](\d{1,2}))\s*일?\s*(?:\(([월화수목금토일])\))?`
const 앞날짜 = new RegExp(`^\\s*${날짜토큰}\\s*(.*)$`)
const 어디든날짜 = new RegExp(날짜토큰)
const 요일 = '일월화수목금토'
const 연락처꼴 = /감독|소장|010-?\d|02-\d|031-?\d/

export function 견본인가(t: string): boolean {
  const s = t.trim()
  return s === '' || /^\((내용\s*)?입력\)$/.test(s) || /\d{2}\.MM\.DD/i.test(s) || /^YY\.MM\.DD/i.test(s)
}

function 날짜만들기(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCMonth() !== mo - 1) return null // 2월 30일 같은 날
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function 해석(m: RegExpExecArray, 기준연도: number, 하한: string | null): string | null {
  const 요일글 = m[9]
  if (m[1]) return 날짜만들기(+m[1], +m[2], +m[3])
  if (m[4]) return 날짜만들기(2000 + +m[4], +m[5], +m[6])
  // 연도 없는 날짜: 요일이 있으면 그 요일이 맞는 해(기준·다음·전년 순), 없으면 기준연도 — 단 접수일보다 30일 넘게 앞서면 다음 해
  const mo = +m[7], d = +m[8]
  if (요일글) {
    for (const y of [기준연도, 기준연도 + 1, 기준연도 - 1]) {
      const s = 날짜만들기(y, mo, d)
      if (s && 요일[new Date(s + 'T00:00:00Z').getUTCDay()] === 요일글) return s
    }
  }
  const s = 날짜만들기(기준연도, mo, d)
  if (s && 하한) {
    const 차 = (Date.parse(하한) - Date.parse(s)) / 86_400_000
    if (차 > 30) return 날짜만들기(기준연도 + 1, mo, d)
  }
  return s
}

/** 글 맨 앞의 날짜 → { 날짜: 'YYYY-MM-DD', 나머지 }. 기준연도는 지중no의 해(JY26 → 2026). */
export function 날짜읽기(t: string, 기준연도 = 2026, 하한: string | null = null): { 날짜: string; 나머지: string } | null {
  const m = 앞날짜.exec(t)
  if (!m) return null
  const 날짜 = 해석(m, 기준연도, 하한)
  return 날짜 ? { 날짜, 나머지: m[10].trim() } : null
}

/** 글 어디에 있든 첫 날짜 (`시공통보서 접수 : 2025-12-06`, `시공통보서 접수 : 7.29`) */
export function 날짜찾기(t: string, 기준연도 = 2026): string | null {
  const m = 어디든날짜.exec(t)
  return m ? 해석(m, 기준연도, null) : null
}

/** 하위 트리 → 들여쓴 글(단계마다 공백 2칸). 견본 가지는 하위까지 버린다. */
export function 글로(nodes: 트리[], depth = 0): string[] {
  const out: string[] = []
  for (const n of nodes) {
    if (견본인가(n.t)) continue
    out.push(`${'  '.repeat(depth)}${n.t.trim()}`)
    out.push(...글로(n.c, depth + 1))
  }
  return out
}

function 가지수(n: 트리): number {
  return 1 + n.c.reduce((s, k) => s + 가지수(k), 0)
}

/** `49,303천원` → 49303, `511,135원` → 511(천원 버림). 못 읽으면 null */
export function 천원읽기(t: string): number | null {
  const 천 = /([\d,]+)\s*천\s*원/.exec(t)
  if (천) return Number(천[1].replace(/,/g, ''))
  const 원 = /([\d,]{4,})\s*원/.exec(t)
  return 원 ? Math.floor(Number(원[1].replace(/,/g, '')) / 1000) : null
}

function 공급가찾기(n: 트리): number | null {
  if (n.t.replace(/\s+/g, '').includes('공급가액')) {
    const v = 천원읽기(n.t) ?? 천원읽기(n.c.map((x) => x.t).join(' '))
    if (v != null) return v
  }
  for (const k of n.c) {
    const v = 공급가찾기(k)
    if (v != null) return v
  }
  return null
}

/** `공사내용 : 동관단자 접속` → ['동관단자 접속', …하위] */
function 공사내용글(n: 트리): string[] {
  const 나머지 = n.t.replace(/^\s*공사\s*내용\s*(\/\s*개략)?\s*[:：-]?\s*/, '').trim()
  return [...(나머지 ? [나머지] : []), ...글로(n.c)]
}

type 칸나눔 = {
  접수일: string | null
  공사개요: string[]
  진행사항: string[]
  향후계획: string[]
  추가연락처: string[]
  시공: { 날짜: string | null; 내용: string }[]
  기타: string[]
  카드공급가천원: number | null
  경고: string[]
}

export function 칸나누기(tree: 트리): 칸나눔 {
  const r: 칸나눔 = { 접수일: null, 공사개요: [], 진행사항: [], 향후계획: [], 추가연락처: [], 시공: [], 기타: [], 카드공급가천원: null, 경고: [] }
  const yy = /[A-Z]{2}(\d{2})-\d{3}/.exec(tree.t)?.[1]
  const 기준연도 = yy ? 2000 + Number(yy) : 2026
  let 안쪽카드 = 0

  const 접수자식 = (k: 트리) => {
    const kt = k.t.replace(/\s+/g, '')
    if (kt.includes('시공통보') || /^접수/.test(kt)) {
      r.접수일 ??= 날짜찾기(k.t, 기준연도)
      for (const g of k.c) 접수자식(g) // `12.10 시공통보서 접수` 아래에 금액·공사내용이 달린 카드가 있다
      return
    }
    if (kt.startsWith('공사내용') || kt.includes('개략')) { r.공사개요.push(...공사내용글(k)); return }
    if (kt.includes('금액') || kt.includes('공급가액')) { r.카드공급가천원 ??= 공급가찾기(k); return }
    if (견본인가(k.t)) return
    if (연락처꼴.test(k.t)) { r.추가연락처.push(...글로([k])); return }
    r.기타.push(`[접수] ${k.t.trim()}`, ...글로(k.c, 1))
  }

  for (const top of tree.c) {
    const t = top.t.replace(/\s+/g, '')
    if (지중no꼴.test(top.t)) { 안쪽카드++; continue } // 카드 안에 다른 카드가 통째로 들어간 경우 — 그 카드는 따로 내보내진다
    if (t.includes('시공통보') || /^접수/.test(t)) {
      접수자식(top)
    } else if (t.startsWith('공사내용')) {
      r.공사개요.push(...공사내용글(top))
    } else if (t.includes('금액') || t.includes('공급가액')) {
      r.카드공급가천원 ??= 공급가찾기(top)
    } else if (t.includes('진행')) {
      r.진행사항.push(...글로(top.c))
    } else if (t.includes('시행')) {
      for (const k of top.c) {
        if (견본인가(k.t)) continue
        const d = 날짜읽기(k.t, 기준연도, r.접수일)
        const 하위 = 글로(k.c).map((s) => s.trim())
        const 본문 = [d ? d.나머지 : k.t.trim(), ...하위].filter(Boolean).join(' · ')
        r.시공.push({ 날짜: d?.날짜 ?? null, 내용: 본문 })
      }
    } else if (t.includes('향후') || t.includes('계획') || t.includes('대책')) {
      r.향후계획.push(...글로(top.c))
    } else if (t.includes('담당') || t.includes('연락')) {
      r.추가연락처.push(...글로(top.c))
    } else if (t.includes('이월')) {
      r.진행사항.push(`[${top.t.trim()}]`, ...글로(top.c, 1))
    } else if (견본인가(top.t)) {
      continue
    } else if (날짜읽기(top.t, 기준연도)) {
      // 뼈대 가지 없이 날짜 가지가 바로 달린 카드 — 시공완료는 공사시행, 나머지는 진행사항
      if (t.includes('시공완료')) {
        const d = 날짜읽기(top.t, 기준연도, r.접수일)!
        r.시공.push({ 날짜: d.날짜, 내용: [d.나머지, ...글로(top.c).map((s) => s.trim())].filter(Boolean).join(' · ') })
      } else {
        r.진행사항.push(...글로([top]))
      }
    } else if (연락처꼴.test(top.t)) {
      r.추가연락처.push(...글로([top]))
    } else if (top.c.length === 0 && r.진행사항.length === 0 && r.시공.length === 0) {
      // 접수 바로 뒤의 날짜 없는 한 줄(예: '저압접속함 인입선 접속')은 공사내용이다(실측 30여 장)
      r.공사개요.push(top.t.trim())
    } else {
      r.기타.push(`[기타] ${top.t.trim()}`, ...글로(top.c, 1))
    }
  }
  if (r.기타.length > 0) r.경고.push('뼈대 밖 가지가 있어 진행사항 끝에 [기타]로 붙였습니다')
  if (안쪽카드 > 0) r.경고.push(`카드 안에 다른 공사 카드 ${안쪽카드}개가 들어 있어 빼고 옮겼습니다`)
  return r
}

const 줄 = (xs: string[]) => 정리(xs.join('\n'))

/**
 * 카드 전체 → 이관 계획.
 * 같은 지중no 카드가 여러 맵에 있으면(복사본) 가지가 가장 많은 것 하나만 옮기고 나머지는 '중복_건너뜀'으로 남긴다.
 */
export function build이관계획(
  카드들: 내보낸카드[],
  수주목록: 이관수주[],
  이력목록: 이관이력[],
  이미있는카드수주Id: Set<number>,
): 이관계획[] {
  const 수주by번호 = new Map(수주목록.map((s) => [s.지중no, s]))
  const 이력by수주 = new Map<number, 이관이력[]>()
  for (const h of 이력목록) {
    const xs = 이력by수주.get(h.수주_id) ?? []
    xs.push(h)
    이력by수주.set(h.수주_id, xs)
  }

  // 지중no별로 가장 큰 카드를 고른다
  const 대표 = new Map<string, 내보낸카드>()
  for (const c of 카드들) {
    const no = 지중no꼴.exec(c.title)?.[0]
    if (!no) continue
    const 기존 = 대표.get(no)
    if (!기존 || 가지수(c.tree) > 가지수(기존.tree)) 대표.set(no, c)
  }

  return 카드들.map((c): 이관계획 => {
    const no = 지중no꼴.exec(c.title)?.[0] ?? null
    const 출처 = `${c.map} · ${c.title}`
    const 빈 = { 시공통보_접수일: null, 공사개요: null, 추가연락처: null, 진행사항: null, 향후계획: null }
    if (!no) return { 지중no: null, 출처, 상태: '번호없음', 수주_id: null, 카드: 빈, 작업내용: [], 경고: [] }
    if (대표.get(no) !== c) {
      return { 지중no: no, 출처, 상태: '중복_건너뜀', 수주_id: null, 카드: 빈, 작업내용: [], 경고: [`같은 번호의 더 큰 카드(${대표.get(no)!.map})를 옮깁니다`] }
    }
    const 수주 = 수주by번호.get(no)
    if (!수주) return { 지중no: no, 출처, 상태: '수주없음', 수주_id: null, 카드: 빈, 작업내용: [], 경고: ['ERP에 이 지중no 수주가 없습니다'] }

    const r = 칸나누기(c.tree)
    const 경고 = [...r.경고]
    if (r.카드공급가천원 != null && 수주.수주금액_공급가 != null) {
      const erp천원 = Math.floor(Math.round(수주.수주금액_공급가) / 1000)
      if (Math.abs(erp천원 - r.카드공급가천원) > 1) 경고.push(`공급가액이 다릅니다 (카드 ${r.카드공급가천원.toLocaleString('ko-KR')}천원 / ERP ${erp천원.toLocaleString('ko-KR')}천원) — ERP 값을 씁니다`)
    }

    // 공사시행 → 같은 날짜 이력 행
    const 이력 = 이력by수주.get(수주.id) ?? []
    const 날짜별 = new Map<string, string[]>()
    const 못붙인: string[] = []
    for (const s of r.시공) {
      if (s.날짜 && 이력.some((h) => h.작업일자 === s.날짜)) {
        날짜별.set(s.날짜, [...(날짜별.get(s.날짜) ?? []), s.내용])
      } else {
        못붙인.push(s.날짜 ? `${s.날짜.slice(2).replace(/-/g, '.')} ${s.내용}` : s.내용)
      }
    }
    const 작업내용: 이관계획['작업내용'] = []
    let 유지 = 0
    for (const [날짜, 내용들] of 날짜별) {
      const h = 이력.find((x) => x.작업일자 === 날짜)!
      const 새 = 내용들.join(' / ')
      if (!정리(h.작업내용)) 작업내용.push({ id: h.id, 작업일자: 날짜, 작업내용: 새 })
      else if (정리(h.작업내용) !== 정리(새)) 유지++
    }
    if (유지 > 0) 경고.push(`공사시행 ${유지}건은 ERP에 작업내용이 이미 있어 ERP 값을 유지합니다`)
    if (못붙인.length > 0) 경고.push(`공사시행 ${못붙인.length}건은 그날 공사이력이 없어 진행사항 끝에 붙였습니다`)

    const 진행 = [...r.진행사항]
    if (못붙인.length > 0) 진행.push('[공사시행 기록 — 그날 공사이력 없음]', ...못붙인.map((x) => `  ${x}`))
    if (r.기타.length > 0) 진행.push(...r.기타)

    const 카드: 카드글 = {
      시공통보_접수일: r.접수일,
      공사개요: 줄(r.공사개요),
      추가연락처: 줄(r.추가연락처),
      진행사항: 줄(진행),
      향후계획: 줄(r.향후계획),
    }
    return {
      지중no: no, 출처, 상태: 이미있는카드수주Id.has(수주.id) ? 'ERP에_이미있음' : '새카드',
      수주_id: 수주.id, 카드, 작업내용, 경고,
    }
  })
}
