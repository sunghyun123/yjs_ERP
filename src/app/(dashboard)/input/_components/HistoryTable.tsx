'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  createColumnHelper,
  type SortingState,
  type PaginationState,
} from '@tanstack/react-table'
import {
  Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DateField } from '@/components/ui/date-field'
import { Separator } from '@/components/ui/separator'
import {
  Loader2, Pencil, Trash2, X, Save,
  CheckCircle2, AlertCircle,
  ChevronLeft, ChevronRight, ChevronUp, ChevronDown, ChevronsUpDown,
  Search,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatKRW } from '@/lib/format'
import {
  calc합계,
  calc합계상세,
  calc투입금액상세,
  calc일반관리비상세,
  일반관리비율,
  get동적투입구분목록,
  계산서기준일,
  외주칸보임,
  legacyRowTo상세,
  merge상세목록,
  투입상세,
  상세목록ToLegacyUpdate,
  type 투입상세수량,
} from '@/app/(dashboard)/_lib/calc'
import { createClient } from '@/lib/supabase/client'
import type { 공사단가Row, 투입실적Update } from '@/types/database'
import type { 투입실적행 } from '../_types'
import {
  선택목록, 전체, 주야옵션, 준공옵션, 초기필터, 투입수량, 투입필터, 필터적용중, type 투입필터조건,
} from '../_lib/filters'

type 상세Map = Record<string, { 주간수량: number; 야간수량: number }>
type 편집값 = { 상세: 상세Map; 외주1: number; 외주2: number; 기타재료비: number }

function n(v: unknown): number {
  const num = Number(v)
  return Number.isFinite(num) ? num : 0
}

function to상세Map(rows: 투입상세수량[]): 상세Map {
  return Object.fromEntries(rows.map((row) => [
    row.투입구분,
    { 주간수량: n(row.주간수량), 야간수량: n(row.야간수량) },
  ]))
}

function to상세목록(map: 상세Map): 투입상세수량[] {
  return Object.entries(map).map(([투입구분, value]) => ({
    투입구분,
    주간수량: n(value.주간수량),
    야간수량: n(value.야간수량),
  }))
}

// 렌더와 무관한 순수 함수 — 재료(투입구분목록)를 인자로 받아 hooks deps에 넣을 필요가 없다
function getRow상세(투입구분목록: string[], row: 투입실적행): 투입상세수량[] {
  return merge상세목록(
    투입구분목록,
    row.투입실적상세?.length ? row.투입실적상세 : legacyRowTo상세(row),
  )
}

const ch = createColumnHelper<투입실적행>()

function SortIcon({ sorted }: { sorted: false | 'asc' | 'desc' }) {
  if (sorted === 'asc') return <ChevronUp className="size-3 shrink-0" />
  if (sorted === 'desc') return <ChevronDown className="size-3 shrink-0" />
  return <ChevronsUpDown className="size-3 shrink-0 opacity-40" />
}

export function HistoryTable({
  data: initialData,
  단가목록,
  date_from,
  date_to,
}: {
  data: 투입실적행[]
  단가목록: 공사단가Row[]
  date_from: string
  date_to: string
}) {
  const router = useRouter()
  const 투입구분목록 = useMemo(() => get동적투입구분목록(단가목록), [단가목록])

  const [data, setData] = useState<투입실적행[]>(initialData)
  const [필터, set필터] = useState<투입필터조건>(초기필터)
  const [selectedRow, setSelectedRow] = useState<투입실적행 | null>(null)
  const [editMode, setEditMode] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [편집, set편집] = useState<편집값 | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null)
  const [sorting, setSorting] = useState<SortingState>([{ id: '투입일', desc: true }])
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 })

  useEffect(() => {
    setData(initialData)
    setSelectedRow(null)
    setEditMode(false)
    setDeleteConfirm(false)
    set편집(null)
    setPagination((p) => ({ ...p, pageIndex: 0 }))
  }, [initialData])

  function showToast(ok: boolean, msg: string) {
    setToast({ ok, msg })
    setTimeout(() => setToast(null), 3000)
  }

  function 초기편집값(row: 투입실적행): 편집값 {
    return {
      상세: to상세Map(getRow상세(투입구분목록, row)),
      외주1: row.외주1,
      외주2: row.외주2,
      기타재료비: n(row.기타재료비),
    }
  }

  function openSheet(row: 투입실적행) {
    setSelectedRow(row)
    setEditMode(false)
    setDeleteConfirm(false)
    set편집(null)
  }

  function closeSheet() {
    setSelectedRow(null)
    setEditMode(false)
    setDeleteConfirm(false)
    set편집(null)
  }

  function navigate(df: string, dt: string) {
    const safe_dt = dt < df ? df : dt
    router.push(`/input?tab=history&date_from=${df}&date_to=${safe_dt}`)
  }

  // 날짜 칸은 칸을 벗어날 때(또는 Enter) 한 번만 조회한다. 글자마다 navigate하면
  // 서버 응답 전까지 controlled 칸이 옛 값으로 되돌아가 버벅이고, 방문 기록도 글자마다 쌓였다.
  function commitDate(e: React.FocusEvent<HTMLInputElement>, which: 'from' | 'to') {
    const v = e.currentTarget.value
    const current = which === 'from' ? date_from : date_to
    // 비웠거나 무효 날짜(DateField가 ""로 비움)면 조회하지 않고 지금 조회 중인 날짜로 되돌린다 — 표시=조회 범위 유지
    if (!v) { e.currentTarget.value = current; return }
    if (v === current) return
    if (which === 'from') navigate(v, date_to)
    else navigate(date_from, v)
  }

  // Enter = 칸 벗어나기와 같은 의미 → onBlur의 commitDate 한 곳에서만 조회
  function blurOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') e.currentTarget.blur()
  }

  function prevMonth() {
    const d = new Date(date_from + 'T12:00:00')
    d.setDate(1)
    d.setMonth(d.getMonth() - 1)
    const y = d.getFullYear()
    const mo = d.getMonth() + 1
    const df = `${y}-${String(mo).padStart(2, '0')}-01`
    const dt = `${y}-${String(mo).padStart(2, '0')}-${new Date(y, mo, 0).getDate()}`
    navigate(df, dt)
  }

  function nextMonth() {
    const d = new Date(date_from + 'T12:00:00')
    d.setDate(1)
    d.setMonth(d.getMonth() + 1)
    const y = d.getFullYear()
    const mo = d.getMonth() + 1
    const df = `${y}-${String(mo).padStart(2, '0')}-01`
    const dt = `${y}-${String(mo).padStart(2, '0')}-${new Date(y, mo, 0).getDate()}`
    navigate(df, dt)
  }

  // 어느 필터든 바뀌면 첫 쪽으로 — 뒤쪽에 머문 채 결과가 줄어 빈 화면이 되는 것을 막는다
  function 필터변경<K extends keyof 투입필터조건>(key: K, value: 투입필터조건[K]) {
    set필터((p) => ({ ...p, [key]: value }))
    setPagination((p) => ({ ...p, pageIndex: 0 }))
  }

  const filteredData = useMemo(() => 투입필터(data, 필터), [data, 필터])
  const 필터중 = 필터적용중(필터)
  const 드롭다운들 = useMemo(() => [
    ...(['공사구분', '원청사', '공사담당'] as const).map((축) => ({ 축, 옵션: 선택목록(data, 축, 필터[축]) })),
    { 축: '투입구분' as const, 옵션: [전체, ...투입구분목록] },
  ], [data, 필터, 투입구분목록])
  const 고른수량 = useMemo(() => 필터.투입구분 === 전체 ? null : filteredData.reduce((합, row) => {
    const q = 투입수량(투입상세(row), 필터.투입구분)
    return { 주간: 합.주간 + q.주간, 야간: 합.야간 + q.야간 }
  }, { 주간: 0, 야간: 0 }), [filteredData, 필터.투입구분])

  const 현재상세목록 = selectedRow
    ? editMode && 편집
      ? merge상세목록(투입구분목록, to상세목록(편집.상세))
      : getRow상세(투입구분목록, selectedRow)
    : []
  const 현재외주1 = editMode && 편집 ? 편집.외주1 : selectedRow?.외주1 ?? 0
  const 현재외주2 = editMode && 편집 ? 편집.외주2 : selectedRow?.외주2 ?? 0
  const 현재기타재료비 = editMode && 편집 ? 편집.기타재료비 : n(selectedRow?.기타재료비)
  const 현재사외금액 = {
    투입일: selectedRow?.투입일 ?? '',
    외주1: 현재외주1,
    외주2: 현재외주2,
    기타재료비: 현재기타재료비,
  }
  const 현재투입금액 = selectedRow
    ? calc투입금액상세(현재사외금액, 현재상세목록, 단가목록)
    : 0
  // 관리비는 사내 몫에만 붙으므로 투입금액×6%로 되돌려 계산하면 안 된다.
  const 현재일반관리비 = selectedRow
    ? calc일반관리비상세(selectedRow.투입일, 현재상세목록, 단가목록)
    : 0
  const 현재합계 = selectedRow
    ? calc합계상세(현재사외금액, 현재상세목록, 단가목록)
    : 0

  const columns = useMemo(() => [
    ch.accessor('투입일', {
      header: ({ column }) => (
        <button type="button" className="flex items-center gap-1 font-medium" onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}>
          날짜
          <SortIcon sorted={column.getIsSorted()} />
        </button>
      ),
      enableSorting: true,
      size: 100,
      cell: ({ getValue }) => <span className="font-mono text-xs text-slate-600 whitespace-nowrap">{getValue()}</span>,
    }),
    ch.accessor((row) => row.수주?.공사명 ?? '—', {
      id: '공사명',
      header: '공사',
      enableSorting: false,
      cell: ({ row: r }) => (
        <div className="min-w-0">
          <p className="font-medium text-sm text-gray-800">{r.original.수주?.공사명 ?? '—'}</p>
          <p className="font-mono text-xs text-gray-400">{r.original.수주?.지중no}</p>
        </div>
      ),
    }),
    ch.accessor((row) => calc투입금액상세(row, getRow상세(투입구분목록, row), 단가목록), {
      id: '투입금액',
      header: ({ column }) => (
        <button type="button" className="flex items-center justify-end gap-1 font-medium w-full" onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}>
          투입금액
          <SortIcon sorted={column.getIsSorted()} />
        </button>
      ),
      enableSorting: true,
      size: 130,
      cell: ({ getValue }) => <div className="text-right tabular-nums text-sm">{formatKRW(getValue())}</div>,
    }),
    ch.accessor((row) => calc합계(row, 단가목록), {
      id: '합계',
      header: ({ column }) => (
        <button type="button" className="flex items-center justify-end gap-1 font-medium w-full" onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}>
          합계
          <SortIcon sorted={column.getIsSorted()} />
        </button>
      ),
      enableSorting: true,
      size: 130,
      cell: ({ getValue }) => <div className="text-right tabular-nums text-sm font-medium">{formatKRW(getValue())}</div>,
    }),
  ], [단가목록, 투입구분목록])

  const table = useReactTable({
    data: filteredData,
    columns,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  })

  function set편집상세값(투입구분: string, key: '주간수량' | '야간수량', value: number) {
    set편집((prev) => prev ? {
      ...prev,
      상세: {
        ...prev.상세,
        [투입구분]: {
          주간수량: n(prev.상세[투입구분]?.주간수량),
          야간수량: n(prev.상세[투입구분]?.야간수량),
          [key]: n(value),
        },
      },
    } : prev)
  }

  async function replaceDetails(투입실적Id: number, rows: 투입상세수량[]) {
    const supabase = createClient()
     
    const { error: deleteError } = await supabase.from('투입실적상세').delete().eq('투입실적_id', 투입실적Id)
    if (deleteError) throw deleteError
    const payload = rows.map((row) => ({
      투입실적_id: 투입실적Id,
      투입구분: row.투입구분,
      주간수량: n(row.주간수량),
      야간수량: n(row.야간수량),
    }))
    if (payload.length === 0) return
     
    const { error: insertError } = await supabase.from('투입실적상세').insert(payload)
    if (insertError) throw insertError
  }

  async function handleSave() {
    if (!selectedRow || !편집) return
    setIsSaving(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const rows = merge상세목록(투입구분목록, to상세목록(편집.상세))
    const payload: 투입실적Update = {
      ...상세목록ToLegacyUpdate(rows),
      외주1: 편집.외주1,
      외주2: 편집.외주2,
      기타재료비: 편집.기타재료비,
      수정자: user?.id ?? null,
      수정일: new Date().toISOString(),
    }

    try {
       
      const { error } = await supabase.from('투입실적').update(payload).eq('id', selectedRow.id)
      if (error) throw error
      await replaceDetails(selectedRow.id, rows)
      const updated: 투입실적행 = {
        ...selectedRow,
        ...payload,
        투입실적상세: rows,
        수정일: new Date().toISOString(),
      }
      setData((prev) => prev.map((r) => r.id === selectedRow.id ? updated : r))
      setSelectedRow(updated)
      setEditMode(false)
      set편집(null)
      showToast(true, '저장되었습니다')
    } catch (error) {
      showToast(false, '저장 실패: ' + (error as { message: string }).message)
    } finally {
      setIsSaving(false)
    }
  }

  async function handleDelete() {
    if (!selectedRow) return
    setIsDeleting(true)
    const supabase = createClient()
     
    const { error } = await supabase.from('투입실적').delete().eq('id', selectedRow.id)
    setIsDeleting(false)
    if (error) {
      showToast(false, '삭제 실패: ' + (error as { message: string }).message)
      setDeleteConfirm(false)
      return
    }
    setData((prev) => prev.filter((r) => r.id !== selectedRow.id))
    closeSheet()
    showToast(true, '삭제되었습니다')
  }

  const 투입금액합계 = useMemo(
    () => filteredData.reduce((s, row) => s + calc투입금액상세(row, getRow상세(투입구분목록, row), 단가목록), 0),
    [filteredData, 단가목록, 투입구분목록],
  )
  const 합계합계 = useMemo(
    () => filteredData.reduce((s, row) => s + calc합계(row, 단가목록), 0),
    [filteredData, 단가목록],
  )

  const { pageIndex, pageSize } = pagination
  const total = filteredData.length
  const rangeStart = total === 0 ? 0 : pageIndex * pageSize + 1
  const rangeEnd = Math.min((pageIndex + 1) * pageSize, total)

  return (
    <>
      {toast && (
        <div className={cn('fixed top-4 right-4 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl', toast.ok ? 'bg-green-500' : 'bg-red-500')}>
          {toast.ok ? <CheckCircle2 className="size-4 shrink-0" /> : <AlertCircle className="size-4 shrink-0" />}
          {toast.msg}
          <button type="button" onClick={() => setToast(null)} className="ml-1 opacity-70 hover:opacity-100">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm px-4 py-3 mb-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="icon-sm" onClick={prevMonth} title="이전달">
          <ChevronLeft className="size-4" />
          <span className="sr-only">이전달</span>
        </Button>
        <div className="flex items-center gap-1.5">
          {/* uncontrolled(defaultValue)라 친 글자가 그대로 남는다. 원본은 주소(date_from/date_to) 하나 —
              이전달·다음달로 주소가 바뀌면 key가 바뀌어 칸이 새 값으로 다시 만들어진다(state 복사본 없음) */}
          <DateField key={`from-${date_from}`} defaultValue={date_from} onBlur={(e) => commitDate(e, 'from')} onKeyDown={blurOnEnter} className="h-8 px-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20" />
          <span className="text-sm text-gray-400">~</span>
          <DateField key={`to-${date_to}`} defaultValue={date_to} onBlur={(e) => commitDate(e, 'to')} onKeyDown={blurOnEnter} className="h-8 px-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20" />
        </div>
        <Button variant="outline" size="icon-sm" onClick={nextMonth} title="다음달">
          <ChevronRight className="size-4" />
          <span className="sr-only">다음달</span>
        </Button>
        <Button variant="outline" size="sm" className="h-8" onClick={() => navigate(`${date_from.slice(0, 4)}-01-01`, `${date_from.slice(0, 4)}-12-31`)}>
          {date_from.slice(0, 4)}년 전체
        </Button>
        <div className="relative min-w-44 max-w-sm flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-gray-400 pointer-events-none" />
          <Input
            className="h-8 pl-8 text-sm"
            placeholder="지중No 또는 공사명으로 검색..."
            value={필터.검색어}
            onChange={(e) => 필터변경('검색어', e.target.value)}
          />
        </div>
        <span className="ml-auto text-sm text-gray-500 tabular-nums shrink-0">
          {total.toLocaleString('ko-KR')}건
        </span>
        </div>

        {/* 아랫줄: 공사 조건과 투입 조건. 조회 기간 안에서 거른다 */}
        <div className="flex flex-wrap items-center gap-3">
          {드롭다운들.map(({ 축, 옵션 }) => (
            <Select key={축} value={필터[축]} onValueChange={(v) => 필터변경(축, v)}>
              <SelectTrigger className="h-8 w-36 text-sm" aria-label={축}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {옵션.map((v) => <SelectItem key={v} value={v}>{v === 전체 ? `${축} 전체` : v}</SelectItem>)}
              </SelectContent>
            </Select>
          ))}
          <div className="flex items-center rounded-lg border border-gray-200 divide-x divide-gray-200 overflow-hidden">
            {주야옵션.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={필터.주야 === v}
                className={cn('px-3 h-8 text-sm transition-colors whitespace-nowrap', 필터.주야 === v ? 'bg-[#1e2d5a] text-white font-medium' : 'bg-white text-gray-600 hover:bg-gray-50')}
                onClick={() => 필터변경('주야', v)}
              >
                {v === '전체' ? '주야 전체' : v}
              </button>
            ))}
          </div>
          <div className="flex items-center rounded-lg border border-gray-200 divide-x divide-gray-200 overflow-hidden">
            {준공옵션.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={필터.준공 === v}
                className={cn('px-3 h-8 text-sm transition-colors whitespace-nowrap', 필터.준공 === v ? 'bg-[#1e2d5a] text-white font-medium' : 'bg-white text-gray-600 hover:bg-gray-50')}
                onClick={() => 필터변경('준공', v)}
              >
                {v === '전체' ? '준공 전체' : v}
              </button>
            ))}
          </div>
          {필터중 && (
            <Button variant="ghost" size="sm" className="h-8 gap-1 text-gray-500" onClick={() => { set필터(초기필터); setPagination((p) => ({ ...p, pageIndex: 0 })) }}>
              <X className="size-3.5" />필터 지우기
            </Button>
          )}
        </div>
        {고른수량 && (
          <p className="text-xs text-gray-500 tabular-nums">
            {필터.투입구분} 수량 합계:{필터.주야 !== '야간' && ` 주간 ${고른수량.주간.toLocaleString('ko-KR')}`}{필터.주야 === '전체' && ' ·'}{필터.주야 !== '주간' && ` 야간 ${고른수량.야간.toLocaleString('ko-KR')}`}
          </p>
        )}
        {(필터.투입구분 !== 전체 || 필터.주야 !== '전체') && (
          <p className="text-xs text-gray-500">아래 금액은 해당 기록의 전체 금액입니다(고른 투입구분·주야만의 금액이 아님)</p>
        )}
      </div>

      {date_to >= 계산서기준일 && (
        <p className="mb-2 text-xs text-gray-500">2026년부터 투입금액과 합계는 인원·장비분입니다. 자재·외주는 매입 계산서에서 들어옵니다</p>
      )}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="bg-gray-50/80 hover:bg-gray-50/80 border-b border-gray-200">
                {hg.headers.map((header) => (
                  <TableHead key={header.id} className="h-9 px-3 text-xs">
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-32 text-center text-sm text-gray-400">
                  {필터중 && data.length > 0
                    ? '조건에 맞는 실적이 없습니다.'
                    : `${date_from === date_to ? date_from : `${date_from} ~ ${date_to}`} 투입실적이 없습니다.`}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className="cursor-pointer hover:bg-blue-50/50 border-b border-gray-100 transition-colors" onClick={() => openSheet(row.original)}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="px-3 py-2.5 text-sm">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
          {total > 0 && (
            <TableFooter>
              <TableRow className="bg-gray-50/80 hover:bg-gray-50/80 border-t border-gray-200">
                <TableCell colSpan={2} className="px-3 py-2.5 text-sm font-bold text-gray-600">
                  합계 ({total.toLocaleString('ko-KR')}건)
                  {필터중 && data.length !== total && (
                    <span className="font-normal text-gray-400 ml-1">/ 전체 {data.length.toLocaleString('ko-KR')}건</span>
                  )}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-right font-bold text-[#1e2d5a] tabular-nums">
                  {formatKRW(투입금액합계)}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-right font-bold text-[#1e2d5a] tabular-nums">
                  {formatKRW(합계합계)}
                </TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
          <p className="text-sm text-gray-500 tabular-nums">
            {total === 0 ? '결과 없음' : `${rangeStart}–${rangeEnd} / 총 ${total.toLocaleString('ko-KR')}건`}
          </p>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon-sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
              <ChevronLeft className="size-4" />
              <span className="sr-only">이전</span>
            </Button>
            <span className="min-w-[4rem] text-center text-sm text-gray-600 tabular-nums">
              {pageIndex + 1} / {table.getPageCount() || 1}
            </span>
            <Button variant="outline" size="icon-sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
              <ChevronRight className="size-4" />
              <span className="sr-only">다음</span>
            </Button>
          </div>
        </div>
      </div>

      <Sheet open={selectedRow !== null} onOpenChange={(open) => { if (!open) closeSheet() }}>
        <SheetContent side="right" className="flex flex-col p-0 sm:max-w-[520px]">
          <SheetHeader className="px-5 pt-5 pb-3 border-b border-gray-100 shrink-0">
            <div className="flex items-start gap-2 pr-8">
              <span className="font-mono text-xs text-gray-400 mt-0.5 shrink-0">{selectedRow?.수주?.지중no}</span>
              <SheetTitle className="text-base font-semibold text-left leading-snug">{selectedRow?.수주?.공사명}</SheetTitle>
            </div>
            <SheetDescription className="text-left">
              투입일: {selectedRow?.투입일}
              {editMode && <span className="ml-2 text-amber-600 font-medium text-xs">수정 중</span>}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto">
            {selectedRow && (
              <div className="px-5 py-4 space-y-5">
                <section>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="pb-1.5 text-left text-xs font-medium text-gray-500 w-32">투입구분</th>
                        <th className="pb-1.5 text-center text-xs font-semibold text-blue-600">주간</th>
                        <th className="pb-1.5 text-center text-xs font-semibold text-indigo-600">야간</th>
                      </tr>
                    </thead>
                    <tbody>
                      {투입구분목록.map((투입구분) => {
                        const row = editMode && 편집
                          ? 편집.상세[투입구분] ?? { 주간수량: 0, 야간수량: 0 }
                          : to상세Map(getRow상세(투입구분목록, selectedRow))[투입구분] ?? { 주간수량: 0, 야간수량: 0 }
                        const isEmpty = n(row.주간수량) === 0 && n(row.야간수량) === 0

                        return (
                          <tr key={투입구분} className={cn('border-b border-gray-50', isEmpty && !editMode && 'opacity-35')}>
                            <td className="py-1.5 text-gray-700 font-medium text-xs">{투입구분}</td>
                            <td className="py-1.5 text-center">
                              {editMode && 편집 ? (
                                <input type="number" step="0.01" min="0" max="99" value={row.주간수량} onChange={(e) => set편집상세값(투입구분, '주간수량', Number(e.target.value))} className="w-20 h-8 text-center rounded border border-gray-200 text-sm focus:border-blue-400 focus:outline-none" />
                              ) : (
                                <span className={cn('tabular-nums text-sm', row.주간수량 > 0 && 'font-semibold text-blue-700')}>{row.주간수량 || '—'}</span>
                              )}
                            </td>
                            <td className="py-1.5 text-center">
                              {editMode && 편집 ? (
                                <input type="number" step="0.01" min="0" max="99" value={row.야간수량} onChange={(e) => set편집상세값(투입구분, '야간수량', Number(e.target.value))} className="w-20 h-8 text-center rounded border border-gray-200 text-sm focus:border-indigo-400 focus:outline-none" />
                              ) : (
                                <span className={cn('tabular-nums text-sm', row.야간수량 > 0 && 'font-semibold text-indigo-700')}>{row.야간수량 || '—'}</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>

                  {(현재외주1 > 0 || 현재외주2 > 0 || 현재기타재료비 > 0 || (editMode && 외주칸보임(selectedRow.투입일, selectedRow))) && (
                    <div className="mt-3">
                      <p className="text-xs text-gray-400 font-medium mb-1.5">외주 · 기타 재료비 ({selectedRow.투입일 >= 계산서기준일 ? '아래 합계에 미포함' : '일반관리비 미포함'})</p>
                      <div className="grid grid-cols-2 gap-2">
                        {([
                          { key: '외주1', label: '외주1' },
                          { key: '외주2', label: '외주2' },
                          { key: '기타재료비', label: '기타 재료비' },
                        ] as const).map(({ key, label }) => (
                          <div key={key} className={key === '기타재료비' ? 'col-span-2' : undefined}>
                            <p className="text-xs text-gray-500 mb-0.5">{label}</p>
                            {editMode && 편집 ? (
                              <input type="number" min="0" step="1000" value={편집[key]} onChange={(e) => set편집((prev) => prev ? { ...prev, [key]: Number(e.target.value) || 0 } : prev)} className="w-full h-8 px-2 rounded border border-gray-200 text-sm text-right focus:border-blue-400 focus:outline-none" />
                            ) : (
                              <p className="text-sm tabular-nums">{formatKRW(n(selectedRow[key]))}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {selectedRow.투입일 >= 계산서기준일 && (
                    <p className="mt-3 text-xs text-gray-400">자재·외주는 매입 계산서에서 들어옵니다</p>
                  )}
                </section>

                <Separator />

                <section>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-400 mb-2">
                    금액 요약{editMode && ' (실시간)'}
                  </p>
                  <div className="rounded-xl p-4 text-white" style={{ backgroundColor: '#1e2d5a' }}>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="rounded-lg p-3 bg-white/10">
                        <p className="text-[10px] mb-1" style={{ color: '#a8b8e0' }}>투입금액</p>
                        <p className="text-xs font-bold tabular-nums">{formatKRW(현재투입금액)}</p>
                      </div>
                      <div className="rounded-lg p-3 bg-white/10">
                        <p className="text-[10px] mb-1" style={{ color: '#a8b8e0' }}>
                          일반관리비 ({Math.round(일반관리비율 * 100)}%)
                        </p>
                        <p className="text-xs font-bold tabular-nums">{formatKRW(현재일반관리비)}</p>
                      </div>
                      <div className="rounded-lg p-3 border border-white/25 bg-white/15">
                        <p className="text-[10px] mb-1 text-white/80">합계{selectedRow.투입일 >= 계산서기준일 && ' (인원·장비)'}</p>
                        <p className="text-xs font-bold tabular-nums">{formatKRW(현재합계)}</p>
                      </div>
                    </div>
                  </div>
                </section>

                {!editMode && (
                  <section>
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-400 mb-2">기록</p>
                    <dl className="space-y-1 text-sm">
                      <div className="flex gap-3">
                        <dt className="w-14 shrink-0 text-gray-400">생성일</dt>
                        <dd className="text-gray-700">{selectedRow.생성일?.slice(0, 10) ?? '—'}</dd>
                      </div>
                      <div className="flex gap-3">
                        <dt className="w-14 shrink-0 text-gray-400">수정일</dt>
                        <dd className="text-gray-700">{selectedRow.수정일?.slice(0, 10) ?? '—'}</dd>
                      </div>
                    </dl>
                  </section>
                )}

                {deleteConfirm && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-4 space-y-3">
                    <p className="text-sm font-semibold text-red-700">정말 삭제하시겠습니까?</p>
                    <p className="text-xs text-red-600">
                      {selectedRow.투입일} — {selectedRow.수주?.공사명}
                      <br />
                      삭제된 데이터는 복구할 수 없습니다.
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" className="bg-red-600 hover:bg-red-700 text-white gap-1.5" onClick={handleDelete} disabled={isDeleting}>
                        {isDeleting && <Loader2 className="size-3.5 animate-spin" />}
                        삭제 확인
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setDeleteConfirm(false)} disabled={isDeleting}>
                        취소
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {!deleteConfirm && (
            <div className="px-5 py-4 border-t border-gray-100 shrink-0">
              {editMode ? (
                <div className="flex gap-2">
                  <Button onClick={handleSave} disabled={isSaving} className="flex-1 gap-2 text-white" style={{ backgroundColor: '#1e2d5a' }}>
                    {isSaving ? <><Loader2 className="size-4 animate-spin" />저장 중...</> : <><Save className="size-4" />저장</>}
                  </Button>
                  <Button variant="outline" onClick={() => { setEditMode(false); set편집(null) }} className="gap-2">
                    <X className="size-4" />
                    취소
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="flex-1 gap-2"
                    onClick={() => {
                      if (!selectedRow) return
                      set편집(초기편집값(selectedRow))
                      setEditMode(true)
                    }}
                  >
                    <Pencil className="size-4" />
                    수정
                  </Button>
                  <Button variant="outline" className="gap-2 text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700" onClick={() => setDeleteConfirm(true)}>
                    <Trash2 className="size-4" />
                    삭제
                  </Button>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}
