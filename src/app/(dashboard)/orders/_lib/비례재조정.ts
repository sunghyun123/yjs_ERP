import { has준공목표 } from '@/app/(dashboard)/progress/_lib/percent'

type 옛수주 = {
  수주금액_공급가: number | null
  보험료율: number | null
  하도전용율: number | null
  준공여부: boolean
  준공일: string | null
  준공액_공급가: number | null
}

/**
 * 수주 저장 전에 "공사이력이 비례 재조정됩니다" 확인 창을 띄울지 — 2026-12-22.
 *
 * 재조정 자체는 DB 트리거 public.공사이력_비례재조정(20261222090000 마이그레이션)이 한다.
 * 이 함수는 그 트리거가 실제로 이력을 바꿀 때만 사람에게 묻도록 같은 건너뛰기 조건을 따른다.
 * ⚠️ 조건을 바꾸면 트리거 함수도 같이 바꿔야 한다(두 벌 — 테스트가 둘을 대조하지 못한다).
 *
 * 역할: 금액 오타를 고칠 때 원 모드로 넣은 이력까지 비율만큼 바뀌는 사고를 막는 사람 쪽 마지막 관문.
 * 이력 건수를 아직 모르면(null, 조회 중·실패) 묻는다 — 모른다고 안 물으면 트리거는 확인 없이 돈다.
 */
export function 비례재조정확인필요(
  옛: 옛수주,
  새금액: number | null,
  이력건수: number | null,
): boolean {
  if (옛.수주금액_공급가 == null || 옛.수주금액_공급가 <= 0) return false
  if (새금액 == null || 새금액 === 옛.수주금액_공급가) return false
  if (옛.보험료율 == null || 옛.하도전용율 == null) return false
  if (has준공목표(옛)) return false
  return 이력건수 !== 0
}
