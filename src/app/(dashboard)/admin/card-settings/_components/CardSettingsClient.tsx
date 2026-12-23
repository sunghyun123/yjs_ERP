'use client'

import { useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CheckCircle2, AlertCircle, X, ExternalLink } from 'lucide-react'
import { cn } from '@/lib/utils'
import { gem링크검사 } from '@/lib/construction-card/gem'
import type { 공사이력카드_설정Row } from '@/types/database'

export function CardSettingsClient({ initial }: { initial: 공사이력카드_설정Row }) {
  const [저장된링크, set저장된링크] = useState(initial.gem_링크)
  const [입력, set입력] = useState(initial.gem_링크 ?? '')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const supabase = useMemo(() => createClient(), [])

  const showToast = (ok: boolean, msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ ok, msg })
    toastTimerRef.current = setTimeout(() => setToast(null), 3000)
  }

  const handleSave = async () => {
    const r = gem링크검사(입력)
    if (!r.ok) { showToast(false, r.이유); return }
    setSaving(true)
    // .select('id'): 화이트리스트·관리자가 아니면 RLS가 행을 안 보여 줘 200 + [](0행)로 조용히 끝난다.
    // 돌려받은 행 수를 세야 그 침묵을 실패로 읽을 수 있다.
    const { data, error } = await supabase.from('공사이력카드_설정')
      .update({ gem_링크: r.값 }).eq('id', 1).select('id')
    setSaving(false)
    if (error || !data || data.length !== 1) { showToast(false, '저장에 실패했습니다.'); return }
    set저장된링크(r.값)
    set입력(r.값 ?? '')
    showToast(true, r.값 ? '저장되었습니다.' : '링크를 지웠습니다. 카드에서 버튼이 사라집니다.')
  }

  const 바뀜 = 입력.trim() !== (저장된링크 ?? '')

  return (
    <>
      {toast && (
        <div className={cn(
          'fixed top-4 right-4 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl',
          toast.ok ? 'bg-green-500' : 'bg-red-500',
        )}>
          {toast.ok ? <CheckCircle2 className="size-4 shrink-0" /> : <AlertCircle className="size-4 shrink-0" />}
          {toast.msg}
          <button type="button" onClick={() => setToast(null)} className="ml-1 opacity-70 hover:opacity-100">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <div className="max-w-xl rounded-xl bg-white p-5 shadow-sm">
        <label htmlFor="gem-link" className="block text-sm font-medium text-gray-700">제미나이 Gem 링크</label>
        <p className="mt-0.5 text-xs text-gray-400">카드 오른쪽 위 &lsquo;Gem 열기&rsquo; 버튼의 주소. 비워 두고 저장하면 버튼이 사라집니다.</p>
        <div className="mt-3 flex gap-2">
          <Input
            id="gem-link"
            className="h-9 text-sm"
            placeholder="https://gemini.google.com/gem/..."
            value={입력}
            onChange={(e) => set입력(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && 바뀜 && !saving) handleSave() }}
          />
          <Button size="sm" onClick={handleSave} disabled={saving || !바뀜} className="shrink-0">
            {saving ? '저장 중...' : '저장'}
          </Button>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          현재:{' '}
          {저장된링크 ? (
            <a href={저장된링크} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-blue-600 hover:underline">
              {저장된링크}<ExternalLink className="size-3 shrink-0" />
            </a>
          ) : (
            <span className="text-gray-400">등록 안 됨 (카드에 버튼 없음)</span>
          )}
        </p>
      </div>
    </>
  )
}
