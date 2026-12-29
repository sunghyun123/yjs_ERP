// 이익 계산 테스트가 함께 쓰는 자료 만들기. 전부 지어낸 값이다.
import type { 투입실적With상세 } from '@/app/(dashboard)/_lib/calc'
import type { 공사단가Row, 매입배분항목, 매입분류 } from '@/types/database'
import type { 배분계산서 } from './배분'

const 단가 = (id: number, 투입구분: string, 주간단가: number, 야간단가: number | null = 주간단가): 공사단가Row =>
  ({ id, 적용시작일: '2026-01-01', 투입구분, 주간단가, 야간단가, 생성자: null, 생성일: '' })
export const 단가목록 = [
  단가(1, '상용직', 100), 단가(2, '재료비/인', 10), 단가(3, '일용직', 50, 75), 단가(4, '모범신호수', 20),
  단가(5, '3W', 30), 단가(6, '6W', 60), 단가(7, '덤프15T', 40), 단가(8, '접속', 70), 단가(9, '크레인', 100), 단가(10, 'MCM', 999),
]

/** 수량: { 상용직: [주간, 야간] } */
export const 투입 = (수주_id: number, 투입일: string, 수량: Record<string, [number, number]>, 기타: Partial<투입실적With상세> = {}) => ({
  수주_id, 투입일, 외주1: 0, 외주2: 0, 기타재료비: 0,
  투입실적상세: Object.entries(수량).map(([투입구분, [주간수량, 야간수량]]) => ({ 투입구분, 주간수량, 야간수량 })),
  ...기타,
}) as 투입실적With상세

type 줄 = 배분계산서['배정들'][number]
export const 갈곳 = (분류: 매입분류, 금액: number, 대상: number | 매입배분항목 | null = null): 줄 => ({
  분류, 금액, 수주_id: typeof 대상 === 'number' ? 대상 : null, 배분항목: typeof 대상 === 'string' ? 대상 : null,
})
export const 확정장 = (작성일자: string, ...배정들: 줄[]): 배분계산서 =>
  ({ 작성일자, 공급가액: 배정들.reduce((s, z) => s + z.금액, 0), 상태: '확정', 배정들, 규칙: null })
export const 미정장 = (작성일자: string, 공급가액: number, 상태: '미확인' | '확인 필요' = '미확인'): 배분계산서 =>
  ({ 작성일자, 공급가액, 상태, 배정들: [], 규칙: null })
export const 자동장 = (작성일자: string, 공급가액: number, 규칙: 배분계산서['규칙']): 배분계산서 =>
  ({ 작성일자, 공급가액, 상태: '자동', 배정들: [], 규칙 })
