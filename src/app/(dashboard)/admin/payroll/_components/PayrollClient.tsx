'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { 금액쓰기, 금액읽기 } from '@/lib/purchase-invoice/assignment'
import { 급여검사, 다음달, type 급여입력 } from '@/lib/project-profit/payroll'
import type { 월급여Row } from '@/types/database'

const 빈입력: 급여입력 = { 달: '', 총액글: '', 인원글: '', 메모: '' }
const 월글 = (달: string) => `${달.slice(0, 4)}년 ${Number(달.slice(5, 7))}월`

export function PayrollClient({ 급여들, 이번달 }: { 급여들: 월급여Row[]; 이번달: string }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [입력, set입력] = useState<급여입력>(빈입력)
  const [고치는id, set고치는id] = useState<number | null>(null)
  const [저장중, set저장중] = useState(false)
  const [알림, set알림] = useState<{ ok: boolean; msg: string } | null>(null)

  const 바꾸기 = (값: Partial<급여입력>) => set입력((prev) => ({ ...prev, ...값 }))
  const 비우기 = () => { set입력(빈입력); set고치는id(null) }

  // 권한이 없으면 오류 없이 0행이 온다. 바뀐 행을 돌려받아 확인한다.
  const 마무리 = (r: { data: { id: number }[] | null; error: { message: string; code?: string } | null }, 한일: string): boolean => {
    set저장중(false)
    if (r.error?.code === '23505') { set알림({ ok: false, msg: '이미 적은 달입니다. 아래 목록에서 고쳐 주세요.' }); return false }
    if (r.error || !r.data?.length) { set알림({ ok: false, msg: `${한일}하지 못했습니다. (${r.error?.message ?? '권한 없음'})` }); return false }
    set알림({ ok: true, msg: `${한일}했습니다.` })
    router.refresh()
    return true
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const 검사 = 급여검사(입력, 이번달)
    if (!검사.ok) { set알림({ ok: false, msg: 검사.이유 }); return }
    set저장중(true); set알림(null)
    const r = 고치는id === null
      ? await supabase.from('월급여').insert(검사.값).select('id')
      : await supabase.from('월급여').update(검사.값).eq('id', 고치는id).select('id')
    if (마무리(r, 고치는id === null ? '저장' : '수정')) 비우기()
  }

  const handleEdit = (r: 월급여Row) => {
    set고치는id(r.id); set알림(null)
    set입력({ 달: r.근무월.slice(0, 7), 총액글: 금액쓰기(r.급여총액), 인원글: String(r.급여인원), 메모: r.메모 })
  }

  const handleDelete = async (r: 월급여Row) => {
    if (!window.confirm(`${월글(r.근무월)} 급여를 지울까요?`)) return
    set저장중(true); set알림(null)
    if (마무리(await supabase.from('월급여').delete().eq('id', r.id).select('id'), '삭제') && 고치는id === r.id) 비우기()
  }

  return (
    <div className="max-w-3xl space-y-5">
      <form onSubmit={handleSave} className="rounded-xl bg-white p-5 shadow-sm">
        <h2 className="text-sm font-medium text-gray-900">{고치는id === null ? '급여 적기' : `${월글(입력.달 || 이번달)} 급여 고치기`}</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="block text-sm text-gray-700">근무한 달
            <Input type="month" max={이번달} className="mt-1 h-9" value={입력.달} disabled={저장중} onChange={(e) => 바꾸기({ 달: e.target.value })} />
            <span className="mt-1 block text-xs text-gray-500">{입력.달 ? `${월글(다음달(입력.달))}에 지급한 금액을 적습니다.` : '다음 달에 지급한 금액을 적습니다.'}</span>
          </label>
          <label className="block text-sm text-gray-700">급여 총액 (원)
            <Input
              inputMode="numeric" className="mt-1 h-9 text-right tabular-nums" value={입력.총액글} disabled={저장중}
              onChange={(e) => 바꾸기({ 총액글: e.target.value })}
              onBlur={() => { const n = 금액읽기(입력.총액글); if (n !== null) 바꾸기({ 총액글: 금액쓰기(n) }) }}
            />
            <span className="mt-1 block text-xs text-gray-500">현장·사무실·임원 모두 더한 금액. 일용직은 빼고 적습니다.</span>
          </label>
          <label className="block text-sm text-gray-700">급여 인원 (명)
            <Input inputMode="numeric" className="mt-1 h-9 text-right tabular-nums" value={입력.인원글} disabled={저장중} onChange={(e) => 바꾸기({ 인원글: e.target.value })} />
            <span className="mt-1 block text-xs text-gray-500">위 총액에 들어간 사람 수.</span>
          </label>
          <label className="block text-sm text-gray-700">메모
            <Input className="mt-1 h-9" value={입력.메모} disabled={저장중} onChange={(e) => 바꾸기({ 메모: e.target.value })} />
            <span className="mt-1 block text-xs text-gray-500">개인별 급여나 이름은 적지 않습니다.</span>
          </label>
        </div>
        <div className="mt-4 flex items-center justify-end gap-2">
          {알림 && <p role="status" className={알림.ok ? 'mr-auto text-sm text-green-600' : 'mr-auto text-sm text-red-600'}>{알림.msg}</p>}
          {고치는id !== null && <Button type="button" variant="outline" size="sm" disabled={저장중} onClick={() => { 비우기(); set알림(null) }}>취소</Button>}
          <Button type="submit" size="sm" disabled={저장중}>{저장중 ? '저장 중...' : '저장'}</Button>
        </div>
      </form>

      <section className="rounded-xl bg-white p-5 shadow-sm">
        {급여들.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-400">아직 적은 급여가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-gray-500">
                  <th className="py-2 pr-3 font-medium">근무한 달</th>
                  <th className="py-2 pr-3 text-right font-medium">급여 총액</th>
                  <th className="py-2 pr-3 text-right font-medium">인원</th>
                  <th className="py-2 pr-3 font-medium">메모</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {급여들.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100">
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-900">{월글(r.근무월)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{금액쓰기(r.급여총액)}원</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{r.급여인원}명</td>
                    <td className="py-2 pr-3 text-gray-500">{r.메모}</td>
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
