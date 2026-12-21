'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loader2, CheckCircle2, AlertCircle, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatKRW } from '@/lib/format'
import type { 공사이력행 } from '../_types'
import { HistoryEditSheet, type 이력레코드 } from './이력수정Sheet'
import { 준공Badge } from './준공Badge'
import { ConstructionCardAside, ConstructionCardSheet, useWideScreen } from './ConstructionCard'
import type { 퇴사판정대상 } from '../../_lib/퇴사'

type Props = { date_from: string; date_to: string; 공무담당자목록: 퇴사판정대상[] }

export function ProgressHistoryTable({ date_from: initFrom, date_to: initTo, 공무담당자목록 }: Props) {
  const [dateFrom, setDateFrom] = useState(initFrom)
  const [dateTo, setDateTo]     = useState(initTo)
  const [rows, setRows]         = useState<공사이력행[]>([])
  // rows가 어느 날짜 범위의 것인지. loading은 이걸로 렌더 중 파생 —
  // effect의 동기 setLoading(true)가 만들던 틀린 프레임(새 날짜+이전 데이터+스피너 없음) 제거
  const [fetchedKey, setFetchedKey] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const [editRow, setEditRow]       = useState<공사이력행 | null>(null)
  const [editRecords, setEditRecords] = useState<이력레코드[]>([])
  const [editLoading, setEditLoading] = useState(false)
  const [toast, setToast]           = useState<{ ok: boolean; msg: string } | null>(null)
  // 공사이력카드: 행을 누르면 그 공사의 카드를 연다(같은 공사의 이력은 같은 카드). 이력 수정은 '수정' 버튼으로.
  const [card수주Id, setCard수주Id] = useState<number | null>(null)
  const wide = useWideScreen()

  const showToast = (ok: boolean, msg: string) => {
    setToast({ ok, msg })
    setTimeout(() => setToast(null), 3000)
  }

  const fetchData = useCallback(() => {
    const supabase = createClient()
    const query = supabase.from('공사이력')
      // ⚠️ 담당공무_id 필수: 아래 캐스트 때문에 tsc가 빠진 컬럼을 못 잡는다. 빼면 이력 수정 저장이 담당을 null로 지운다.
      // ⚠️ 준공일·준공액_공급가 필수(같은 이유): 빼면 undefined → 수정 시트의 % 기준이 에러 없이 수주금액으로 돌아간다(PR-D).
      .select('id, 작업일자, 성과금액, 수주_id, 담당공무_id, 수주!수주_id(지중no, 공사명, 수주금액_공급가, 보험료율, 하도전용율, 준공여부, 준공일, 준공액_공급가)')
      .gte('작업일자', dateFrom)
      .lte('작업일자', dateTo)
      .order('작업일자', { ascending: false })
    // setState는 DB 응답 콜백에서만 — 동기 setState 아님
    return (query as unknown as Promise<{ data: 공사이력행[] | null }>).then(({ data }) => {
      setRows(data ?? [])
      setFetchedKey(`${dateFrom}~${dateTo}`)
    })
  }, [dateFrom, dateTo])

  useEffect(() => { fetchData() }, [fetchData])

  const loading = fetchedKey !== `${dateFrom}~${dateTo}`
  // 같은 날짜로의 수동 재조회(조회 버튼·저장/삭제 후)도 스피너가 보이도록 키를 무효화하고 다시 가져온다
  const refetch = () => { setFetchedKey(null); fetchData() }

  const filteredRows = searchQuery.trim()
    ? rows.filter((r) => {
        const q = searchQuery.trim().toLowerCase()
        return (
          r.수주?.지중no?.toLowerCase().includes(q) ||
          r.수주?.공사명?.toLowerCase().includes(q)
        )
      })
    : rows

  const total = filteredRows.reduce((sum, r) => sum + (r.성과금액 ?? 0), 0)

  const openEdit = async (row: 공사이력행) => {
    setEditRow(row)
    setEditLoading(true)
    setEditRecords([])
    const supabase = createClient()
    const { data, error } = await supabase.from('공사이력')
      // ⚠️ 담당공무_id 필수: 아래 캐스트 때문에 tsc가 빠진 컬럼을 못 잡는다. 빼면 이력 수정 저장이 담당을 null로 지운다.
      .select('id, 작업일자, 성과금액, 담당공무_id')
      .eq('수주_id', row.수주_id) as { data: 이력레코드[] | null; error: unknown }
    setEditLoading(false)
    if (error) { showToast(false, '이력을 불러오지 못했습니다. 원 단위로만 수정할 수 있습니다.'); return }
    setEditRecords(data ?? [])
  }

  return (
    <>
      {/* 토스트 */}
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

      {/* 필터 바 */}
      <div className="bg-white rounded-xl shadow-sm px-4 py-3 mb-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-8 px-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          <span className="text-sm text-gray-400">~</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-8 px-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <Button size="sm" variant="outline" className="h-8" onClick={refetch} disabled={loading}>
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : '조회'}
        </Button>

        <div className="relative min-w-44 max-w-sm flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-gray-400 pointer-events-none" />
          <Input
            className="h-8 pl-8 text-sm"
            placeholder="지중No 또는 공사명으로 검색..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <span className="ml-auto text-sm text-gray-500 tabular-nums shrink-0">
          {filteredRows.length.toLocaleString('ko-KR')}건
        </span>
      </div>

      <div className={cn(wide && card수주Id != null && 'grid grid-cols-[minmax(0,1fr)_420px] gap-4 items-start')}>
      {/* 테이블 */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-gray-50/80 border-b border-gray-200">
              <th className="px-4 py-2.5 text-left text-xs text-gray-500 font-medium">공사명</th>
              <th className="px-4 py-2.5 text-left text-xs text-gray-500 font-medium w-28">작업일자</th>
              <th className="px-4 py-2.5 text-right text-xs text-gray-700 font-semibold w-36">성과금액</th>
              <th className="px-4 py-2.5 w-16"></th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-gray-400 text-sm">
                  {loading
                    ? '불러오는 중...'
                    : searchQuery
                      ? `"${searchQuery}"에 해당하는 이력이 없습니다.`
                      : '조회 결과가 없습니다.'}
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr key={row.id} className={cn(
                  'hover:bg-blue-50/50 border-b border-gray-100 last:border-b-0 transition-colors cursor-pointer',
                  card수주Id === row.수주_id && 'bg-blue-50/70',
                )} onClick={() => setCard수주Id(row.수주_id)}>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-sm text-gray-800">
                      {row.수주?.공사명}
                      {row.수주?.준공여부 && <준공Badge className="ml-2" />}
                    </p>
                    <p className="font-mono text-xs text-gray-400">{row.수주?.지중no}</p>
                  </td>
                  <td className="px-4 py-2.5 text-sm text-gray-600 tabular-nums">{row.작업일자}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-gray-800 tabular-nums">
                    {formatKRW(row.성과금액 ?? 0)}
                  </td>
                  <td className="px-4 py-2.5 text-center">
                    <button
                      type="button"
                      className="text-[#3d5af1] text-xs hover:underline"
                      onClick={(e) => { e.stopPropagation(); openEdit(row) }}
                    >
                      수정
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {filteredRows.length > 0 && (
            <tfoot>
              <tr className="bg-gray-50/80 border-t border-gray-200">
                <td colSpan={2} className="px-4 py-2.5 text-sm font-bold text-gray-600">
                  합계 ({filteredRows.length}건){searchQuery.trim() && rows.length !== filteredRows.length && <span className="font-normal text-gray-400 ml-1">/ 전체 {rows.length}건</span>}
                </td>
                <td className="px-4 py-2.5 text-right font-bold text-[#1e2d5a] tabular-nums">
                  {formatKRW(total)}
                </td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {wide && card수주Id != null && (
        <ConstructionCardAside 수주Id={card수주Id} onClose={() => setCard수주Id(null)} showToast={showToast} />
      )}
      </div>

      {/* 좁은 화면은 시트로 */}
      <ConstructionCardSheet 수주Id={wide ? null : card수주Id} onClose={() => setCard수주Id(null)} showToast={showToast} />

      {/* 수정 Sheet (공용 컴포넌트) */}
      <HistoryEditSheet
        open={editRow != null}
        onOpenChange={(open) => { if (!open) setEditRow(null) }}
        row={editRow}
        records={editRecords}
        loading={editLoading}
        공무담당자목록={공무담당자목록}
        onSaved={() => { setEditRow(null); refetch() }}
        onDeleted={() => { setEditRow(null); refetch() }}
        showToast={showToast}
      />
    </>
  )
}
