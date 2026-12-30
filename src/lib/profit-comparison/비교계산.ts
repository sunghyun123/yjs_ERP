// src/lib/profit-comparison/비교계산.ts
// 매출손익 비교표(ERP·집계표·부가세 자료)의 계산. DB를 모른다. 금액은 모두 원이고 null은 '아직 모름'이다.
// 칸마다 가진 자료의 끝까지 더한다. 규칙: docs/superpowers/specs/2026-12-30-profit-comparison-design.md 3~5장
import type { 부가세_자료Row, 손익비교_자료Row } from '@/types/database'
import { 매입계 } from './부가세검사'

export type 집계표줄 = Pick<손익비교_자료Row, '달' | '집계표_매출' | '집계표_비용'>
export type 부가세줄 = Omit<부가세_자료Row, 'id' | '생성일' | '수정일'>
export type 금액셋 = { 성과: number; 투입: number; 손익: number }
/** 값과 끝은 함께 있거나 함께 null */
export type 비교칸<끝> = { 값: 금액셋; 끝: 끝 } | { 값: null; 끝: null }
export type 비교결과 = {
  /** 끝: 마지막 입력일 */
  ERP: 비교칸<string>
  /** 끝: 빠짐없이 들어온 마지막 달(1~12) */
  집계표: 비교칸<number>
  /** 끝: 가장 최근 기의 조회일 */
  부가세: 비교칸<string>
}

const 없음 = { 값: null, 끝: null } as const

function 합치기(줄: { 성과: number; 투입: number }[]): 금액셋 {
  const 성과 = 줄.reduce((s, r) => s + r.성과, 0)
  const 투입 = 줄.reduce((s, r) => s + r.투입, 0)
  return { 성과, 투입, 손익: 성과 - 투입 }
}

/** 그 해에 적힌 날짜 중 가장 늦은 날. 앞날로 적은 것이 있으면 오늘까지로 본다. */
export function ERP끝날(날짜들: string[], year: number, 오늘: string): string | null {
  // 문자열 비교라 날짜가 빈(null) 줄이 섞여도 화면이 죽지 않고 빠진다
  const 끝 = 날짜들.filter((날) => 날 >= `${year}-01-01` && 날 <= `${year}-12-31`).sort().at(-1)
  if (!끝) return null
  return 끝 > 오늘 ? 오늘 : 끝
}

function 집계표칸(줄들: 집계표줄[], year: number): 비교결과['집계표'] {
  const 모음: { 성과: number; 투입: number }[] = []
  for (let 월 = 1; 월 <= 12; 월++) {
    const 줄 = 줄들.find((r) => r.달.startsWith(`${year}-${String(월).padStart(2, '0')}`))
    if (!줄 || 줄.집계표_매출 === null || 줄.집계표_비용 === null) break
    모음.push({ 성과: 줄.집계표_매출, 투입: 줄.집계표_비용 })
  }
  return 모음.length ? { 값: 합치기(모음), 끝: 모음.length } : 없음
}

function 부가세칸(줄들: 부가세줄[], year: number): 비교결과['부가세'] {
  const [일기, 이기] = [1, 2].map((기) => 줄들.find((r) => r.연도 === year && r.기 === 기))
  // 1기가 없거나 덜 찬 채 2기를 더하면 모자란 합계가 1년치로 보인다.
  if (!일기 || (이기 && 일기.조회일 < `${year}-06-30`)) return 없음
  const 기들 = 이기 ? [일기, 이기] : [일기]
  return { 값: 합치기(기들.map((r) => ({ 성과: r.매출, 투입: 매입계(r) }))), 끝: (이기 ?? 일기).조회일 }
}

/** monthly는 매출손익 화면이 이미 계산한 것을 그대로 받는다. 누적 카드와 같은 숫자여야 한다. */
export function 비교계산({ year, monthly, erp끝날, 집계표, 부가세 }: {
  year: number
  monthly: { 성과: number; 투입: number }[]
  erp끝날: string | null
  집계표: 집계표줄[]
  부가세: 부가세줄[]
}): 비교결과 {
  return {
    ERP: erp끝날 === null ? 없음 : { 값: 합치기(monthly), 끝: erp끝날 },
    집계표: 집계표칸(집계표, year),
    부가세: 부가세칸(부가세, year),
  }
}

/** 백만원 반올림. || 0은 '-0'으로 찍히는 것을 막는다. */
export const 백만원글 = (원: number | null): string =>
  원 === null ? '—' : (Math.round(Math.round(원) / 1_000_000) || 0).toLocaleString('ko-KR')

/** '12월 30일'. 2기 자료를 이듬해 1월에 조회하는 일이 있어, 표의 해와 다르면 연도를 적는다. */
export function 끝날글(날: string | null, year: number): string {
  if (날 === null) return '—'
  const [y, m, d] = 날.split('-').map(Number)
  return `${y === year ? '' : `${y}년 `}${m}월 ${d}일`
}
