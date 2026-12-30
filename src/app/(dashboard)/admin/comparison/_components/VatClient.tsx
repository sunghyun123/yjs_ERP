'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { DateField } from '@/components/ui/date-field'
import { Input } from '@/components/ui/input'
import { 금액쓰기, 금액읽기 } from '@/lib/purchase-invoice/assignment'
import { 고를기간, 고칠부가세, 금액칸들, 매입계, 부가세검사, 칸이름, type 부가세입력 } from '@/lib/profit-comparison/부가세검사'
import type { 부가세_자료Row } from '@/types/database'

const 빈입력: 부가세입력 = { 기간: '', 조회일: '', 매출: '', 매입_세금계산서: '', 매입_계산서: '', 매입_카드: '', 매입_현금영수증: '' }
const 기글 = (연도: number | string, 기: number | string) => `${연도}년 ${기}기 (${Number(기) === 1 ? '1~6월' : '7~12월'})`

export function VatClient({ 자료들, 오늘 }: { 자료들: 부가세_자료Row[]; 오늘: string }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [입력, set입력] = useState<부가세입력>(빈입력)
  const [고치는줄, set고치는줄] = useState<부가세_자료Row | null>(null)
  const [저장중, set저장중] = useState(false)
  const [알림, set알림] = useState<{ ok: boolean; msg: string } | null>(null)

  const 바꾸기 = (값: Partial<부가세입력>) => set입력((prev) => ({ ...prev, ...값 }))
  const 비우기 = () => { set입력(빈입력); set고치는줄(null) }

  // 권한이 없으면 오류 없이 0행이 온다. 바뀐 행을 돌려받아 확인한다.
  const 마무리 = (r: { data: { id: number }[] | null; error: { message: string; code?: string } | null }, 한일: string): boolean => {
    set저장중(false)
    if (r.error?.code === '23505') { set알림({ ok: false, msg: '이미 적은 기간입니다. 아래 목록에서 고쳐 주세요.' }); return false }
    if (r.error || !r.data?.length) { set알림({ ok: false, msg: `${한일}하지 못했습니다. (${r.error?.message ?? '권한이 없거나 이미 지운 기간'})` }); return false }
    set알림({ ok: true, msg: `${한일}했습니다.` })
    router.refresh()
    return true
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const 검사 = 부가세검사(입력, 오늘)
    if (!검사.ok) { set알림({ ok: false, msg: 검사.이유 }); return }
    set저장중(true); set알림(null)
    const r = 고치는줄 === null
      ? await supabase.from('부가세_자료').insert(검사.값).select('id')
      : await supabase.from('부가세_자료').update(검사.값).eq('id', 고치는줄.id).select('id')
    if (마무리(r, 고치는줄 === null ? '저장' : '수정')) 비우기()
  }

  const handleEdit = (r: 부가세_자료Row) => { set고치는줄(r); set알림(null); set입력(고칠부가세(r)) }

  const handleDelete = async (r: 부가세_자료Row) => {
    if (!window.confirm(`${기글(r.연도, r.기)} 부가세 자료를 지울까요?`)) return
    set저장중(true); set알림(null)
    if (마무리(await supabase.from('부가세_자료').delete().eq('id', r.id).select('id'), '삭제') && 고치는줄?.id === r.id) 비우기()
  }

  return (
    <div className="space-y-5">
      <form onSubmit={handleSave} className="rounded-xl bg-white p-5 shadow-sm">
        <h2 className="text-sm font-medium text-gray-900">{고치는줄 === null ? '부가세 자료 적기' : `${기글(고치는줄.연도, 고치는줄.기)} 부가세 자료 고치기`}</h2>
        <p className="mt-1 text-xs text-gray-500">
          홈택스 &lsquo;부가가치세 신고자료 통합조회&rsquo;를 <b className="font-medium">예정+확정</b>으로 조회해 공급가액을 그대로 옮깁니다. 갱신할 때는 아래 목록에서 고칩니다.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="block text-sm text-gray-700">기간
            <select className="mt-1 h-9 w-full rounded-md border border-gray-200 bg-white px-2 text-sm" value={입력.기간} disabled={저장중 || 고치는줄 !== null} onChange={(e) => 바꾸기({ 기간: e.target.value })}>
              <option value="">고르기</option>
              {고를기간(오늘).map((k) => { const [연도, 기] = k.split('-'); return <option key={k} value={k}>{기글(연도, 기)}</option> })}
            </select>
          </label>
          <label className="block text-sm text-gray-700">홈택스에서 조회한 날
            <DateField max={오늘} wrapperClassName="mt-1" className="h-9" value={입력.조회일} disabled={저장중} onChange={(e) => 바꾸기({ 조회일: e.target.value })} />
          </label>
          {금액칸들.map((칸) => (
            <label key={칸} className="block text-sm text-gray-700">{칸이름[칸]} (원)
              <Input
                inputMode="numeric" className="mt-1 h-9 text-right tabular-nums" value={입력[칸]} disabled={저장중}
                onChange={(e) => 바꾸기({ [칸]: e.target.value })}
                onBlur={() => { const n = 금액읽기(입력[칸]); if (n !== null) 바꾸기({ [칸]: 금액쓰기(n) }) }}
              />
              {칸 === '매출' && <span className="mt-1 block text-xs text-gray-500">전자세금계산서 공급가액. 전자계산서 매출이 있으면 더합니다.</span>}
            </label>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-end gap-2">
          {알림 && <p role="status" className={알림.ok ? 'mr-auto text-sm text-green-600' : 'mr-auto text-sm text-red-600'}>{알림.msg}</p>}
          {고치는줄 !== null && <Button type="button" variant="outline" size="sm" disabled={저장중} onClick={() => { 비우기(); set알림(null) }}>취소</Button>}
          <Button type="submit" size="sm" disabled={저장중}>{저장중 ? '저장 중...' : '저장'}</Button>
        </div>
      </form>

      <section className="rounded-xl bg-white p-5 shadow-sm">
        {자료들.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-400">아직 적은 부가세 자료가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <p className="mb-1 text-right text-xs text-gray-500">단위: 원 · 부가세 제외</p>
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-gray-500">
                  <th className="py-2 pr-3 font-medium">기간</th>
                  <th className="py-2 pr-3 text-right font-medium">매출</th>
                  <th className="py-2 pr-3 text-right font-medium">매입 합계</th>
                  <th className="py-2 pr-3 font-medium">조회한 날</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {자료들.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100">
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-900">{기글(r.연도, r.기)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{금액쓰기(r.매출)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{금액쓰기(매입계(r))}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-500">{r.조회일}</td>
                    <td className="whitespace-nowrap py-2 text-right">
                      <Button type="button" variant="ghost" size="sm" disabled={저장중} onClick={() => handleEdit(r)}>고치기</Button>
                      <Button type="button" variant="ghost" size="sm" className="text-red-600" disabled={저장중} onClick={() => handleDelete(r)}>지우기</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
