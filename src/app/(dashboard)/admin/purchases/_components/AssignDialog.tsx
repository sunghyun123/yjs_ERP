'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  공사바꾸기, 규칙가능, 규칙이면충분, 금액쓰기, 남은금액, 다음키, 배분항목이름, 배정을줄로, 분류바꾸기, 분류이름, 빈줄, 저장못하는이유, 저장용, 후보넣기, type 줄,
} from '@/lib/purchase-invoice/assignment'
import { 계산서글 } from '@/lib/purchase-invoice/suggest'
import type { 매입분류, 매입배분항목 } from '@/types/database'
import { SearchableSelect } from '../../../orders/_components/SearchableSelect'
import type { 판정된계산서 } from '@/lib/purchase-invoice/status'
import { 지정창경고, type 경고, type 의심기준 } from '@/lib/purchase-invoice/지정의심'
import { 공사표시, type 공사 } from './labels'

const 칸 = 'h-9 rounded-md border border-gray-200 bg-white px-2 text-sm'

interface Props {
  계산서: 판정된계산서
  공사들: 공사[]
  /** 고른 공사의 계산서 합계를 볼 때 쓴다(이 계산서 포함) */
  계산서들: 판정된계산서[]
  의심기준: 의심기준
  /** 이 거래처의 다른 계산서 중 규칙을 만들면 '자동'이 될 것의 수 */
  함께바뀔건수: number
  onClose: () => void
}

function 처음줄(r: 판정된계산서): 줄[] {
  if (r.배정들.length) return 배정을줄로(r.배정들)
  if (r.상태 === '자동' && r.규칙) return [{ ...빈줄(0, r.공급가액), 분류: r.규칙.분류, 배분항목: r.규칙.배분항목 }]
  return [빈줄(0, r.공급가액)]
}

export function AssignDialog({ 계산서: r, 공사들, 계산서들, 의심기준, 함께바뀔건수, onClose }: Props) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [줄들, set줄들] = useState<줄[]>(() => 처음줄(r))
  const [규칙으로, set규칙으로] = useState(false)
  const [saving, setSaving] = useState(false)
  const [오류, set오류] = useState<string | null>(null)

  const 공사맵 = useMemo(() => new Map(공사들.map((o) => [o.id, o])), [공사들])
  const 옵션 = useMemo(() => 공사들.map((o) => ({ id: o.id, 거래처명: 공사표시(o) })), [공사들])
  const 남음 = 남은금액(r.공급가액, 줄들)
  const 이유 = 저장못하는이유(r.공급가액, 줄들)
  const 경고들 = useMemo(() => 지정창경고(r, 줄들, 계산서들, 의심기준), [r, 줄들, 계산서들, 의심기준])
  const 규칙칸 = 규칙가능(r.공급자번호, 줄들)
  const 규칙만들기 = 규칙칸 && 규칙으로

  const 고치기 = (키: number, 바꿈: Partial<줄>) => set줄들((prev) => prev.map((z) => (z.키 === 키 ? { ...z, ...바꿈 } : z)))
  const 줄바꾸기 = (키: number, 바꾸기: (z: 줄) => 줄) => set줄들((prev) => prev.map((z) => (z.키 === 키 ? 바꾸기(z) : z)))

  const 끝내기 = () => { router.refresh(); onClose() }

  /** 빈 배열이면 저장된 배정을 지워 자동 판정으로 되돌린다. */
  const 배정저장 = async (배정들: ReturnType<typeof 저장용>) => {
    const { error } = await supabase.rpc('매입계산서_배정저장', { p_계산서_id: r.id, p_배정들: 배정들 })
    return error?.message ?? null
  }

  const handleSave = async () => {
    if (이유) return
    setSaving(true); set오류(null)
    const 배정들 = 저장용(줄들)
    if (규칙만들기 && r.공급자번호 && 배정들[0].분류 !== '공사') {
      const { data, error } = await supabase.from('매입거래처_규칙')
        .upsert({ 공급자번호: r.공급자번호, 상호: r.상호, 분류: 배정들[0].분류, 배분항목: 배정들[0].배분항목 }, { onConflict: '공급자번호' })
        .select('id')
      if (error || !data?.length) {
        setSaving(false); set오류(`저장하지 못했습니다. 아무것도 바뀌지 않았습니다. (${error?.message ?? '권한 없음'})`); return
      }
    }
    const 규칙으로충분 = 규칙만들기 && 규칙이면충분(r.후보들.length, 줄들)
    const 실패 = 규칙으로충분 && !r.배정들.length ? null : await 배정저장(규칙으로충분 ? [] : 배정들)
    setSaving(false)
    if (실패) {
      set오류(규칙만들기
        ? `거래처 규칙은 저장됐지만 이 계산서 지정은 저장하지 못했습니다. 다시 저장해 주세요. (${실패})`
        : `저장하지 못했습니다. 이전 지정이 그대로 남아 있습니다. (${실패})`)
      if (규칙만들기) router.refresh()
      return
    }
    끝내기()
  }

  const handleReset = async () => {
    setSaving(true); set오류(null)
    const 실패 = await 배정저장([])
    setSaving(false)
    if (실패) { set오류(`되돌리지 못했습니다. (${실패})`); return }
    끝내기()
  }

  const handleDelete = async () => {
    if (!window.confirm('이 지출을 지울까요? 지정한 공사도 함께 지워집니다.')) return
    setSaving(true); set오류(null)
    // 권한이 없으면 오류 없이 0행이 온다. 지워진 행을 돌려받아 확인한다.
    const { data, error } = await supabase.from('매입계산서').delete().eq('id', r.id).select('id')
    setSaving(false)
    if (error || !data?.length) { set오류(`지우지 못했습니다. (${error?.message ?? '권한 없음'})`); return }
    끝내기()
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
        // 공사 검색 중 Esc는 검색 목록만 닫는다. 창까지 닫히면 나눠 적은 금액이 사라진다.
        onEscapeKeyDown={(e) => { if (e.target instanceof Element && e.target.closest('[data-order-search]')) e.preventDefault() }}
      >
        <DialogHeader>
          <DialogTitle>{r.상호} · {금액쓰기(r.공급가액)}원</DialogTitle>
          <DialogDescription>{r.작성일자} · {계산서글(r.품목, r.비고) || '품목·비고 없음'}</DialogDescription>
        </DialogHeader>

        {r.후보들.length > 0 && (
          <div>
            <p className="text-xs text-gray-500">글에서 찾은 공사 (맞는지 확인하고 눌러 주세요)</p>
            <div className="mt-1.5 flex flex-col gap-1.5">
              {r.후보들.map((c) => (
                <button
                  key={c.수주_id} type="button" disabled={saving}
                  onClick={() => set줄들((prev) => 후보넣기(prev, c.수주_id, r.공급가액))}
                  className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-left text-sm hover:bg-amber-100"
                >
                  {공사표시(공사맵.get(c.수주_id))}
                  <span className="ml-2 text-xs text-amber-700">찾은 단어: {c.단어.join(', ')}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          {줄들.map((z) => (
            <div key={z.키} className="space-y-2 rounded-lg border border-gray-200 p-3">
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="분류" className={칸} value={z.분류} disabled={saving}
                  onChange={(e) => 줄바꾸기(z.키, (x) => 분류바꾸기(x, e.target.value as 매입분류))}
                >
                  {Object.entries(분류이름).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                {z.분류 === '수량배분' && (
                  <select
                    aria-label="나눌 수량" className={칸} value={z.배분항목 ?? ''} disabled={saving}
                    onChange={(e) => 고치기(z.키, { 배분항목: (e.target.value || null) as 매입배분항목 | null })}
                  >
                    <option value="">수량 고르기</option>
                    {Object.entries(배분항목이름).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                )}
                <Input
                  aria-label="금액" inputMode="numeric" className="h-9 w-36 text-right" value={z.금액} disabled={saving}
                  onChange={(e) => 고치기(z.키, { 금액: e.target.value })}
                />
                {줄들.length > 1 && (
                  <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => set줄들((prev) => prev.filter((x) => x.키 !== z.키))}>
                    줄 빼기
                  </Button>
                )}
              </div>
              {z.분류 === '공사' && (
                <div data-order-search>
                  <SearchableSelect options={옵션} value={z.수주_id} placeholder="공사번호나 공사명으로 검색..." onChange={(id) => 줄바꾸기(z.키, (x) => 공사바꾸기(x, id))} />
                </div>
              )}
              <Input
                aria-label="메모" className="h-9" placeholder="메모 (선택)" value={z.메모} disabled={saving}
                onChange={(e) => 고치기(z.키, { 메모: e.target.value })}
              />
              {z.분류 === '공사' && <p className="text-xs text-gray-400">확인한 내용을 적으면 &lsquo;지정 확인&rsquo; 목록에서 빠집니다. 공사를 바꾸면 메모는 비워집니다.</p>}
              <지정경고 경고={경고들.get(z.키)} />
            </div>
          ))}
          <div className="flex items-center justify-between">
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => set줄들((prev) => [...prev, 빈줄(다음키(prev), 남음 ?? 0)])}>
              줄 추가해서 나누기
            </Button>
            <span className={남음 === 0 ? 'text-sm text-gray-500' : 'text-sm font-medium text-red-600'}>
              남은 금액 {남음 === null ? '계산할 수 없음' : `${금액쓰기(남음)}원`}
            </span>
          </div>
        </div>

        {규칙칸 && (
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5" checked={규칙으로} disabled={saving} onChange={(e) => set규칙으로(e.target.checked)} />
            <span>
              이 거래처는 앞으로도 이렇게
              <span className="block text-xs text-gray-500">
                {함께바뀔건수 > 0 ? `아직 지정하지 않은 이 거래처의 다른 계산서 ${함께바뀔건수}건에도 바로 적용됩니다.` : '다음에 올리는 계산서부터 자동으로 분류됩니다.'}
              </span>
            </span>
          </label>
        )}

        {오류 && <p role="alert" className="text-sm text-red-600">{오류}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          {r.출처 === '수기' && <Button type="button" variant="ghost" size="sm" className="mr-auto text-red-600" disabled={saving} onClick={handleDelete}>지출 지우기</Button>}
          {r.배정들.length > 0 && <Button type="button" variant="outline" size="sm" disabled={saving} onClick={handleReset}>지정 취소</Button>}
          {이유 && <span className="text-xs text-gray-500">{이유}</span>}
          <Button type="button" size="sm" disabled={saving || !!이유} onClick={handleSave}>{saving ? '저장 중...' : '저장'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** 저장을 막지 않는다. 공사를 잘못 골랐을 때 가장 빨리 알아채는 자리다. */
function 지정경고({ 경고 }: { 경고: 경고 | undefined }) {
  if (!경고) return null
  return (
    <div role="status" className="space-y-0.5 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
      {경고.계약대비 !== null && <p>이 공사의 계산서 합계가 계약금액의 {경고.계약대비}%가 됩니다.</p>}
      {경고.계약없음 && <p>이 공사는 계약금액이 없어 계산서 합계와 비교하지 못합니다.</p>}
      {경고.이름없음 && <p>계산서 글에 이 공사 이름이 없습니다.</p>}
    </div>
  )
}
