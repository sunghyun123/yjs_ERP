// src/lib/project-profit/배분.ts
// 한 달의 급여·계산서·투입실적을 공사에 나눈다. DB도 화면도 모른다. 규칙은 설계 문서 3장.
//   docs/superpowers/specs/2026-12-29-project-profit-design.md
//
// 항등식(배분.test.ts가 고정한다). 어떤 돈도 조용히 사라지거나 두 번 잡히지 않는다:
//   공사별 비용 합 + 나누지 못한 금액 + 미지정 금액 + 투입실적포함 + 다음 달로 넘긴 크레인
//     = 급여 + 계산서 합계 + 투입실적 수량×단가(크레인 등 계산서로 오는 것 제외) + 지난달에서 넘어온 크레인
import { get단가, 재료비투입구분, 투입상세, type 투입실적With상세 } from '@/app/(dashboard)/_lib/calc'
import type { 계산서상태 } from '@/lib/purchase-invoice/status'
import type { 공사단가Row, 매입계산서_배정Row, 매입거래처_규칙Row, 매입배분항목 } from '@/types/database'
import { 가중인일, 인일구분 } from './가중인일'

export type 급여 = { 급여총액: number; 급여인원: number }
export type 배분계산서 = {
  작성일자: string
  공급가액: number
  상태: 계산서상태
  배정들: Pick<매입계산서_배정Row, '분류' | '배분항목' | '수주_id' | '금액'>[]
  규칙: Pick<매입거래처_규칙Row, '분류' | '배분항목'> | null
}

/** 금액이 계산서로 들어오는 투입구분. 투입실적 수량은 나누는 비율로만 쓴다. */
const 수량구분: Record<string, 매입배분항목> = { '3W': '3W6W', '6W': '3W6W', '덤프15T': '덤프', '접속': '접속', '크레인': '크레인' }
/**
 * 투입실적 수량에 금액을 매기지 않는 투입구분. 상용직은 급여로, MCM은 계산서(공사 지정)로 들어온다.
 * 여기에도 수량구분에도 없으면 '수량 × 단가'로 센다(일용직·내선전공·신호수·물청소차, 앞으로 생길 구분).
 */
const 금액안매김 = new Set<string>([인일구분, 재료비투입구분, 'MCM'])

export const 월인일 = 20 // '일한 날의 급여'를 구할 때 한 사람이 한 달에 일하는 날

export const 비용칸 = ['급여', '투입실적', '공사계산서', '3W6W', '덤프', '접속', '크레인', '공용배분', '공통비'] as const
export type 비용칸이름 = (typeof 비용칸)[number]
export type 공사비용 = Record<비용칸이름, number> & {
  가중인일: number
  /** 보조 숫자에만 쓴다. 급여 칸의 일부가 아니라 다른 방법으로 잰 값이라 함께 더하지 않는다. */
  급여일한날: number
}
export type 못나눈칸 = Exclude<비용칸이름, '투입실적' | '공사계산서'>

export type 한달배분결과 = {
  공사별: Map<number, 공사비용>
  /** 나눌 기준(수량·인일)이 0이라 어느 공사에도 못 넣은 돈 */
  나누지못한: Record<못나눈칸, number>
  /** 미확인·확인 필요 계산서 */
  미지정금액: number
  투입실적포함: number
  /** 다음 달 크레인 금액에 더할 값. 0이거나 음수(쓴 금액이 계산서보다 많았다) */
  크레인이월: number
  /** 수량은 있는데 단가가 0원이라 비용이 빠진 투입구분. 비어 있어야 정상 */
  단가없는구분: string[]
}

export const 빈비용 = (): 공사비용 => ({
  급여: 0, 투입실적: 0, 공사계산서: 0, '3W6W': 0, 덤프: 0, 접속: 0, 크레인: 0, 공용배분: 0, 공통비: 0, 가중인일: 0, 급여일한날: 0,
})
export const 비용합 = (b: 공사비용): number => 비용칸.reduce((s, k) => s + b[k], 0)

/**
 * 총액을 무게대로 원 단위로 나눈다. 끝전은 무게가 가장 큰 공사(같으면 id가 작은 쪽)에 붙여 합이 늘 총액과 같다.
 * 무게 합이 0이면 null: 0원이 아니라 '나눌 수 없음'이다.
 */
export function 나누기(총액: number, 무게: Map<number, number>): Map<number, number> | null {
  const 대상 = [...무게].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0])
  const 무게합 = 대상.reduce((s, [, w]) => s + w, 0)
  if (!대상.length) return null
  const 몫 = new Map(대상.map(([id, w]) => [id, Math.trunc((총액 * w) / 무게합)]))
  const 끝전 = 총액 - [...몫.values()].reduce((s, v) => s + v, 0)
  몫.set(대상[0][0], 몫.get(대상[0][0])! + 끝전)
  return 몫
}

export function 한달배분({ 달, 급여, 투입들, 계산서들, 단가목록, 크레인이월 = 0 }: {
  /** 'YYYY-MM'. 다른 달의 투입과 계산서는 건너뛴다 */
  달: string
  급여: 급여 | null
  투입들: 투입실적With상세[]
  계산서들: 배분계산서[]
  단가목록: 공사단가Row[]
  크레인이월?: number
}): 한달배분결과 {
  const 공사별 = new Map<number, 공사비용>()
  const 비용 = (id: number) => {
    const 있던것 = 공사별.get(id)
    if (있던것) return 있던것
    const 새것 = 빈비용()
    공사별.set(id, 새것)
    return 새것
  }

  // ── 1. 투입실적: 인일, 수량×단가 ──────────────────────
  const 인일무게 = new Map<number, number>()
  const 수량무게: Record<매입배분항목, Map<number, number>> = { '3W6W': new Map(), 덤프: new Map(), 접속: new Map(), 크레인: new Map() }
  const 단가없음 = new Set<string>()
  const 더하기 = (m: Map<number, number>, id: number, v: number) => m.set(id, (m.get(id) ?? 0) + v)

  for (const row of 투입들) {
    if (!row.투입일.startsWith(달)) continue
    const 상세 = 투입상세(row)
    const 인일 = 가중인일(row.투입일, 상세)
    if (인일) {
      비용(row.수주_id).가중인일 += 인일
      더하기(인일무게, row.수주_id, 인일)
    }
    for (const r of 상세) {
      const 주 = Number(r.주간수량) || 0
      const 야 = Number(r.야간수량) || 0
      if ((!주 && !야) || 금액안매김.has(r.투입구분)) continue
      const 단가 = get단가(단가목록, r.투입구분, row.투입일)
      if ((주 && !단가.주간단가) || (야 && !단가.야간단가)) 단가없음.add(r.투입구분)
      // 0.5공이면 원 아래가 생길 수 있어 줄마다 원으로 맞춘다
      const 금액 = Math.round(주 * 단가.주간단가 + 야 * 단가.야간단가)
      const 항목 = 수량구분[r.투입구분]
      if (항목) 더하기(수량무게[항목], row.수주_id, 금액)
      else 비용(row.수주_id).투입실적 += 금액
    }
  }

  // ── 2. 계산서: 갈 곳별로 모은다 ────────────────────────
  const 모음: Record<매입배분항목 | '공용배분' | '공통비', number> = { '3W6W': 0, 덤프: 0, 접속: 0, 크레인: 0, 공용배분: 0, 공통비: 0 }
  let 미지정금액 = 0
  let 투입실적포함 = 0
  for (const c of 계산서들) {
    if (!c.작성일자.startsWith(달)) continue
    if (c.상태 === '미확인' || c.상태 === '확인 필요') { 미지정금액 += c.공급가액; continue }
    const 줄들 = c.배정들.length ? c.배정들 : c.규칙 ? [{ ...c.규칙, 수주_id: null, 금액: c.공급가액 }] : []
    if (줄들.reduce((s, z) => s + z.금액, 0) !== c.공급가액) throw new Error('계산서의 지정 금액 합이 공급가액과 다릅니다')
    for (const z of 줄들) {
      if (z.분류 === '공사' && z.수주_id !== null) 비용(z.수주_id).공사계산서 += z.금액
      else if (z.분류 === '수량배분' && z.배분항목) 모음[z.배분항목] += z.금액
      else if (z.분류 === '공용배분' || z.분류 === '공통비') 모음[z.분류] += z.금액
      else if (z.분류 === '투입실적포함') 투입실적포함 += z.금액
      else throw new Error(`알 수 없는 계산서 분류입니다: ${z.분류}`)
    }
  }

  // ── 3. 나눈다 ───────────────────────────────────────
  const 나누지못한: Record<못나눈칸, number> = { 급여: 0, '3W6W': 0, 덤프: 0, 접속: 0, 크레인: 0, 공용배분: 0, 공통비: 0 }
  const 넣기 = (칸: 못나눈칸, 총액: number, 무게: Map<number, number>) => {
    if (!총액) return
    const 몫 = 나누기(총액, 무게)
    if (!몫) { 나누지못한[칸] += 총액; return }
    for (const [id, v] of 몫) 비용(id)[칸] += v
  }
  넣기('급여', 급여?.급여총액 ?? 0, 인일무게)
  for (const 항목 of ['3W6W', '덤프', '접속'] as const) 넣기(항목, 모음[항목], 수량무게[항목])
  넣기('공용배분', 모음.공용배분, 인일무게)
  넣기('공통비', 모음.공통비, 인일무게)

  // 크레인: 쓴 만큼은 그 공사에, 계산서에서 남은 돈은 인일로. 쓴 금액이 더 많으면 다음 달 계산서에서 뺀다.
  let 사용합 = 0
  for (const [id, v] of 수량무게.크레인) { 비용(id).크레인 += v; 사용합 += v }
  const 나머지 = 모음.크레인 + 크레인이월 - 사용합
  if (나머지 > 0) 넣기('크레인', 나머지, 인일무게)

  if (급여) {
    const 하루 = 급여.급여총액 / (급여.급여인원 * 월인일)
    for (const b of 공사별.values()) b.급여일한날 = Math.round(하루 * b.가중인일)
  }

  return { 공사별, 나누지못한, 미지정금액, 투입실적포함, 크레인이월: Math.min(나머지, 0), 단가없는구분: [...단가없음].sort() }
}
