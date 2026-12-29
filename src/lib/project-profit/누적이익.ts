// src/lib/project-profit/누적이익.ts
// 달마다 나눈 결과를 더해 공사별 누적 이익을 만든다. 저장하지 않고 볼 때마다 계산한다.
//
// 기준일 전: 지금 방식(calc합계, 고정단가). 기준일부터: 실제 급여와 계산서.
// 계산서를 안 올렸거나 급여를 안 적은 달은 성과와 비용을 함께 뺀다(비용 0원이 이익으로 보이지 않게).
import { calc합계, type 투입실적With상세 } from '@/app/(dashboard)/_lib/calc'
import { 달상태판정, type 달상태, type 업로드기간 } from '@/lib/purchase-invoice/month-status'
import { 처리율 } from '@/lib/purchase-invoice/status'
import type { 공사단가Row, 월급여Row } from '@/types/database'
import { 비용칸, 비용합, 빈비용, 한달배분, type 공사비용, type 배분계산서, type 한달배분결과 } from './배분'

export const 기준일 = '2026-10-01'
/** 처리율이 이보다 낮은 달은 '계산서 미지정 있음'을 붙인다 */
export const 처리율기준 = 90

export type 이익자료 = {
  성과들: { 수주_id: number; 작업일자: string; 성과금액: number | null }[]
  투입들: 투입실적With상세[]
  계산서들: 배분계산서[]
  업로드들: 업로드기간[]
  급여들: Pick<월급여Row, '근무월' | '급여총액' | '급여인원'>[]
  단가목록: 공사단가Row[]
  /** 'YYYY-MM'. 보통 이번 달 */
  끝달: string
}

export type 달결과 = {
  달: string
  상태: 달상태
  급여있음: boolean
  /** 이 달의 성과와 비용이 누적에 들어갔나 */
  계산함: boolean
  처리율: number | null
  계산서미지정: boolean
  배분: 한달배분결과
}

export type 공사이익 = {
  성과: number
  /** 기준일 전 투입(고정단가). 두 이익에 똑같이 뺀다 */
  기준일전투입: number
  /** 기준일부터의 비용. 칸별로 나뉘어 있다 */
  비용: 공사비용
  /** 계산할 수 있는 달이 하나도 없으면 null. 화면은 '—' */
  공사이익: number | null
  직접비뺀이익: number | null
  /** 9월까지는 단가 기준 */
  단가기준포함: boolean
  /** 이 공사의 성과·투입·계산서가 있는데 누적에서 빠진 달 */
  빠진달: string[]
  기준일전계산서: number
  /** 투입실적에 적은 외주비·기타재료비인데 이 공사에 지정된 계산서가 없는 금액. 0이 아니면 경고 */
  계산서없는외주비: number
}

const 달로 = (날짜: string) => 날짜.slice(0, 7)

function 달목록(끝달: string, 날짜들: string[]): string[] {
  const 달들 = new Set<string>()
  let [y, m] = 기준일.split('-').map(Number)
  for (;;) {
    const 달 = `${y}-${String(m).padStart(2, '0')}`
    if (달 > 끝달) break
    달들.add(달)
    if (++m > 12) { m = 1; y += 1 }
  }
  // 끝달 뒤 날짜로 적힌 자료도 달로 세워 둔다. 말없이 버리지 않고 '빠진 달'로 보인다.
  for (const d of 날짜들) if (d >= 기준일) 달들.add(달로(d))
  return [...달들].sort()
}

export function 누적이익({ 성과들, 투입들, 계산서들, 업로드들, 급여들, 단가목록, 끝달 }: 이익자료): {
  달들: 달결과[]
  공사들: Map<number, 공사이익>
} {
  // ── 달마다 나누기 ───────────────────────────────────
  const 급여맵 = new Map(급여들.map((g) => [달로(g.근무월), g]))
  let 이월 = 0
  const 달들 = 달목록(끝달, [...성과들.map((r) => r.작업일자), ...투입들.map((r) => r.투입일), ...계산서들.map((r) => r.작성일자)])
    .map((달): 달결과 => {
      const 급여 = 급여맵.get(달) ?? null
      const 상태 = 달상태판정(달, 업로드들)
      const 계산함 = 상태 !== '미반영' && 급여 !== null && 달 <= 끝달
      const 배분 = 한달배분({ 달, 급여, 투입들, 계산서들, 단가목록, 크레인이월: 이월 })
      // 빠지는 달의 크레인은 누적에 없으므로 넘어온 금액을 그대로 다음 달로 보낸다
      if (계산함) 이월 = 배분.크레인이월
      const 율 = 처리율(계산서들.filter((c) => 달로(c.작성일자) === 달))
      return { 달, 상태, 급여있음: 급여 !== null, 계산함, 처리율: 율, 계산서미지정: 율 !== null && 율 < 처리율기준, 배분 }
    })
  const 계산한달 = new Set(달들.filter((d) => d.계산함).map((d) => d.달))

  // ── 공사별로 모으기 ──────────────────────────────────
  type 모음 = 공사이익 & { 자료있음: boolean; 빠진: Set<string>; 외주비: number; 지정계산서: boolean }
  const 공사들 = new Map<number, 모음>()
  const 공사 = (id: number) => {
    const 있던것 = 공사들.get(id)
    if (있던것) return 있던것
    const 새것: 모음 = {
      성과: 0, 기준일전투입: 0, 비용: 빈비용(), 공사이익: null, 직접비뺀이익: null, 단가기준포함: false,
      빠진달: [], 기준일전계산서: 0, 계산서없는외주비: 0, 자료있음: false, 빠진: new Set(), 외주비: 0, 지정계산서: false,
    }
    공사들.set(id, 새것)
    return 새것
  }

  for (const r of 성과들) {
    if (!r.성과금액) continue
    const o = 공사(r.수주_id)
    if (r.작업일자 < 기준일) o.단가기준포함 = true
    else if (!계산한달.has(달로(r.작업일자))) { o.빠진.add(달로(r.작업일자)); continue }
    o.자료있음 = true
    o.성과 += r.성과금액
  }
  for (const r of 투입들) {
    if (r.투입일 < 기준일) {
      const 금액 = calc합계(r, 단가목록)
      if (!금액) continue
      const o = 공사(r.수주_id)
      o.단가기준포함 = true
      o.자료있음 = true
      o.기준일전투입 += 금액
    } else if (계산한달.has(달로(r.투입일))) {
      const 외주비 = (r.외주1 || 0) + (r.외주2 || 0) + (r.기타재료비 || 0)
      if (외주비) 공사(r.수주_id).외주비 += 외주비
    }
  }
  for (const c of 계산서들) {
    for (const b of c.배정들) {
      if (b.분류 !== '공사' || b.수주_id === null) continue
      if (c.작성일자 < 기준일) 공사(b.수주_id).기준일전계산서 += b.금액
      else 공사(b.수주_id).지정계산서 = true
    }
  }
  for (const d of 달들) {
    for (const [id, b] of d.배분.공사별) {
      const o = 공사(id)
      if (!d.계산함) { o.빠진.add(d.달); continue }
      o.자료있음 = true
      for (const 칸 of [...비용칸, '가중인일', '급여일한날'] as const) o.비용[칸] += b[칸]
    }
  }

  const 결과 = new Map<number, 공사이익>()
  for (const [id, { 자료있음, 빠진, 외주비, 지정계산서, ...o }] of 공사들) {
    // 옛 성과·투입에는 원 아래가 있다. 공사 합계에서 한 번만 원으로 맞춘다.
    const 성과 = Math.round(o.성과)
    const 기준일전투입 = Math.round(o.기준일전투입)
    const 공사이익 = 성과 - 기준일전투입 - 비용합(o.비용)
    결과.set(id, {
      ...o, 성과, 기준일전투입,
      공사이익: 자료있음 ? 공사이익 : null,
      // 급여 전액과 공통비를 되돌리고, 실제 일한 날의 급여만 뺀다
      직접비뺀이익: 자료있음 ? 공사이익 + o.비용.급여 + o.비용.공통비 - o.비용.급여일한날 : null,
      빠진달: [...빠진].sort(),
      계산서없는외주비: 지정계산서 ? 0 : 외주비,
    })
  }
  return { 달들, 공사들: 결과 }
}
