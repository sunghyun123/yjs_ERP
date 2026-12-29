import { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/supabase/fetch-all'
import { partsKST } from '@/lib/kst'
import type { 월급여Row } from '@/types/database'
import { PayrollClient } from './_components/PayrollClient'

export const metadata = { title: '월급여 | 영전사 ERP' }

export default async function Page() {
  const supabase = await createClient()
  let 급여들: 월급여Row[] | null = null
  try {
    급여들 = await fetchAllRows<월급여Row>('월급여', (from, to) =>
      supabase.from('월급여').select().order('근무월', { ascending: false }).range(from, to))
  } catch (e) {
    // 조회 실패를 '아직 없음'으로 바꾸지 않는다.
    console.error('[admin/payroll]', e)
  }
  const { year, month } = partsKST()

  return (
    <div className="p-4 md:p-6">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-gray-900">월급여</h1>
        <p className="text-sm text-gray-400 mt-0.5">공사별 이익을 계산할 때 쓰는 달별 급여 총액입니다 · 관리자 전용</p>
      </div>
      {급여들 ? (
        <PayrollClient 급여들={급여들} 이번달={`${year}-${String(month).padStart(2, '0')}`} />
      ) : (
        <p className="max-w-xl rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          월급여를 불러오지 못했습니다. 새로고침해 주세요. (계속되면 DB에 표가 만들어졌는지 확인)
        </p>
      )}
    </div>
  )
}
