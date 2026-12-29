import { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/supabase/fetch-all'
import { partsKST } from '@/lib/kst'
import type { 매입거래처_규칙Row, 매입계산서_배정Row, 매입계산서_업로드Row, 매입계산서Row } from '@/types/database'
import { PurchasesClient } from './_components/PurchasesClient'
import type { 공사 } from './_components/labels'
import { load자재외주, type 자재외주행 } from '../../_lib/투입모음'

export const metadata = { title: '매입 계산서 | 영전사 ERP' }

export default async function Page() {
  const supabase = await createClient()
  let 자료: {
    계산서들: 매입계산서Row[]; 업로드들: 매입계산서_업로드Row[]
    배정들: 매입계산서_배정Row[]; 규칙들: 매입거래처_규칙Row[]; 공사들: 공사[]
    자재외주행들: 자재외주행[]
  } | null = null
  try {
    const [계산서들, 업로드들, 배정들, 규칙들, 공사들, 자재외주] = await Promise.all([
      fetchAllRows<매입계산서Row>('매입 계산서', (from, to) => supabase.from('매입계산서').select().order('id').range(from, to)),
      fetchAllRows<매입계산서_업로드Row>('업로드 기록', (from, to) => supabase.from('매입계산서_업로드').select().order('id').range(from, to)),
      fetchAllRows<매입계산서_배정Row>('계산서 지정', (from, to) => supabase.from('매입계산서_배정').select().order('id').range(from, to)),
      fetchAllRows<매입거래처_규칙Row>('거래처 규칙', (from, to) => supabase.from('매입거래처_규칙').select().order('id').range(from, to)),
      fetchAllRows<공사>('공사', (from, to) => supabase.from('수주').select('id, 공사번호, 지중no, 공사명, 수주금액_공급가, 준공액_공급가').order('id', { ascending: false }).range(from, to).returns<공사[]>()),
      load자재외주(supabase),
    ])
    자료 = { 계산서들, 업로드들, 배정들, 규칙들, 공사들, 자재외주행들: 자재외주.행 }
  } catch (e) {
    // 조회 실패를 빈 목록으로 바꾸지 않는다. '매입 0원'과 구분돼야 한다.
    console.error('[admin/purchases]', e)
  }
  const { year, month } = partsKST()

  return (
    <div className="p-4 md:p-6">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-gray-900">매입 계산서</h1>
        <p className="text-sm text-gray-400 mt-0.5">홈택스 매입 목록을 한 달에 한 번, 최근 3개월을 통째로 올립니다 · 관리자 전용</p>
      </div>
      {자료 ? (
        <PurchasesClient {...자료} 이번달={`${year}-${String(month).padStart(2, '0')}`} />
      ) : (
        <p className="max-w-xl rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          매입 계산서를 불러오지 못했습니다. 새로고침해 주세요. (계속되면 DB에 표와 함수가 만들어졌는지 확인)
        </p>
      )}
    </div>
  )
}
