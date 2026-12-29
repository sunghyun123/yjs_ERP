// src/lib/purchase-invoice/assignment.ts
// 지정 창에서 나눈 줄들의 계산과 검사. 합계는 DB 함수(매입계산서_배정저장)가 한 번 더 막는다.
import type { 매입계산서_배정Row, 매입분류, 매입배분항목 } from '@/types/database'

export const 분류이름: Record<매입분류, string> = {
  공사: '특정 공사',
  수량배분: '투입실적 수량대로 나눔',
  공용배분: '여러 공사 공용(상용 인일로 나눔)',
  공통비: '공통비(공사와 무관)',
  투입실적포함: '투입실적에 이미 있음(신호수)',
}
export const 배분항목이름: Record<매입배분항목, string> = { '3W6W': '3W·6W', 덤프: '덤프', 접속: '접속', 크레인: '크레인' }

export type 줄 = { 키: number; 분류: 매입분류; 배분항목: 매입배분항목 | null; 수주_id: number | null; 금액: string; 메모: string }
export type 저장할배정 = { 분류: 매입분류; 배분항목: 매입배분항목 | null; 수주_id: number | null; 금액: number; 메모: string }

/** 숫자가 아니면 null. 0으로 바꾸면 '못 읽음'이 '0원'으로 저장된다. */
export function 금액읽기(글: string): number | null {
  const s = 글.replace(/[,\s]/g, '')
  return /^-?\d+$/.test(s) ? Number(s) : null
}
export const 금액쓰기 = (n: number) => n.toLocaleString('ko-KR')

export const 빈줄 = (키: number, 금액: number): 줄 =>
  ({ 키, 분류: '공사', 배분항목: null, 수주_id: null, 금액: 금액쓰기(금액), 메모: '' })

export const 배정을줄로 = (배정들: 매입계산서_배정Row[]): 줄[] =>
  배정들.map((b, i) => ({ 키: i, 분류: b.분류, 배분항목: b.배분항목, 수주_id: b.수주_id, 금액: 금액쓰기(b.금액), 메모: b.메모 }))

/** 못 읽은 금액이 있으면 null(남은 금액을 말할 수 없다). */
export function 남은금액(공급가액: number, 줄들: 줄[]): number | null {
  let 남음 = 공급가액
  for (const z of 줄들) {
    const n = 금액읽기(z.금액)
    if (n === null) return null
    남음 -= n
  }
  return 남음
}

/** 저장을 막을 이유. 없으면 null. */
export function 저장못하는이유(공급가액: number, 줄들: 줄[]): string | null {
  if (!줄들.length) return '지정할 내용이 없습니다.'
  for (const z of 줄들) {
    if (z.분류 === '공사' && z.수주_id === null) return '공사를 골라 주세요.'
    if (z.분류 === '수량배분' && z.배분항목 === null) return '어떤 수량으로 나눌지 골라 주세요.'
    const n = 금액읽기(z.금액)
    if (n === null) return '금액은 숫자로 적어 주세요.'
    // 부호가 다르면 합은 맞아도 한 공사 비용이 실제보다 커진다.
    if (공급가액 !== 0 && n * 공급가액 <= 0) return 공급가액 > 0 ? '금액은 0보다 커야 합니다.' : '취소 계산서라 금액은 음수여야 합니다.'
  }
  const 공사들 = 줄들.flatMap((z) => (z.분류 === '공사' ? [z.수주_id] : []))
  if (new Set(공사들).size !== 공사들.length) return '같은 공사가 두 줄에 있습니다.'
  const 남음 = 남은금액(공급가액, 줄들)
  if (남음 !== 0) return `남은 금액이 ${금액쓰기(남음 ?? 0)}원입니다. 0원이어야 저장됩니다.`
  return null
}

/** 저장못하는이유가 null일 때만 부른다. 분류에 맞지 않는 값은 여기서 비운다(DB check와 같은 규칙). */
export const 저장용 = (줄들: 줄[]): 저장할배정[] =>
  줄들.map((z) => ({
    분류: z.분류,
    배분항목: z.분류 === '수량배분' ? z.배분항목 : null,
    수주_id: z.분류 === '공사' ? z.수주_id : null,
    금액: 금액읽기(z.금액)!,
    메모: z.메모.trim(),
  }))

/** 메모는 '이 공사가 맞다'는 확인으로도 쓰인다(지정의심.ts). 공사가 바뀌면 비워야 새 공사의 의심까지 지우지 않는다. */
export const 공사바꾸기 = (z: 줄, 수주_id: number | null): 줄 => (z.분류 === '공사' && z.수주_id === 수주_id ? z : { ...z, 분류: '공사', 배분항목: null, 수주_id, 메모: '' })
export const 분류바꾸기 = (z: 줄, 분류: 매입분류): 줄 => (z.분류 === 분류 ? z : { ...z, 분류, 배분항목: null, 수주_id: null, 메모: '' })

/** 후보를 눌렀을 때: 공사가 빈 줄을 채우고, 한 줄뿐이면 그 줄을 바꾸고, 여러 줄이면 남은 금액으로 줄을 더한다. */
export function 후보넣기(줄들: 줄[], 수주_id: number, 공급가액: number): 줄[] {
  if (줄들.some((z) => z.분류 === '공사' && z.수주_id === 수주_id)) return 줄들
  const 빈칸 = 줄들.findIndex((z) => z.분류 === '공사' && z.수주_id === null)
  const 자리 = 빈칸 >= 0 ? 빈칸 : 줄들.length === 1 ? 0 : -1
  if (자리 >= 0) return 줄들.map((z, i) => (i === 자리 ? 공사바꾸기(z, 수주_id) : z))
  return [...줄들, { ...빈줄(다음키(줄들), 남은금액(공급가액, 줄들) ?? 0), 수주_id }]
}
export const 다음키 = (줄들: 줄[]) => Math.max(-1, ...줄들.map((z) => z.키)) + 1

/** 거래처 규칙은 줄이 하나이고 특정 공사가 아닐 때만 만들 수 있다. 수기 지출은 사업자번호가 없다. */
export const 규칙가능 = (공급자번호: string | null, 줄들: 줄[]) =>
  !!공급자번호 && 줄들.length === 1 && 줄들[0].분류 !== '공사'

/**
 * 규칙을 만들 때 이 계산서의 배정을 따로 남기지 않아도 되는가. 남기면 나중에 규칙을 고쳐도 이 계산서만 옛 분류로 남는다.
 * 공사 후보가 있으면 규칙보다 '확인 필요'가 우선이고, 메모는 배정에만 적을 수 있어 이 두 경우는 배정도 저장한다.
 */
export const 규칙이면충분 = (후보수: number, 줄들: 줄[]) => 후보수 === 0 && 줄들.every((z) => !z.메모.trim())
