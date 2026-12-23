// 카드 보기 화면의 줄 표시 판정 (진행사항·향후계획·공사개요 공용).
// 저장된 글은 그대로 두고, 그릴 때만 줄마다 종류·깊이·날짜를 붙인다 — 데이터 변경 없이 되돌릴 수 있게.
// 규칙의 근거(운영 카드 426장 실측)는 docs/superpowers/specs/2026-12-23-construction-card-feedback-roadmap.md 'PR-3 계획'.

export type 표시줄 =
  | { 종류: '소제목'; 글: string }
  | { 종류: '항목' | '하위'; 깊이: number; 날짜: string | null; 글: string }

const 월일맞음 = (월: string, 일: string) => {
  const m = Number(월)
  const d = Number(일)
  return m >= 1 && m <= 12 && d >= 1 && d <= 31
}

// 날짜 꼴 하나. 연도형을 먼저 본다(`26.09.16`이 `26.09`로 잘리지 않게).
// 월·일 범위를 못 맞추면 그 꼴은 버리고 다음 꼴을 본다 — `26.06월중`·`25.8kV`·`26/08/25`가 여기서 걸러진다.
const 날짜꼴들: { 식: RegExp; 월: number; 일: number }[] = [
  { 식: /^'?\d{2}\.\.?(\d{1,2})\.(\d{1,2})\.?/, 월: 1, 일: 2 }, // 26.09.16 · 26..08.28 · 26.05.26. · '26.08.10
  { 식: /^'?(\d{1,2})\.(\d{1,2})/, 월: 1, 일: 2 }, // 10.07 · 6.11
  { 식: /^'?(\d{1,2})\/(\d{1,2})/, 월: 1, 일: 2 }, // 10/16 · 7/7
]

// 날짜 한 덩어리(+선택 '일' +선택 '(요일)')의 길이. 못 맞추면 0.
function 날짜하나(글: string): number {
  for (const { 식, 월, 일 } of 날짜꼴들) {
    const m = 식.exec(글)
    if (!m || !월일맞음(m[월], m[일])) continue
    let 길이 = m[0].length
    const 꼬리 = /^일?(\([월화수목금토일]\))?/.exec(글.slice(길이))
    길이 += 꼬리 ? 꼬리[0].length : 0
    return 길이
  }
  return 0
}

// 줄 맨 앞의 날짜(범위 `A ~ B` 포함) 글자. 바로 뒤가 공백·줄 끝이 아니면 날짜로 보지 않는다(`7/22일가지`).
function 맨앞날짜(글: string): string | null {
  let 길이 = 날짜하나(글)
  if (길이 === 0) return null
  const 범위 = /^\s*~\s*/.exec(글.slice(길이))
  if (범위) {
    const 뒤 = 날짜하나(글.slice(길이 + 범위[0].length))
    if (뒤 > 0) 길이 += 범위[0].length + 뒤
  }
  const 다음 = 글.charAt(길이)
  if (다음 !== '' && !/\s/.test(다음)) return null
  return 글.slice(0, 길이)
}

export function 줄나누기(원문: string | null): 표시줄[] {
  if (!원문) return []
  const 결과: 표시줄[] = []
  for (const 날줄 of 원문.replace(/\r\n?/g, '\n').split('\n')) {
    const 줄 = 날줄.replace(/\s+$/, '')
    if (줄 === '') continue // 빈 줄은 버린다(운영 0건, 간격은 CSS가 만든다)

    // 들여쓰기: 이관.ts가 공백 2칸 = 1단계로 썼다. 탭은 2칸으로 세고, 홀수 칸은 내림.
    const 앞 = /^[ \t]*/.exec(줄)![0]
    const 칸 = [...앞].reduce((n, c) => n + (c === '\t' ? 2 : 1), 0)
    const 깊이 = Math.floor(칸 / 2)
    const 본문 = 줄.slice(앞.length)

    if (깊이 === 0 && /^\[[^\]]+\]$/.test(본문)) {
      결과.push({ 종류: '소제목', 글: 본문 })
      continue
    }
    const 날짜 = 맨앞날짜(본문)
    결과.push({
      종류: 깊이 === 0 ? '항목' : '하위',
      깊이,
      날짜,
      글: 날짜 ? 본문.slice(날짜.length).trimStart() : 본문,
    })
  }
  return 결과
}
