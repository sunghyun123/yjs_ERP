import { createClient } from '@/lib/supabase/server'
import type { 공사이력카드_설정Row } from '@/types/database'
import { CardSettingsClient } from './_components/CardSettingsClient'

export const metadata = { title: '공사이력카드 설정 | 영전사 ERP' }

export default async function Page() {
  const supabase = await createClient()
  const { data, error } = await supabase.from('공사이력카드_설정').select().eq('id', 1).maybeSingle()
  // 관리자 화면에서는 조회 실패를 숨기지 않는다(카드는 숨기지만 여기선 '미등록'과 구분돼야 고칠 수 있다).
  // 행이 없는 것(마이그레이션 미적용)도 실패로 본다 — 저장할 행이 없다.
  const 설정 = (data ?? null) as 공사이력카드_설정Row | null
  return (
    <div className="p-4 md:p-6">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-gray-900">공사이력카드 설정</h1>
        <p className="text-sm text-gray-400 mt-0.5">모든 공사이력카드에 공통으로 쓰는 설정</p>
      </div>
      {error || !설정 ? (
        <p className="max-w-xl rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          설정을 불러오지 못했습니다. 새로고침해 주세요. (계속되면 DB에 설정 표가 만들어졌는지 확인)
        </p>
      ) : (
        <CardSettingsClient initial={설정} />
      )}
    </div>
  )
}
