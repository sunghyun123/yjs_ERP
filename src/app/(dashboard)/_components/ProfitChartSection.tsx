import { unstable_rethrow } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { load성과재료 } from '../_lib/성과재료'
import type { load연간투입원가재료 } from '../_lib/dashboard-data'
import { aggregate공사별손익 } from '../_lib/공사별손익'
import { 계산서표시만들기, type 자재외주 } from '../_lib/투입모음'
import { formatKST } from '@/lib/kst'
import { ProfitChart } from './ProfitChart'
import { 집계실패 } from './집계실패'

export async function ProfitChartSection({
  성과재료Promise,
  투입원가재료Promise,
  자재외주Promise,
  now,
}: {
  성과재료Promise: ReturnType<typeof load성과재료>
  투입원가재료Promise: ReturnType<typeof load연간투입원가재료>
  자재외주Promise: Promise<자재외주>
  now: Date
}) {
  const 결과 = await Promise.all([투입원가재료Promise, 성과재료Promise, 자재외주Promise]).catch((error: unknown) => {
    unstable_rethrow(error) // Next 내부 신호(redirect, 동적 렌더링)는 실패가 아니다
    console.error('[홈 월별 매출손익 집계 실패]', error)
    return null
  })
  if (!결과) return <집계실패 />
  const [투입재료, 성과재료, 자재외주] = 결과
  const year = 투입재료.year
  // 매출손익 화면과 같은 집계 함수
  const { monthly } = aggregate공사별손익(
    { 투입실적: 투입재료.투입실적, 단가목록: 투입재료.단가, 자재외주, 공사이력전체: 성과재료.공사이력, 수주: 성과재료.수주 },
    year,
  )
  const 표시 = 계산서표시만들기(year, 자재외주.업로드, formatKST(now).slice(0, 7))

  // 연간 합계
  const 총성과백만 = Math.round(monthly.reduce((s, m) => s + m.성과, 0) / 1_000_000)
  const 총투입백만 = Math.round(monthly.reduce((s, m) => s + m.투입, 0) / 1_000_000)
  const 총손익백만 = 총성과백만 - 총투입백만

  // 단위: 백만원
  const chartData = monthly.map(({ 성과, 투입 }, i) => ({
    month: `${i + 1}월`,
    성과금액: Math.round(성과 / 1_000_000),
    투입금액: Math.round(투입 / 1_000_000),
    손익금액: Math.round((성과 - 투입) / 1_000_000),
  }))

  return (
    <Card className="bg-white shadow-sm border-0">
      <CardHeader className="px-5 pt-5 pb-0">
        <div className="flex items-center justify-between gap-4">
          <CardTitle className="text-sm font-medium text-gray-600">
            {year}년 월별 매출손익 현황
            <span className="ml-2 text-xs font-normal text-gray-400">(단위: 백만원)</span>
            {표시 && <span className="mt-1 block text-xs font-normal text-gray-400">{표시.안내}</span>}
          </CardTitle>
          <div className="flex items-center gap-3 text-xs text-gray-500 shrink-0">
            <span>성과 <span className="font-medium text-gray-700">{총성과백만.toLocaleString('ko-KR')}백만</span></span>
            <span>투입 <span className="font-medium text-gray-700">{총투입백만.toLocaleString('ko-KR')}백만</span></span>
            <span>손익{' '}
              <span className="font-medium" style={{ color: 총손익백만 >= 0 ? '#22c55e' : '#ef4444' }}>
                {총손익백만 >= 0 ? '+' : ''}{총손익백만.toLocaleString('ko-KR')}백만
              </span>
            </span>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-5 pt-4 pb-5">
        <ProfitChart data={chartData} />
      </CardContent>
    </Card>
  )
}

export function ProfitChartSkeleton() {
  return (
    <Card className="bg-white shadow-sm border-0">
      <CardHeader className="px-5 pt-5 pb-0">
        <Skeleton className="h-5 w-52" />
      </CardHeader>
      <CardContent className="px-5 pt-4 pb-5">
        <Skeleton className="h-[280px] w-full" />
      </CardContent>
    </Card>
  )
}
