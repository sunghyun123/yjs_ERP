// 투입 계산 테스트가 쓰는 자료 만들기. 전부 지어낸 값이다.
import type { 투입실적With상세 } from '@/app/(dashboard)/_lib/calc'
import type { 공사단가Row } from '@/types/database'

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
