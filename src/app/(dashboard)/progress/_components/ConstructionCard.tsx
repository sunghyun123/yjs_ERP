'use client'

// 공사이력카드 (2026-12-21, 씽크와이즈 카드 → ERP). 같은 공사의 이력은 어느 행을 눌러도 같은 카드를 본다(수주 1건 = 카드 1장).
// 읽기 모드가 기본이다 — 사장님이 '한눈에 보는' 화면이 목적이라 입력칸이 늘어서 있으면 읽기 어렵다.
// 금액·공사시행은 수주·공사이력에서 읽는다(카드에 중복 저장하지 않음, lib/construction-card/card.ts 머리말).
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { FileUp, Loader2, Pencil, Save, X } from 'lucide-react'
import { calc하도적용금액 } from '../../orders/_lib/completion'
import {
  save카드, 저장실패메시지, 천원,
  type 카드글, type 수주담당, type 시공행,
} from '@/lib/construction-card/card'
import type { 공사이력카드Row } from '@/types/database'
import { 준공Badge } from './준공Badge'

type 수주정보 = 수주담당 & {
  id: number
  지중no: string
  공사명: string
  공사담당: string | null
  수주금액_공급가: number | null
  보험료율: number | null
  하도전용율: number | null
  준공여부: boolean
  준공액_공급가: number | null
}

type 카드자료 = {
  수주: 수주정보
  카드: 공사이력카드Row | null
  시공: 시공행[]
}

type 불러오기결과 = { ok: true; 자료: 카드자료 } | { ok: false; msg: string }

// 한국어 컬럼명 select는 postgrest-js 타입 파서가 못 읽어 unknown 경유 캐스트(레포 관례).
// ⚠️ 그래서 select에서 칸이 빠져도 tsc가 못 잡는다 — 감독자·수용가·수용가_연락처가 빠지면 undefined로 출발해
//    저장 비교에서 '바뀜'으로 보고 수주 칸을 null로 지운다. 칸을 빼지 말 것.
async function 불러오기(수주Id: number): Promise<불러오기결과> {
  const supabase = createClient()
  const [수주r, 카드r, 시공r] = await Promise.all([
    supabase.from('수주')
      .select('id, 지중no, 공사명, 공사담당, 수주금액_공급가, 보험료율, 하도전용율, 준공여부, 준공액_공급가, 감독자, 수용가, 수용가_연락처')
      .eq('id', 수주Id).maybeSingle(),
    supabase.from('공사이력카드').select('*').eq('수주_id', 수주Id).maybeSingle(),
    supabase.from('공사이력').select('id, 작업일자, 성과금액, 작업내용').eq('수주_id', 수주Id).order('작업일자'),
  ]) as unknown as [
    { data: 수주정보 | null; error: unknown },
    { data: 공사이력카드Row | null; error: unknown },
    { data: 시공행[] | null; error: unknown },
  ]
  if (수주r.error || 카드r.error || 시공r.error) {
    console.error('[공사이력카드 불러오기 실패]', { 수주Id, 수주: 수주r.error, 카드: 카드r.error, 시공: 시공r.error })
    return { ok: false, msg: '카드를 불러오지 못했습니다. 새로고침해 주세요.' }
  }
  if (!수주r.data) return { ok: false, msg: '공사를 찾을 수 없습니다.' }
  return { ok: true, 자료: { 수주: 수주r.data, 카드: 카드r.data, 시공: 시공r.data ?? [] } }
}

const 빈글: 카드글 = { 시공통보_접수일: null, 공사개요: null, 추가연락처: null, 진행사항: null, 향후계획: null }

function 글값(카드: 공사이력카드Row | null): 카드글 {
  if (!카드) return 빈글
  return {
    시공통보_접수일: 카드.시공통보_접수일, 공사개요: 카드.공사개요, 추가연락처: 카드.추가연락처,
    진행사항: 카드.진행사항, 향후계획: 카드.향후계획,
  }
}

function 담당값(s: 수주정보): 수주담당 {
  return { 감독자: s.감독자, 수용가: s.수용가, 수용가_연락처: s.수용가_연락처 }
}

/** 'YYYY-MM-DD' → 'YY.MM.DD' (옛 카드 표기). 문자열만 다룬다 — 타임존 창이 생길 자리가 없다. */
function 짧은날짜(d: string | null) {
  const m = d ? /^\d{2}(\d{2})-(\d{2})-(\d{2})/.exec(d) : null
  return m ? `${m[1]}.${m[2]}.${m[3]}` : '—'
}

function 수정시각(ts: string) {
  const d = new Date(ts)
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d)
}

function 섹션({ 제목, children }: { 제목: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-400">{제목}</p>
      {children}
    </section>
  )
}

function 글보기({ 값, 빈칸 = '(입력 없음)' }: { 값: string | null; 빈칸?: string }) {
  return 값
    ? <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">{값}</p>
    : <p className="text-sm text-gray-300">{빈칸}</p>
}

type 통보서응답 = {
  시공통보_접수일: string | null
  공사개요: string | null
  통보서_공사명: string | null
  통보서_공사번호: string | null
  error?: string
}

// 카드 본문 (호출부가 key={수주Id}로 감싼다 → 공사가 바뀌면 상태가 통째로 새로 시작한다)
// 이력버전: 옆 입력 폼이 공사이력을 저장·수정할 때마다 바뀌는 값. 바뀌면 카드를 다시 읽어 공사시행 목록을 맞춘다.
export function ConstructionCardBody({
  수주Id, showToast, 이력버전,
}: { 수주Id: number; showToast: (ok: boolean, msg: string) => void; 이력버전?: unknown }) {
  const [결과, set결과] = useState<불러오기결과 | null>(null)
  const [다시읽기, set다시읽기] = useState(0)

  // 수정을 시작한 순간의 카드·수주·공사시행. 편집 중에 이력버전 때문에 다시 읽어도 저장은 이 사본과 비교한다 —
  // 다시 읽은 수정일로 비교하면 그 사이 남이 고친 카드를 '충돌 없음'으로 보고 덮어쓴다(동시 수정 검사가 조용히 꺼짐).
  const [편집원본, set편집원본] = useState<카드자료 | null>(null)
  const 편집 = 편집원본 != null
  const [글, set글] = useState<카드글>(빈글)
  const [담당, set담당] = useState<수주담당>({ 감독자: null, 수용가: null, 수용가_연락처: null })
  const [작업내용, set작업내용] = useState<Record<number, string>>({})
  const [저장중, set저장중] = useState(false)

  const [읽는중, set읽는중] = useState(false)
  const [통보서, set통보서] = useState<통보서응답 | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    // setState는 응답 콜백에서만 — 동기 setState 아님
    불러오기(수주Id).then((r) => { if (alive) set결과(r) })
    return () => { alive = false }
  }, [수주Id, 다시읽기, 이력버전])

  if (결과 == null) {
    return <div className="flex items-center gap-2 text-sm text-gray-400 py-8 justify-center"><Loader2 className="size-4 animate-spin" />카드 불러오는 중...</div>
  }
  if (!결과.ok) return <p className="text-sm text-red-600 py-6">{결과.msg}</p>

  // 편집 중에는 수정을 시작한 순간의 사본을 그린다(입력칸과 저장 비교 대상이 어긋나지 않게)
  const { 수주, 카드, 시공 } = 편집원본 ?? 결과.자료
  const 영전사금액 = calc하도적용금액(수주.수주금액_공급가, 수주.보험료율, 수주.하도전용율)

  const 편집시작 = () => {
    set글(글값(카드))
    set담당(담당값(수주))
    set작업내용(Object.fromEntries(시공.map((r) => [r.id, r.작업내용 ?? ''])))
    set통보서(null)
    set편집원본(결과.자료)
  }

  const 저장 = async () => {
    set저장중(true)
    const r = await save카드(createClient(), {
      수주_id: 수주.id,
      원본카드: 카드 ? { 수정일: 카드.수정일 } : null,
      원본글: 글값(카드),
      새글: 글,
      원본담당: 담당값(수주),
      새담당: 담당,
      원본시공: 시공,
      새시공: 시공.map((s) => ({ id: s.id, 작업내용: 작업내용[s.id] ?? s.작업내용 })),
    })
    set저장중(false)
    if (!r.ok) { showToast(false, 저장실패메시지(r)); return }
    showToast(true, '카드를 저장했습니다.')
    set편집원본(null)
    set다시읽기((n) => n + 1)
  }

  const 통보서올리기 = async (file: File) => {
    set읽는중(true)
    try {
      const fd = new FormData()
      fd.set('수주_id', String(수주.id))
      fd.set('file', file)
      const res = await fetch('/api/construction-card/extract', { method: 'POST', body: fd })
      const body = (await res.json().catch(() => ({}))) as 통보서응답
      if (!res.ok) { showToast(false, body.error ?? '통보서를 읽지 못했습니다.'); return }
      if (!편집) 편집시작()
      // 빈 칸만 채운다. 이미 적힌 칸은 아래 '통보서 초안' 상자에서 덮어쓸지 고른다.
      set글((g) => ({
        ...g,
        시공통보_접수일: g.시공통보_접수일 ?? body.시공통보_접수일,
        공사개요: g.공사개요?.trim() ? g.공사개요 : body.공사개요,
      }))
      set통보서(body)
    } catch {
      showToast(false, '통보서를 올리지 못했습니다. 네트워크를 확인해 주세요.')
    } finally {
      set읽는중(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const 글칸 = (k: keyof 카드글) => ({
    value: 글[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set글((g) => ({ ...g, [k]: e.target.value })),
  })
  const 담당칸 = (k: keyof 수주담당) => ({
    value: 담당[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set담당((d) => ({ ...d, [k]: e.target.value })),
  })

  return (
    <div className="space-y-5">
      {/* 머리 */}
      <div>
        <p className="font-mono text-xs text-gray-400">{수주.지중no}</p>
        <p className="font-semibold text-gray-900 leading-snug">
          {수주.공사명}
          {수주.준공여부 && <준공Badge className="ml-2" />}
        </p>
        {수주.공사담당 && <p className="text-xs text-gray-500 mt-0.5">공사담당 {수주.공사담당}</p>}
      </div>

      <div className="flex gap-2">
        {편집 ? (
          <>
            <Button size="sm" className="h-8" onClick={저장} disabled={저장중}>
              {저장중 ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Save className="size-3.5 mr-1" />}저장
            </Button>
            <Button size="sm" variant="outline" className="h-8" onClick={() => set편집원본(null)} disabled={저장중}>
              <X className="size-3.5 mr-1" />취소
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" className="h-8" onClick={편집시작}>
            <Pencil className="size-3.5 mr-1" />수정
          </Button>
        )}
        <Button size="sm" variant="outline" className="h-8 ml-auto" onClick={() => fileRef.current?.click()} disabled={읽는중 || 저장중}>
          {읽는중 ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <FileUp className="size-3.5 mr-1" />}시공통보서로 채우기
        </Button>
        <input
          ref={fileRef} type="file" accept="application/pdf" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) 통보서올리기(f) }}
        />
      </div>

      {통보서 && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 space-y-1.5">
          <p className="font-semibold">시공통보서 초안 — 공사가 맞는지 확인한 뒤 저장하세요</p>
          <p>통보서 공사명: {통보서.통보서_공사명 ?? '읽지 못함'} {통보서.통보서_공사번호 && <span className="font-mono">({통보서.통보서_공사번호})</span>}</p>
          {통보서.공사개요 && 글.공사개요 !== 통보서.공사개요 && (
            <div className="space-y-1">
              <p className="text-blue-700">공사개요가 이미 적혀 있어 그대로 뒀습니다. 통보서 초안:</p>
              <p className="whitespace-pre-wrap bg-white/70 rounded p-2 text-gray-800">{통보서.공사개요}</p>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => set글((g) => ({ ...g, 공사개요: 통보서.공사개요 }))}>
                초안으로 바꾸기
              </Button>
            </div>
          )}
        </div>
      )}

      {/* 접수 */}
      <섹션 제목="접수">
        <dl className="grid grid-cols-[6.5rem_1fr] gap-y-1 text-sm">
          <dt className="text-gray-400">시공통보 접수</dt>
          <dd>
            {편집
              ? <Input type="date" className="h-8 text-sm w-44" {...글칸('시공통보_접수일')} />
              : <span className="text-gray-800">{짧은날짜(카드?.시공통보_접수일 ?? null)}</span>}
          </dd>
          <dt className="text-gray-400">공급가액</dt>
          <dd className="text-gray-800 tabular-nums">{천원(수주.수주금액_공급가)}</dd>
          <dt className="text-gray-400">영전사 금액</dt>
          <dd className="font-semibold text-gray-900 tabular-nums">{천원(영전사금액)}</dd>
          {수주.준공여부 && (
            <>
              <dt className="text-gray-400">준공액</dt>
              <dd className="text-gray-800 tabular-nums">{천원(수주.준공액_공급가)}</dd>
            </>
          )}
        </dl>
        <p className="text-[11px] text-gray-400 mt-1">공사개요</p>
        {편집
          ? <Textarea rows={4} placeholder={'관로포설: 150mm 파형관 2공 약 118m\n개폐기 설치: 3회로 1대 + 기초대'} {...글칸('공사개요')} />
          : <글보기 값={카드?.공사개요 ?? null} />}
      </섹션>

      {/* 담당자 연락처 — 감독자·수용가는 수주 칸을 그대로 고친다(결정 1). 2026-12-23 관리자 → 수용가(관리자 칸은 DB에만 남김) */}
      <섹션 제목="담당자 연락처">
        {편집 ? (
          <div className="space-y-2">
            <div className="grid grid-cols-[4.5rem_1fr] items-center gap-2 text-sm">
              <span className="text-gray-400">감독자</span><Input className="h-8 text-sm" {...담당칸('감독자')} />
              <span className="text-gray-400">수용가</span><Input className="h-8 text-sm" placeholder="(주)한빛물류 / 김00 과장" {...담당칸('수용가')} />
              <span className="text-gray-400">연락처</span><Input className="h-8 text-sm" placeholder="010-0000-0000" {...담당칸('수용가_연락처')} />
            </div>
            <Textarea rows={2} placeholder={'그 밖의 연락처 (자유 형식)\n예) 한전 안양지사 / 박00 대리 / 031-000-0000'} {...글칸('추가연락처')} />
          </div>
        ) : (
          <div className="space-y-1 text-sm">
            <p><span className="text-gray-400 mr-2">감독자</span>{수주.감독자 ?? <span className="text-gray-300">—</span>}</p>
            <p>
              <span className="text-gray-400 mr-2">수용가</span>
              {수주.수용가 ?? <span className="text-gray-300">—</span>}
              {수주.수용가_연락처 && <span className="ml-2 tabular-nums text-gray-600">{수주.수용가_연락처}</span>}
            </p>
            {카드?.추가연락처 && <p className="whitespace-pre-wrap text-gray-800 pt-1">{카드.추가연락처}</p>}
          </div>
        )}
      </섹션>

      <섹션 제목="진행사항">
        {편집
          ? <Textarea rows={4} placeholder={'26.12.21 현장 미팅 — 내용'} {...글칸('진행사항')} />
          : <글보기 값={카드?.진행사항 ?? null} />}
      </섹션>

      {/* 공사시행 = 공사이력 행. 날짜·금액은 이력 입력/수정에서, 작업내용만 여기서 고친다 */}
      <섹션 제목={`공사시행 (공사이력 ${시공.length}건)`}>
        {시공.length === 0 ? (
          <p className="text-sm text-gray-300">아직 공사이력이 없습니다.</p>
        ) : (
          <ul className="space-y-1">
            {시공.map((s) => (
              <li key={s.id} className="flex items-start gap-2 text-sm">
                <span className="w-16 shrink-0 tabular-nums text-gray-500 pt-1">{짧은날짜(s.작업일자)}</span>
                {편집 ? (
                  <Input
                    className="h-8 text-sm flex-1" placeholder="작업내용"
                    value={작업내용[s.id] ?? ''}
                    onChange={(e) => set작업내용((m) => ({ ...m, [s.id]: e.target.value }))}
                  />
                ) : (
                  <span className="flex-1 pt-1 text-gray-800">{s.작업내용 ?? <span className="text-gray-300">(작업내용 없음)</span>}</span>
                )}
                <span className="shrink-0 tabular-nums text-xs text-gray-400 pt-1.5">{천원(s.성과금액)}</span>
              </li>
            ))}
          </ul>
        )}
      </섹션>

      <섹션 제목="향후계획">
        {편집
          ? <Textarea rows={3} {...글칸('향후계획')} />
          : <글보기 값={카드?.향후계획 ?? null} />}
      </섹션>

      <p className="text-[11px] text-gray-400 border-t border-gray-100 pt-3">
        {카드 ? `마지막 수정 ${수정시각(카드.수정일)}${카드.수정자 ? ` · ${카드.수정자}` : ''}` : '아직 작성된 카드가 없습니다.'}
      </p>
    </div>
  )
}

/** 화면이 query 이상으로 넓은지. 넓으면 옆 고정 패널, 좁으면 시트로 띄운다. */
export function useWideScreen(query = '(min-width: 1024px)') {
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const update = () => setWide(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [query])
  return wide
}

/** 입력 폼 옆 고정 패널(넓은 화면). 선택한 공사를 따라가므로 닫기 버튼은 onClose를 줄 때만 보인다. */
export function ConstructionCardAside({
  수주Id, onClose, showToast, 이력버전,
}: { 수주Id: number; onClose?: () => void; showToast: (ok: boolean, msg: string) => void; 이력버전?: unknown }) {
  return (
    <aside className="bg-white rounded-xl shadow-sm p-5 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] overflow-y-auto">
      <div className="flex items-center mb-3">
        <p className="text-sm font-semibold text-gray-900">공사이력카드</p>
        {onClose && (
          <button type="button" onClick={onClose} className="ml-auto text-gray-400 hover:text-gray-700" aria-label="카드 닫기">
            <X className="size-4" />
          </button>
        )}
      </div>
      <ConstructionCardBody key={수주Id} 수주Id={수주Id} showToast={showToast} 이력버전={이력버전} />
    </aside>
  )
}

/** 시트(좁은 화면, 입력 탭) */
export function ConstructionCardSheet({
  수주Id, onClose, showToast, 이력버전,
}: { 수주Id: number | null; onClose: () => void; showToast: (ok: boolean, msg: string) => void; 이력버전?: unknown }) {
  return (
    <Sheet open={수주Id != null} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle>공사이력카드</SheetTitle>
          <SheetDescription className="sr-only">선택한 공사의 접수·연락처·진행사항·공사시행·향후계획</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          {수주Id != null && <ConstructionCardBody key={수주Id} 수주Id={수주Id} showToast={showToast} 이력버전={이력버전} />}
        </div>
      </SheetContent>
    </Sheet>
  )
}
