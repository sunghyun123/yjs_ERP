import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getDashboardAccess } from '@/lib/auth/dashboard-access'
import { 끝날글, 백만원글, 비교계산, type 부가세줄, type 집계표줄 } from '@/lib/profit-comparison/비교계산'
import { 첫달 } from '@/lib/profit-comparison/입력검사'
import { createClient } from '@/lib/supabase/server'

async function 자료읽기(year: number): Promise<{ 집계표: 집계표줄[]; 부가세: 부가세줄[] } | null> {
  try {
    const supabase = await createClient()
    // 한 해에 많아야 12줄과 2줄이라 1000행 캡에 걸리지 않는다
    const [집계표, 부가세] = await Promise.all([
      supabase.from('손익비교_자료').select().gte('달', `${year}-01-01`).lte('달', `${year}-12-31`),
      supabase.from('부가세_자료').select().eq('연도', year),
    ])
    const 오류 = 집계표.error ?? 부가세.error
    if (오류) throw new Error(`손익 비교 자료 조회 실패: ${오류.message}`)
    return { 집계표: 집계표.data ?? [], 부가세: 부가세.data ?? [] }
  } catch (e) {
    // 여기서 던지면 매출손익 화면 전체가 오류가 된다. 0이나 '—'로 바꾸지도 않는다.
    console.error('[sales/comparison]', e)
    return null
  }
}

/** 회사 전체 손익이라 관리자만 본다. 권한이 없으면 DB가 오류 없이 0행을 주므로 조회보다 역할을 먼저 본다. */
export async function ComparisonTable({ year, monthly, erp끝날 }: {
  year: number
  /** 누적 카드를 만든 것과 같은 배열 */
  monthly: { 성과: number; 투입: number }[]
  erp끝날: string | null
}) {
  if (year < Number(첫달.slice(0, 4))) return null
  const access = await getDashboardAccess()
  if (access.entry?.role !== 'admin') return null

  const 자료 = await 자료읽기(year)
  const 결과 = 자료 && 비교계산({ year, monthly, erp끝날, ...자료 })

  return (
    <Card className="bg-white shadow-sm border-0">
      <CardHeader className="px-5 pt-5 pb-0">
        <CardTitle className="text-sm font-medium text-gray-600">
          ERP · 집계표 · 부가세 자료 비교
          <span className="ml-2 inline-block text-xs font-normal text-gray-400">{`${year}년 누적 · 백만원 · 부가세 제외`}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5 pb-5">
        {!결과 ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
            비교 자료를 불러오지 못했습니다. 새로고침해 주세요.
          </p>
        ) : !결과.집계표.값 && !결과.부가세.값 ? (
          <p className="text-sm text-gray-500">
            비교할 자료가 아직 없습니다.{' '}
            <Link href="/admin/comparison" className="text-blue-600 underline">손익 비교 자료 입력하기</Link>
          </p>
        ) : (
          <ComparisonGrid 결과={결과} year={year} />
        )}
      </CardContent>
    </Card>
  )
}

function ComparisonGrid({ 결과: { ERP, 집계표, 부가세 }, year }: { 결과: ReturnType<typeof 비교계산>; year: number }) {
  // 재는 것과 자료 끝이 칸마다 다르다. 이 두 줄이 없으면 손익 부호가 반대인 것을 오해한다.
  const 설명 = [
    ['잰 것', '시공한 만큼', '급여·세금 포함', '급여 없음'],
    ['자료 끝', `마지막 입력일 : ${끝날글(ERP.끝, year)}`, `마지막 집계월 : ${집계표.끝 === null ? '—' : `${집계표.끝}월`}`, `마지막 갱신일 : ${끝날글(부가세.끝, year)}`],
  ]
  const 금액줄 = [['성과', '성과(매출)'], ['투입', '투입(비용)'], ['손익', '손익(차액)']] as const
  return (
    <table className="w-full table-fixed text-right">
      <thead>
        <tr className="text-xs text-gray-600 sm:text-sm">
          <td className="w-[22%]"></td>
          {['ERP', '투입비 집계표', '부가세 자료'].map((이름) => <th key={이름} scope="col" className="break-keep pb-1 pl-2 align-bottom font-medium">{이름}</th>)}
        </tr>
      </thead>
      <tbody>
        {설명.map(([이름, ...글]) => (
          <tr key={이름} className="text-[11px] text-gray-500 sm:text-xs">
            <th scope="row" className="py-0.5 text-left align-top font-normal">{이름}</th>
            {글.map((g, i) => <td key={i} className="break-keep py-0.5 pl-2 align-top">{g}</td>)}
          </tr>
        ))}
        {금액줄.map(([칸, 이름]) => (
          <tr key={칸} className={`border-t border-gray-100 ${칸 === '손익' ? 'font-bold' : ''}`}>
            <th scope="row" className="py-2.5 text-left text-xs font-medium text-gray-600 sm:text-sm">{이름}</th>
            {[ERP, 집계표, 부가세].map(({ 값 }, i) => (
              <td key={i} className={`py-2.5 pl-2 text-base tabular-nums ${값 && 칸 === '손익' && 값.손익 < 0 ? 'text-red-600' : 'text-gray-900'}`}>
                {백만원글(값 && 값[칸])}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
