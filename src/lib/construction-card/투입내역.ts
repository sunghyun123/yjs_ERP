/** 공사이력카드의 투입 말풍선에 적는 하루치 내역 글 (2026-12-30). */
import { calc사외금액, 투입상세, type 투입실적With상세 } from '@/app/(dashboard)/_lib/calc'
import { formatKRW } from '@/lib/format'

/** 예: ['상용직 주 2 · 야 1', '크레인 주 1', '외주·기타 재료비 500,000원']. 투입 금액에 들어간 것만 적는다. */
export function 투입내역(row: 투입실적With상세): string[] {
  const 줄 = 투입상세(row).flatMap(({ 투입구분, 주간수량, 야간수량 }) => {
    const 수량 = [Number(주간수량) && `주 ${Number(주간수량)}`, Number(야간수량) && `야 ${Number(야간수량)}`].filter(Boolean)
    return 수량.length ? [`${투입구분} ${수량.join(' · ')}`] : []
  })
  // 2026년부터는 0이다 — 그때부터 외주는 자재·외주 줄에 들어가므로 여기 적으면 두 번 든 것처럼 보인다
  const 사외 = calc사외금액(row)
  return 사외 === 0 ? 줄 : [...줄, `외주·기타 재료비 ${formatKRW(사외)}`]
}
