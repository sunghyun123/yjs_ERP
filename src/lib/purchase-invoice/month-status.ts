// src/lib/purchase-invoice/month-status.ts
// 그 달 계산서가 다 들어왔나. '안 올림'을 0원으로 보이지 않게 하는 판정이다.
import { formatKST } from '@/lib/kst'

export type 업로드기간 = { 기간시작: string; 기간끝: string; 생성일: string }
export type 달상태 = '미반영' | '잠정' | '확정'

/** 'YYYY-MM-DD'에 날수를 더한다. 날짜끼리의 계산이라 시간대가 끼지 않게 UTC로만 다룬다. */
function 더하기(날짜: string, 일: number): string {
  const [y, m, d] = 날짜.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 일)).toISOString().slice(0, 10)
}

/** 달: 'YYYY-MM' */
export function 달상태판정(달: string, 업로드들: 업로드기간[]): 달상태 {
  const [y, m] = 달.split('-').map(Number)
  const 첫날 = `${달}-01`
  const 다음달첫날 = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
  const 끝날 = 더하기(다음달첫날, -1)

  const 겹침 = 업로드들.filter((u) => u.기간시작 <= 끝날 && u.기간끝 >= 첫날)
  if (!겹침.length) return '미반영'

  // 월합계 계산서 발급 기한이 다음 달 10일 → 11일(KST)부터 올린 것만 '다 들어왔다'의 근거가 된다.
  const 확정가능일 = 더하기(다음달첫날, 10)
  const 늦게올림 = 겹침
    .filter((u) => formatKST(new Date(u.생성일)) >= 확정가능일)
    .sort((a, b) => a.기간시작.localeCompare(b.기간시작))
  let 다음필요 = 첫날
  for (const u of 늦게올림) {
    if (u.기간시작 > 다음필요) break // 빈 날이 있다
    if (u.기간끝 >= 다음필요) 다음필요 = 더하기(u.기간끝, 1)
  }
  return 다음필요 > 끝날 ? '확정' : '잠정'
}
