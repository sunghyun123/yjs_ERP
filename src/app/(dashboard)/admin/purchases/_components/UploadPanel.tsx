'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { 파싱결과 } from '@/lib/purchase-invoice/parse'
import { read매입파일 } from '@/lib/purchase-invoice/read-file'

const 원 = (n: number) => `${n.toLocaleString('ko-KR')}원`

export function UploadPanel({ 저장된승인번호 }: { 저장된승인번호: Set<string> }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [결과, set결과] = useState<파싱결과 | null>(null)
  const [시작, set시작] = useState('')
  const [끝, set끝] = useState('')
  const [saving, setSaving] = useState(false)
  const [알림, set알림] = useState<{ ok: boolean; msg: string } | null>(null)

  const handleFile = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    if (!file) return
    set알림(null)
    const r = await read매입파일(file)
    input.value = '' // 같은 파일을 고쳐서 다시 골라도 change가 나가게
    set결과(r)
    if (r.ok) { set시작(r.첫날); set끝(r.끝날) }
  }

  const 새것 = 결과?.ok ? 결과.계산서.filter((r) => !저장된승인번호.has(r.승인번호)) : []
  const 기간오류 = 결과?.ok && (!시작 || !끝 || 시작 > 결과.첫날 || 끝 < 결과.끝날)

  const handleSave = async () => {
    if (!결과?.ok) return
    setSaving(true)
    const { data, error } = await supabase.rpc('매입계산서_올리기', {
      p_계산서들: 결과.계산서, p_기간시작: 시작, p_기간끝: 끝,
    })
    setSaving(false)
    if (error) { set알림({ ok: false, msg: `저장하지 못했습니다. 아무것도 저장되지 않았습니다. (${error.message})` }); return }
    // 건수는 화면이 센 값이 아니라 DB가 실제로 넣은 값을 보여준다.
    const { 신규 } = data as { 신규: number }
    set알림({ ok: true, msg: `저장했습니다. 새 계산서 ${신규}건.` })
    set결과(null)
    router.refresh()
  }

  return (
    <section className="rounded-xl bg-white p-5 shadow-sm">
      <label htmlFor="hometax-file" className="block text-sm font-medium text-gray-700">홈택스 매입 전자세금계산서 목록 (엑셀)</label>
      <input
        id="hometax-file" type="file" accept=".xls,.xlsx" disabled={saving}
        onChange={(e) => handleFile(e.currentTarget)}
        className="mt-2 block text-sm text-gray-600 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-sm file:text-blue-700"
      />

      {결과 && !결과.ok && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          <p className="font-medium">이 파일은 저장할 수 없습니다.</p>
          <ul className="mt-1 list-disc pl-5">
            {결과.오류.slice(0, 5).map((m) => <li key={m}>{m}</li>)}
          </ul>
          {결과.오류.length > 5 && <p className="mt-1">외 {결과.오류.length - 5}건</p>}
        </div>
      )}

      {결과?.ok && (
        <div className="mt-4 space-y-3 text-sm">
          <p className="text-gray-700">
            전체 {결과.계산서.length}건 · {원(결과.공급가액합)} (공급가액) — 새 계산서{' '}
            <b>{새것.length}건 · {원(새것.reduce((s, r) => s + r.공급가액, 0))}</b>, 이미 있음 {결과.계산서.length - 새것.length}건
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-gray-600">홈택스에서 조회한 기간</span>
            <Input type="date" max="9999-12-31" aria-label="조회 시작일" className="h-9 w-40" value={시작} onChange={(e) => set시작(e.target.value)} />
            <span>~</span>
            <Input type="date" max="9999-12-31" aria-label="조회 종료일" className="h-9 w-40" value={끝} onChange={(e) => set끝(e.target.value)} />
            <Button size="sm" onClick={handleSave} disabled={saving || !!기간오류}>{saving ? '저장 중...' : '저장'}</Button>
          </div>
          <p className={기간오류 ? 'text-xs text-red-600' : 'text-xs text-gray-400'}>
            {기간오류
              ? `기간은 파일의 첫 계산서(${결과.첫날})부터 마지막 계산서(${결과.끝날})까지를 포함해야 합니다.`
              : '홈택스에서 고른 기간과 다르면 고쳐 주세요. 이 기간으로 달이 다 채워졌는지 판단합니다.'}
          </p>
        </div>
      )}

      {알림 && <p role="status" className={알림.ok ? 'mt-3 text-sm text-green-600' : 'mt-3 text-sm text-red-600'}>{알림.msg}</p>}
    </section>
  )
}
