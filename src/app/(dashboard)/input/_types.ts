import type { 투입실적Row, 투입실적상세Row } from '@/types/database'

export type 투입실적행 = 투입실적Row & {
  수주: {
    지중no: string
    공사명: string
    공사구분: string | null
    공사담당: string | null
    준공여부: boolean
    원청사: { 거래처명: string } | null
  } | null
  투입실적상세?: Pick<투입실적상세Row, '투입구분' | '주간수량' | '야간수량'>[] | null
}
