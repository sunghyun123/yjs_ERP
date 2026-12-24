'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { 금액쓰기, 금액읽기 } from '@/lib/purchase-invoice/assignment'
import { 가리기 } from '@/lib/purchase-invoice/mask'
import type { 매입계산서Row } from '@/types/database'

interface Props {
  계산서들: 매입계산서Row[]
  onClose: () => void
  /** 저장한 지출이 보이도록 그 달로 옮긴다. */
  onSaved: (달: string) => void
}

export function ManualExpenseDialog({ 계산서들, onClose, onSaved }: Props) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [날짜, set날짜] = useState('')
  const [지급처, set지급처] = useState('')
  const [금액글, set금액글] = useState('')
  const [내용, set내용] = useState('')
  const [saving, setSaving] = useState(false)
  const [오류, set오류] = useState<string | null>(null)

  const 금액 = 금액읽기(금액글)
  const 채움 = !!날짜 && !!지급처.trim() && !!내용.trim() && 금액 !== null && 금액 > 0
  // 계산서가 이미 올라온 지출을 또 적으면 비용이 두 번 잡힌다. 부가세를 넣고 적는 경우까지 본다.
  const 겹침 = 금액 === null || !날짜 ? [] : 계산서들.filter((r) =>
    r.작성일자.slice(0, 7) === 날짜.slice(0, 7) && (r.공급가액 === 금액 || r.합계금액 === 금액))

  const handleSave = async () => {
    if (!채움 || 금액 === null) return
    setSaving(true); set오류(null)
    const 품목명 = 가리기(내용.trim())
    const { data, error } = await supabase.from('매입계산서').insert({
      출처: '수기', 작성일자: 날짜, 상호: 지급처.trim(), 공급가액: 금액, 세액: 0, 합계금액: 금액, 종류: '수기',
      품목: [{ 품목명, 규격: '', 수량: '', 공급가액: 금액, 비고: '' }],
    }).select('id')
    setSaving(false)
    if (error || !data?.length) { set오류(`저장하지 못했습니다. (${error?.message ?? '권한 없음'})`); return }
    onSaved(날짜.slice(0, 7))
    router.refresh()
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>계산서 없는 지출 추가</DialogTitle>
          <DialogDescription>세금계산서를 받지 않고 지급한 돈만 적습니다. 저장한 뒤 목록에서 눌러 공사를 지정합니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm text-gray-700">날짜
            <Input type="date" max="9999-12-31" className="mt-1 h-9" value={날짜} disabled={saving} onChange={(e) => set날짜(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-700">지급처
            <Input className="mt-1 h-9" value={지급처} disabled={saving} onChange={(e) => set지급처(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-700">금액 (원)
            <Input inputMode="numeric" className="mt-1 h-9" value={금액글} disabled={saving} onChange={(e) => set금액글(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-700">내용
            <Input className="mt-1 h-9" value={내용} disabled={saving} onChange={(e) => set내용(e.target.value)} />
          </label>
        </div>
        {겹침.length > 0 && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-700">
            같은 달에 금액이 같은 자료가 있습니다: {겹침.slice(0, 3).map((r) => `${r.작성일자} ${r.상호} ${금액쓰기(r.공급가액)}원`).join(', ')}. 같은 지출이면 저장하지 마세요.
          </p>
        )}
        {오류 && <p role="alert" className="text-sm text-red-600">{오류}</p>}
        <div className="flex justify-end">
          <Button type="button" size="sm" disabled={saving || !채움} onClick={handleSave}>{saving ? '저장 중...' : '저장'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
