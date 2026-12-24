'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { 배분항목이름, 분류이름 } from '@/lib/purchase-invoice/assignment'
import type { 매입거래처_규칙Row, 매입배분항목 } from '@/types/database'

// 분류와 배분항목을 한 번에 고른다. 따로 고르면 '수량배분인데 항목이 없는' 중간 상태가 생긴다.
const 선택지 = [
  ...Object.entries(배분항목이름).map(([k, v]) => ({ 값: `수량배분:${k}`, 글: `${v} 수량대로 나눔` })),
  ...(['공용배분', '공통비', '투입실적포함'] as const).map((k) => ({ 값: `${k}:`, 글: 분류이름[k] })),
]
const 값으로 = (r: 매입거래처_규칙Row) => `${r.분류}:${r.배분항목 ?? ''}`

export function RulesTab({ 규칙들, 자동건수 }: { 규칙들: 매입거래처_규칙Row[]; 자동건수: Map<string, number> }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [저장중, set저장중] = useState<number | null>(null)
  const [알림, set알림] = useState<{ ok: boolean; msg: string } | null>(null)

  // 권한이 없으면 오류 없이 0행이 온다. 바뀐 행을 돌려받아 확인한다.
  const 마무리 = (r: { data: { id: number }[] | null; error: { message: string } | null }, 한일: '수정' | '삭제') => {
    set저장중(null)
    if (r.error || !r.data?.length) { set알림({ ok: false, msg: `${한일}하지 못했습니다. (${r.error?.message ?? '권한 없음'})` }); return }
    set알림({ ok: true, msg: `${한일}했습니다. 확정하지 않은 과거 계산서에도 바로 반영됩니다.` })
    router.refresh()
  }

  const handleChange = async (r: 매입거래처_규칙Row, 값: string) => {
    const [분류, 배분항목] = 값.split(':')
    set저장중(r.id); set알림(null)
    마무리(await supabase.from('매입거래처_규칙')
      .update({ 분류: 분류 as 매입거래처_규칙Row['분류'], 배분항목: (배분항목 || null) as 매입배분항목 | null })
      .eq('id', r.id).select('id'), '수정')
  }

  const handleDelete = async (r: 매입거래처_규칙Row) => {
    if (!window.confirm(`'${r.상호}' 규칙을 지울까요? 자동으로 분류되던 계산서가 다시 '미확인'이 됩니다.`)) return
    set저장중(r.id); set알림(null)
    마무리(await supabase.from('매입거래처_규칙').delete().eq('id', r.id).select('id'), '삭제')
  }

  return (
    <section className="rounded-xl bg-white p-5 shadow-sm">
      <p className="text-xs text-gray-500">규칙은 계산서를 지정할 때 &lsquo;이 거래처는 앞으로도 이렇게&rsquo;를 체크하면 생깁니다. 직접 확정한 계산서는 규칙을 고쳐도 바뀌지 않습니다.</p>
      {알림 && <p role="status" className={알림.ok ? 'mt-3 text-sm text-green-600' : 'mt-3 text-sm text-red-600'}>{알림.msg}</p>}
      {규칙들.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-400">아직 규칙이 없습니다.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-gray-500">
                <th className="py-2 pr-3 font-medium">거래처</th>
                <th className="py-2 pr-3 font-medium">분류</th>
                <th className="py-2 pr-3 text-right font-medium">자동으로 분류된 계산서</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {규칙들.map((r) => (
                <tr key={r.id} className="border-b border-gray-100">
                  <td className="py-2 pr-3 text-gray-900">{r.상호}</td>
                  <td className="py-2 pr-3">
                    <select
                      aria-label={`${r.상호} 분류`} className="h-9 rounded-md border border-gray-200 bg-white px-2 text-sm"
                      value={값으로(r)} disabled={저장중 !== null} onChange={(e) => handleChange(r, e.target.value)}
                    >
                      {선택지.map((o) => <option key={o.값} value={o.값}>{o.글}</option>)}
                    </select>
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums text-gray-600">{자동건수.get(r.공급자번호) ?? 0}건</td>
                  <td className="py-2 text-right">
                    <Button type="button" variant="ghost" size="sm" className="text-red-600" disabled={저장중 !== null} onClick={() => handleDelete(r)}>지우기</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
