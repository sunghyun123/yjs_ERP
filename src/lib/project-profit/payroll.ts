// src/lib/project-profit/payroll.ts
// 월급여 입력 칸의 검사. DB의 check 제약과 같은 규칙이고, 최종 문지기는 DB다.
import { 금액읽기 } from '@/lib/purchase-invoice/assignment'

export type 급여입력 = { 달: string; 총액글: string; 인원글: string; 메모: string }
export type 저장할급여 = { 근무월: string; 급여총액: number; 급여인원: number; 메모: string }

export function 급여검사(입력: 급여입력, 이번달: string): { ok: true; 값: 저장할급여 } | { ok: false; 이유: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(입력.달)) return { ok: false, 이유: '근무한 달을 골라 주세요.' }
  if (입력.달 > 이번달) return { ok: false, 이유: '아직 오지 않은 달입니다.' }
  const 총액 = 금액읽기(입력.총액글)
  if (총액 === null || 총액 <= 0) return { ok: false, 이유: '급여 총액을 원 단위 숫자로 적어 주세요.' }
  const 인원 = 금액읽기(입력.인원글)
  if (인원 === null || 인원 <= 0) return { ok: false, 이유: '급여를 받은 인원을 숫자로 적어 주세요.' }
  // 두 칸을 바꿔 적으면 일한 날의 급여가 엉뚱해진다
  if (인원 >= 1000) return { ok: false, 이유: '인원이 너무 큽니다. 총액과 바꿔 적지 않았는지 확인해 주세요.' }
  return { ok: true, 값: { 근무월: `${입력.달}-01`, 급여총액: 총액, 급여인원: 인원, 메모: 입력.메모.trim() } }
}

/** 'YYYY-MM' 다음 달. 근무월 옆에 '몇 월에 지급'인지 보여 준다. */
export function 다음달(달: string): string {
  const [y, m] = 달.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}
