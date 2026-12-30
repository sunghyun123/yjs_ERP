import { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/supabase/fetch-all'
import { todayKST } from '@/lib/kst'
import type { 손익비교_자료Row } from '@/types/database'
import { ComparisonClient } from './_components/ComparisonClient'

export const metadata = { title: '손익 비교 자료 | 영전사 ERP' }

export default async function Page() {
  const supabase = await createClient()
  let 자료들: 손익비교_자료Row[] | null = null
  try {
    자료들 = await fetchAllRows<손익비교_자료Row>('손익비교_자료', (from, to) =>
      supabase.from('손익비교_자료').select().order('달', { ascending: false }).range(from, to))
  } catch (e) {
    // 조회 실패를 '아직 없음'으로 바꾸지 않는다.
    console.error('[admin/comparison]', e)
  }

  return (
    <div className="p-4 md:p-6">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-gray-900">손익 비교 자료</h1>
        <p className="text-sm text-gray-400 mt-0.5">매출손익을 투입비 집계표, 계산서와 비교할 때 쓰는 달별 합계입니다 · 관리자 전용</p>
      </div>
      {자료들 ? (
        <ComparisonClient 자료들={자료들} 오늘={todayKST()} />
      ) : (
        <p className="max-w-xl rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          손익 비교 자료를 불러오지 못했습니다. 새로고침해 주세요. (계속되면 DB에 표가 만들어졌는지 확인)
        </p>
      )}
    </div>
  )
}
