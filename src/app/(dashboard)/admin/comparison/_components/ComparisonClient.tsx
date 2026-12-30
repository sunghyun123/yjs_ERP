'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { DateField } from '@/components/ui/date-field'
import { Input } from '@/components/ui/input'
import { 금액쓰기, 금액읽기 } from '@/lib/purchase-invoice/assignment'
import { 고칠입력, 비교자료검사, 천원글, 첫달, type 비교입력 } from '@/lib/profit-comparison/입력검사'
import type { 손익비교_자료Row } from '@/types/database'

const 빈입력: 비교입력 = { 달: '', 집계표매출글: '', 집계표비용글: '', 계산서매출글: '', 계산서기준일: '' }
const 월글 = (달: string) => `${달.slice(0, 4)}년 ${Number(달.slice(5, 7))}월`

export function ComparisonClient({ 자료들, 오늘 }: { 자료들: 손익비교_자료Row[]; 오늘: string }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [입력, set입력] = useState<비교입력>(빈입력)
  const [고치는줄, set고치는줄] = useState<손익비교_자료Row | null>(null)
  const [저장중, set저장중] = useState(false)
  const [알림, set알림] = useState<{ ok: boolean; msg: string } | null>(null)

  const 바꾸기 = (값: Partial<비교입력>) => set입력((prev) => ({ ...prev, ...값 }))
  const 비우기 = () => { set입력(빈입력); set고치는줄(null) }

  // 권한이 없으면 오류 없이 0행이 온다. 바뀐 행을 돌려받아 확인한다.
  const 마무리 = (r: { data: { id: number }[] | null; error: { message: string; code?: string } | null }, 한일: string): boolean => {
    set저장중(false)
    if (r.error?.code === '23505') { set알림({ ok: false, msg: '이미 적은 달입니다. 아래 목록에서 고쳐 주세요.' }); return false }
    if (r.error || !r.data?.length) { set알림({ ok: false, msg: `${한일}하지 못했습니다. (${r.error?.message ?? '권한이 없거나 이미 지운 달'})` }); return false }
    set알림({ ok: true, msg: `${한일}했습니다.` })
    router.refresh()
    return true
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const 검사 = 비교자료검사(입력, 오늘)
    if (!검사.ok) { set알림({ ok: false, msg: 검사.이유 }); return }
    set저장중(true); set알림(null)
    const r = 고치는줄 === null
      ? await supabase.from('손익비교_자료').insert(검사.값).select('id')
      : await supabase.from('손익비교_자료').update(검사.값).eq('id', 고치는줄.id).select('id')
    if (마무리(r, 고치는줄 === null ? '저장' : '수정')) 비우기()
  }

  const handleEdit = (r: 손익비교_자료Row) => { set고치는줄(r); set알림(null); set입력(고칠입력(r)) }

  const handleDelete = async (r: 손익비교_자료Row) => {
    if (!window.confirm(`${월글(r.달)} 자료를 지울까요? 집계표와 계산서가 함께 지워집니다.`)) return
    set저장중(true); set알림(null)
    if (마무리(await supabase.from('손익비교_자료').delete().eq('id', r.id).select('id'), '삭제') && 고치는줄?.id === r.id) 비우기()
  }

  const 금액칸 = (이름: '집계표매출글' | '집계표비용글' | '계산서매출글') => (
    <Input
      inputMode="numeric" className="mt-1 h-9 text-right tabular-nums" value={입력[이름]} disabled={저장중}
      onChange={(e) => 바꾸기({ [이름]: e.target.value })}
      onBlur={() => { const n = 금액읽기(입력[이름]); if (n !== null) 바꾸기({ [이름]: 금액쓰기(n) }) }}
    />
  )

  return (
    <div className="max-w-3xl space-y-5">
      <form onSubmit={handleSave} className="rounded-xl bg-white p-5 shadow-sm">
        <h2 className="text-sm font-medium text-gray-900">{고치는줄 === null ? '자료 적기' : `${월글(고치는줄.달)} 자료 고치기`}</h2>
        <p className="mt-1 text-xs text-gray-500">집계표만, 또는 계산서만 먼저 적어도 됩니다. 모르는 칸은 비워 두고, 그 달에 없었으면 0을 적습니다.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="block text-sm text-gray-700 md:col-span-2">달
            <Input type="month" min={첫달} max={오늘.slice(0, 7)} className="mt-1 h-9 md:w-1/2" value={입력.달} disabled={저장중} onChange={(e) => 바꾸기({ 달: e.target.value })} />
          </label>
          <label className="block text-sm text-gray-700">집계표 매출 (천원)
            {금액칸('집계표매출글')}
            <span className="mt-1 block text-xs text-gray-500">투입비 집계표에 적힌 숫자 그대로.</span>
          </label>
          <label className="block text-sm text-gray-700">집계표 비용 (천원)
            {금액칸('집계표비용글')}
            <span className="mt-1 block text-xs text-gray-500">그 달의 매입 계. 맨 아래 연간 계는 쓰지 않습니다.</span>
          </label>
          <label className="block text-sm text-gray-700">계산서 매출 (원)
            {금액칸('계산서매출글')}
            <span className="mt-1 block text-xs text-gray-500">홈택스 매출 계산서의 그 달 공급가액 합계. 부가세는 뺍니다.</span>
          </label>
          <label className="block text-sm text-gray-700">홈택스에서 조회한 끝날
            <DateField max={오늘} wrapperClassName="mt-1" className="h-9" value={입력.계산서기준일} disabled={저장중} onChange={(e) => 바꾸기({ 계산서기준일: e.target.value })} />
            <span className="mt-1 block text-xs text-gray-500">조회 기간의 마지막 날. 지난달 자료도 조회한 날짜 그대로 적습니다.</span>
          </label>
        </div>
        <div className="mt-4 flex items-center justify-end gap-2">
          {알림 && <p role="status" className={알림.ok ? 'mr-auto text-sm text-green-600' : 'mr-auto text-sm text-red-600'}>{알림.msg}</p>}
          {고치는줄 !== null && <Button type="button" variant="outline" size="sm" disabled={저장중} onClick={() => { 비우기(); set알림(null) }}>취소</Button>}
          <Button type="submit" size="sm" disabled={저장중}>{저장중 ? '저장 중...' : '저장'}</Button>
        </div>
      </form>

      <section className="rounded-xl bg-white p-5 shadow-sm">
        {자료들.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-400">아직 적은 자료가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <p className="mb-1 text-right text-xs text-gray-500">단위: 천원</p>
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-gray-500">
                  <th className="py-2 pr-3 font-medium">달</th>
                  <th className="py-2 pr-3 text-right font-medium">집계표 매출</th>
                  <th className="py-2 pr-3 text-right font-medium">집계표 비용</th>
                  <th className="py-2 pr-3 text-right font-medium">계산서 매출</th>
                  <th className="py-2 pr-3 font-medium">조회한 끝날</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {자료들.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100">
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-900">{월글(r.달)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{천원글(r.집계표_매출)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{천원글(r.집계표_비용)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{천원글(r.계산서_매출)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-500">{r.계산서_기준일 ?? '—'}</td>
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
