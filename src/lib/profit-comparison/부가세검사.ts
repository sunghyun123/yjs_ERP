// src/lib/profit-comparison/부가세검사.ts
// 홈택스 부가세 신고자료(기별 합계) 입력 칸의 검사. 화면에 나온 원 단위 숫자를 그대로 옮긴다.
import { 금액쓰기, 금액읽기 } from '@/lib/purchase-invoice/assignment'
import type { 부가세_자료Row } from '@/types/database'

export const 금액칸들 = ['매출', '매입_세금계산서', '매입_계산서', '매입_카드', '매입_현금영수증'] as const
export type 금액칸 = (typeof 금액칸들)[number]
/** 기간은 '2026-1'(1기), '2026-2'(2기) */
export type 부가세입력 = { 기간: string; 조회일: string } & Record<금액칸, string>
export type 저장할부가세 = Omit<부가세_자료Row, 'id' | '생성일' | '수정일'>

export const 칸이름: Record<금액칸, string> = {
  매출: '매출', 매입_세금계산서: '매입 전자세금계산서', 매입_계산서: '매입 전자계산서', 매입_카드: '매입 사업용 신용카드', 매입_현금영수증: '매입 현금영수증',
}
const 첫연도 = 2026
// 반년에 1조 원이 넘으면 잘못 옮긴 것으로 본다.
const 한도 = 1_000_000_000_000

const 기시작 = (연도: number, 기: number) => `${연도}-${기 === 1 ? '01' : '07'}-01`

/** 오늘까지 시작된 기. 최근 것이 앞에 온다. */
export function 고를기간(오늘: string): string[] {
  const 기간들: string[] = []
  for (let 연도 = 첫연도; 연도 <= Number(오늘.slice(0, 4)); 연도++)
    for (const 기 of [1, 2]) if (기시작(연도, 기) <= 오늘) 기간들.unshift(`${연도}-${기}`)
  return 기간들
}

export function 부가세검사(입력: 부가세입력, 오늘: string): { ok: true; 값: 저장할부가세 } | { ok: false; 이유: string } {
  const 막기 = (이유: string) => ({ ok: false as const, 이유 })
  if (!고를기간(오늘).includes(입력.기간)) return 막기('기간을 골라 주세요.')
  const [연도, 기] = 입력.기간.split('-').map(Number)

  const 금액 = {} as Record<금액칸, number>
  for (const 칸 of 금액칸들) {
    // 빈칸을 0으로 채우지 않는다. 비용이 조용히 빠진다.
    const n = 금액읽기(입력[칸])
    if (n === null) return 막기(`${칸이름[칸]} 금액을 원 단위 숫자로 적어 주세요. 없으면 0을 적습니다.`)
    if (Math.abs(n) >= 한도) return 막기(`${칸이름[칸]} 금액이 너무 큽니다.`)
    금액[칸] = n
  }

  if (!입력.조회일) return 막기('홈택스에서 조회한 날을 적어 주세요.')
  if (입력.조회일 < 기시작(연도, 기)) return 막기('조회한 날이 그 기가 시작하기 전입니다.')
  if (입력.조회일 > 오늘) return 막기('조회한 날이 아직 오지 않은 날입니다.')
  return { ok: true, 값: { 연도, 기, ...금액, 조회일: 입력.조회일 } }
}

/** 저장된 줄을 폼에 옮긴다. 숫자만 고치고 갱신일을 그대로 두는 실수가 없게 조회일은 비운다. */
export const 고칠부가세 = (r: 저장할부가세): 부가세입력 => ({
  기간: `${r.연도}-${r.기}`, 조회일: '',
  매출: 금액쓰기(r.매출), 매입_세금계산서: 금액쓰기(r.매입_세금계산서), 매입_계산서: 금액쓰기(r.매입_계산서),
  매입_카드: 금액쓰기(r.매입_카드), 매입_현금영수증: 금액쓰기(r.매입_현금영수증),
})

export const 매입계 = (r: Pick<저장할부가세, Exclude<금액칸, '매출'>>): number =>
  r.매입_세금계산서 + r.매입_계산서 + r.매입_카드 + r.매입_현금영수증
