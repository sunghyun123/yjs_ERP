'use client'

// 공사이력카드 (2026-12-21, 씽크와이즈 카드 → ERP). 같은 공사의 이력은 어느 행을 눌러도 같은 카드를 본다(수주 1건 = 카드 1장).
// 읽기 모드가 기본이다 — 사장님이 '한눈에 보는' 화면이 목적이라 입력칸이 늘어서 있으면 읽기 어렵다.
// 금액·공사시행은 수주·공사이력에서 읽는다(카드에 중복 저장하지 않음, lib/construction-card/card.ts 머리말).
import { Fragment, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Popover } from 'radix-ui'
import { ExternalLink, Loader2, Pencil, Save, X } from 'lucide-react'
import { calc하도적용금액 } from '../../orders/_lib/completion'
import type { 투입실적With상세 } from '../../_lib/calc'
import { load자재외주, 투입모으기 } from '../../_lib/투입모음'
import {
  save카드, 저장실패메시지, 정리,
  type 카드글, type 수주담당, type 시공행,
} from '@/lib/construction-card/card'
import { formatKRW, format천원, sum천원 } from '@/lib/format'
import { fetchAllRows } from '@/lib/supabase/fetch-all'
import { 이력별손익, type 손익칸, type 투입금액 } from '@/lib/construction-card/이력별손익'
import { 투입내역 } from '@/lib/construction-card/투입내역'
import type { 공사단가Row, 공사이력카드Row } from '@/types/database'
import { 준공Badge } from './준공Badge'
import { 보여줄Gem링크 } from '@/lib/construction-card/gem'
import { 줄나누기 } from '@/lib/construction-card/줄표시'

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
// ⚠️ 보기 모드는 빈 칸을 섹션째 숨긴다(PR-3). 그래서 카드 select를 `*`에서 좁히다 칸이 빠지면 에러 없이
//    그 섹션이 사라져 '아직 안 적음'과 화면이 같아진다 — 흔적이 없으니 `*`를 유지하거나 칸을 빼지 말 것.
async function 불러오기(수주Id: number): Promise<불러오기결과> {
  const supabase = createClient()
  const [수주r, 카드r, 시공r] = await Promise.all([
    supabase.from('수주')
      .select('id, 지중no, 공사명, 공사담당, 수주금액_공급가, 보험료율, 하도전용율, 준공여부, 준공액_공급가, 감독자, 수용가, 수용가_연락처')
      .eq('id', 수주Id).maybeSingle(),
    supabase.from('공사이력카드').select('*').eq('수주_id', 수주Id).maybeSingle(),
    supabase.from('공사이력').select('id, 작업일자, 성과금액, 작업내용').eq('수주_id', 수주Id)
      .eq('준공정산', false) // 매출손익(load성과재료)과 같은 행만 — 다르면 같은 공사의 손익이 화면마다 달라진다
      .order('작업일자', { ascending: false }).order('id', { ascending: false }), // 최근 이력이 위(사용자 요청 2026-12-28)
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

// 보기 모드 글(진행사항·향후계획·공사개요). 저장된 글은 그대로, 그릴 때만 줄나누기(lib/construction-card/줄표시.ts)로
// 항목(날짜 굵게)·하위(왼쪽 세로선, 깊이만큼 들여씀)·소제목을 나눈다. 빈 글은 호출부가 섹션째 숨긴다.
const 들여쓰기 = ['', 'ml-0', 'ml-3', 'ml-6', 'ml-9'] // 깊이 1~4 (5 이상은 4로 그림)
function 줄보기({ 값 }: { 값: string }) {
  return (
    <div className="text-sm text-gray-800 leading-relaxed">
      {줄나누기(값).map((줄, i) => {
        if (줄.종류 === '소제목') {
          return <p key={i} className={`text-xs font-semibold text-gray-500 ${i > 0 ? 'mt-3' : ''}`}>{줄.글}</p>
        }
        const 날짜 = 줄.날짜 && <span className="font-semibold tabular-nums text-gray-900 mr-1.5">{줄.날짜}</span>
        if (줄.종류 === '항목') {
          return <p key={i} className={`whitespace-pre-wrap ${i > 0 ? 'mt-2' : ''}`}>{날짜}{줄.글}</p>
        }
        return (
          <p key={i} className={`whitespace-pre-wrap border-l border-gray-200 pl-2 ${들여쓰기[Math.min(줄.깊이, 4)]}`}>
            {날짜}{줄.글}
          </p>
        )
      })}
    </div>
  )
}

// Gem 링크는 카드 본문과 따로 읽고 따로 실패한다 — 부가 기능이라, 이 조회가 실패해도 카드 전체가
// '불러오지 못했습니다'가 되면 안 된다. 실패·미등록·위험한 주소는 모두 null(버튼 숨김) — 사용자 결정(③):
// 대가로 '등록돼 있는데 조회가 실패한 것'과 '미등록'이 화면에서 같다(콘솔에만 흔적).
async function gem링크읽기(): Promise<string | null> {
  const { data, error } = await createClient().from('공사이력카드_설정').select('gem_링크').eq('id', 1).maybeSingle() as unknown as
    { data: { gem_링크: string | null } | null; error: unknown }
  if (error) { console.error('[공사이력카드 Gem 링크 조회 실패]', error); return null }
  return 보여줄Gem링크(data?.gem_링크)
}

type 투입기록 = 투입금액 & { 내역: string[] }
type 투입결과 = { ok: true; 목록: 투입기록[]; 자재외주: 투입기록[]; 자재외주원: number; 자재외주출처: '계산서' | '손 입력' } | { ok: false }

// 투입도 카드 본문과 따로 읽고 따로 실패한다. Gem 링크와 달리 실패를 화면에 적는다 —
// 0원이나 빈칸으로 두면 돈이 안 든 공사처럼 보여 이익이 커 보인다. 단가 0행도 전부 0원으로 계산되므로 실패로 본다.
// 전 기간을 읽는다(연도로 자르지 않음). 금액은 매출손익과 같은 투입모으기를 거친다.
// 자재·외주를 못 읽어도 전체를 실패로 본다. 빼고 보이면 이익이 커 보인다.
async function 투입읽기(수주Id: number): Promise<투입결과> {
  const supabase = createClient()
  try {
    const [투입행, 단가행, 자재외주] = await Promise.all([
      fetchAllRows('투입실적', (from, to) =>
        supabase.from('투입실적').select('*, 투입실적상세(투입구분, 주간수량, 야간수량)')
          .eq('수주_id', 수주Id).order('id').range(from, to)),
      fetchAllRows('공사단가', (from, to) => supabase.from('공사단가').select('*').order('id').range(from, to)),
      load자재외주(supabase),
    ])
    if (단가행.length === 0) throw new Error('공사단가가 0행입니다')
    const 행 = 자재외주.행.filter((r) => r.수주_id === 수주Id)
    const 단가목록 = 단가행 as unknown as 공사단가Row[]
    // 투입모으기는 어느 기록에서 온 금액인지 돌려주지 않는다 → 내역을 붙이려고 기록 하나씩 넣는다
    const 목록 = (투입행 as unknown as 투입실적With상세[]).flatMap((r) =>
      투입모으기({ 투입실적: [r], 단가목록, 자재외주: { 행: [] } })
        .map((t): 투입기록 => ({ 투입일: t.날짜, 금액: t.금액, 내역: 투입내역(r) })))
    const 자재외주기록 = 투입모으기({ 투입실적: [], 단가목록, 자재외주: { 행 } })
      .map((t): 투입기록 => ({ 투입일: t.날짜, 금액: t.금액, 내역: [] }))
    return {
      ok: true,
      목록,
      자재외주: 자재외주기록,
      자재외주원: 자재외주기록.reduce((s, r) => s + r.금액, 0),
      자재외주출처: 행[0]?.출처 === '손입력' ? '손 입력' : '계산서', // 공사마다 한쪽만 온다
    }
  } catch (error) {
    console.error('[공사이력카드 투입 조회 실패]', { 수주Id, error })
    return { ok: false }
  }
}

/**
 * 투입 금액을 누르면 뜨는 말풍선(2026-12-30). 그 금액을 이루는 기록을 날짜순으로 보인다.
 * 표는 천원이지만 여기는 원으로 적는다 — 천원으로 반올림하면 기록을 더한 값이 표의 금액과 어긋나 보인다.
 */
function 투입말풍선({ 제목, 기록, 안내, children }: { 제목: string; 기록: 투입기록[]; 안내: string; children: React.ReactNode }) {
  const 보일기록 = 기록.filter((r) => r.금액 !== 0 || r.내역.length > 0).sort((a, b) => (a.투입일 < b.투입일 ? -1 : a.투입일 > b.투입일 ? 1 : 0))
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button" aria-label={`${제목} 기록 보기`}
          className="tabular-nums underline decoration-dotted decoration-gray-400 underline-offset-2 hover:text-[#3d5af1] hover:decoration-[#3d5af1]"
        >
          {children}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        {/* 시트(좁은 화면) 안에서 열리면 Dialog의 스크롤 잠금이 휠·터치를 막는다 → 위로 전파하지 않는다 */}
        <Popover.Content
          side="bottom" align="end" sideOffset={4} collisionPadding={12}
          onWheel={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()}
          className="z-50 flex w-80 max-w-[calc(100vw-1.5rem)] max-h-[min(24rem,var(--radix-popover-content-available-height))] flex-col rounded-lg border border-gray-200 bg-white text-sm shadow-xl outline-none"
        >
          <div className="flex items-baseline justify-between gap-3 border-b border-gray-100 px-3 py-2">
            <p className="font-semibold text-gray-900">{제목}</p>
            <p className="shrink-0 text-xs text-gray-400">{보일기록.length}건</p>
          </div>
          <ul className="min-h-0 flex-1 divide-y divide-gray-100 overflow-y-auto overscroll-contain px-3">
            {보일기록.map((r, i) => (
              <li key={i} className="py-1.5">
                <div className="flex justify-between gap-3 tabular-nums">
                  <span className="text-gray-500">{짧은날짜(r.투입일)}</span>
                  <span className="text-gray-800">{formatKRW(r.금액)}</span>
                </div>
                {r.내역.length > 0 && <p className="text-xs leading-5 text-gray-500">{r.내역.join(', ')}</p>}
              </li>
            ))}
          </ul>
          <div className="border-t border-gray-200 px-3 py-2">
            <div className="flex justify-between gap-3 font-semibold tabular-nums text-gray-900">
              <span>합계</span><span>{formatKRW(기록.reduce((s, r) => s + r.금액, 0))}</span>
            </div>
            <p className="mt-0.5 text-[11px] text-gray-400">{안내}</p>
          </div>
          <Popover.Arrow className="fill-white stroke-gray-200" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
const 투입안내 = '일반관리비 6% 포함'

/** 투입·손익 두 칸. 칸이 null이면 아직 모르는 값이라 0이 아니라 대체 글자를 찍는다. */
function 투입손익칸({ 칸, 대체, 말풍선 }: {
  칸: Pick<손익칸, '투입' | '손익' | '투입0원'> | null; 대체: string; 말풍선?: { 제목: string; 기록: 투입기록[]; 안내: string }
}) {
  const 회색 = 칸 == null || 칸.투입0원
  return (
    <>
      <td className={`${숫자칸} ${회색 ? 'text-gray-400' : 'text-gray-600'}`}>
        {칸 == null ? 대체 : 칸.투입0원 ? '—' : 말풍선
          ? <투입말풍선 {...말풍선}>{칸.투입.toLocaleString('ko-KR')}</투입말풍선>
          : 칸.투입.toLocaleString('ko-KR')}
      </td>
      <td className={`${숫자칸} ${회색 ? 'text-gray-400' : 칸.손익 < 0 ? 'text-red-600' : 'text-gray-800'}`}>
        {칸 == null ? 대체 : 칸.손익.toLocaleString('ko-KR')}
      </td>
    </>
  )
}
const 숫자칸 = 'py-1 pl-3 text-right text-xs leading-5 tabular-nums whitespace-nowrap'

// 보기 모드의 공사시행 표: 이력마다 성과·투입·손익(2026-12-28). 나누는 규칙과 합계는 lib/construction-card/이력별손익.ts.
// 투입 = null이면 읽는 중. 작업내용이 남는 폭을 쓰고 줄바꿈하며, 숫자 칸은 줄어들지 않는다.
function 공사시행표({ 시공, 투입 }: { 시공: 시공행[]; 투입: 투입결과 | null }) {
  const 손익 = 투입?.ok ? 이력별손익(시공, 투입.목록, 투입.자재외주원) : null
  // 이력별손익은 날짜 오름차순으로 돌려준다 → 최근 이력이 위로 오게 뒤집는다(읽는 중에 보이는 시공 순서와 같다)
  const 행들 = 손익 ? 손익.줄.map((줄) => ({ 이력: 줄.이력, 칸: 줄 })).reverse() : 시공.map((이력) => ({ 이력, 칸: null }))
  const 대체 = 투입 == null ? '…' : '—'
  return (
    <>
      {투입?.ok === false && <p className="text-xs text-red-600">투입을 불러오지 못했습니다</p>}
      {(시공.length > 0 || 손익) && (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-[11px] text-gray-400">
              <th className="py-1 pr-2 text-left font-normal whitespace-nowrap">날짜</th>
              <th className="w-full py-1 text-left font-normal"><span className="max-sm:hidden">작업내용</span></th>
              {['성과', '투입', '손익'].map((h) => <th key={h} className="py-1 pl-3 text-right font-normal whitespace-nowrap">{h}</th>)}
            </tr>
          </thead>
          <tbody className="align-top">
            {/* 마지막 이력보다 늦은 투입이라 최신순에서는 맨 위 */}
            {손익?.남은투입 && (
              <tr>
                <td colSpan={2} className="py-1 text-gray-500">이력 입력 전 투입</td>
                <td className={`${숫자칸} text-gray-400`}>—</td>
                <투입손익칸 칸={손익.남은투입} 대체={대체} 말풍선={{ 제목: '이력 입력 전 투입', 기록: 손익.남은투입들, 안내: 투입안내 }} />
              </tr>
            )}
            {행들.map(({ 이력, 칸 }) => (
              <Fragment key={이력.id}>
                <tr>
                  <td className="py-1 pr-2 tabular-nums whitespace-nowrap text-gray-500">{짧은날짜(이력.작업일자)}</td>
                  <td className="py-1 text-gray-800 [overflow-wrap:anywhere]"><span className="max-sm:hidden">{정리(이력.작업내용)}</span></td>
                  <td className={`${숫자칸} text-gray-600`}>{format천원(이력.성과금액)}</td>
                  <투입손익칸
                    칸={칸} 대체={대체}
                    말풍선={칸 ? { 제목: `${짧은날짜(이력.작업일자)} 이력의 투입`, 기록: 칸.투입들, 안내: 투입안내 } : undefined}
                  />
                </tr>
                {/* 휴대폰 폭에서는 숫자 세 칸이 자리를 다 써 작업내용이 한 글자씩 꺾인다 → 아랫줄로 내린다 */}
                {정리(이력.작업내용) && (
                  <tr className="sm:hidden">
                    <td colSpan={5} className="pb-2 text-gray-800 [overflow-wrap:anywhere]">{정리(이력.작업내용)}</td>
                  </tr>
                )}
              </Fragment>
            ))}
            {투입?.ok && 손익?.자재외주 && (
              <tr className="border-t border-gray-100">
                <td colSpan={2} className="py-1 text-gray-500">자재·외주({투입.자재외주출처})</td>
                <td className={`${숫자칸} text-gray-400`}>—</td>
                <투입손익칸 칸={손익.자재외주} 대체={대체} 말풍선={{ 제목: `자재·외주(${투입.자재외주출처})`, 기록: 투입.자재외주, 안내: '같은 날짜는 한 줄로 더한 금액' }} />
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t border-gray-200 font-semibold">
              <td colSpan={2} className="py-1 text-gray-700">합계</td>
              <td className={`${숫자칸} text-gray-800`}>{sum천원(시공.map((s) => s.성과금액)).toLocaleString('ko-KR')}</td>
              <투입손익칸 칸={손익?.합계 ?? null} 대체={대체} />
            </tr>
          </tfoot>
        </table>
      )}
    </>
  )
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

  const [gem링크, setGem링크] = useState<string | null>(null)
  const [투입, set투입] = useState<투입결과 | null>(null)

  useEffect(() => {
    let alive = true
    // setState는 응답 콜백에서만 — 동기 setState 아님
    불러오기(수주Id).then((r) => { if (alive) set결과(r) })
    return () => { alive = false }
  }, [수주Id, 다시읽기, 이력버전])

  useEffect(() => {
    let alive = true
    투입읽기(수주Id).then((r) => { if (alive) set투입(r) })
    return () => { alive = false }
  }, [수주Id, 다시읽기, 이력버전])

  useEffect(() => {
    let alive = true
    gem링크읽기().then((v) => { if (alive) setGem링크(v) })
    return () => { alive = false }
  }, [])

  if (결과 == null) {
    return <div className="flex items-center gap-2 text-sm text-gray-400 py-8 justify-center"><Loader2 className="size-4 animate-spin" />카드 불러오는 중...</div>
  }
  if (!결과.ok) return <p className="text-sm text-red-600 py-6">{결과.msg}</p>

  // 편집 중에는 수정을 시작한 순간의 사본을 그린다(입력칸과 저장 비교 대상이 어긋나지 않게)
  const { 수주, 카드, 시공 } = 편집원본 ?? 결과.자료
  const 영전사금액 = calc하도적용금액(수주.수주금액_공급가, 수주.보험료율, 수주.하도전용율)

  // 보기 모드 빈 칸 숨김(2026-12-23 PR-3): 값 있음 = 정리(v) != null — 공백뿐인 옛 값도 빈 것으로 본다.
  // 편집 모드는 이 값들과 무관하게 모든 칸을 그린다('수정'이 빈 칸에 입력하는 길).
  // 글 칸은 있음/없음 판정에만 정리()를 쓰고, 그리는 건 원문이다 — trim이 첫 줄 들여쓰기를 지우면 깊이가 바뀐다.
  const 접수일 = 정리(카드?.시공통보_접수일)
  const 접수줄: { 라벨: string; 값: string; 굵게?: boolean }[] = []
  if (접수일) 접수줄.push({ 라벨: '시공통보 접수', 값: 짧은날짜(접수일) })
  if (수주.수주금액_공급가 != null) 접수줄.push({ 라벨: '공급가액', 값: format천원(수주.수주금액_공급가) })
  if (영전사금액 != null) 접수줄.push({ 라벨: '영전사 금액', 값: format천원(영전사금액), 굵게: true })
  if (수주.준공여부 && 수주.준공액_공급가 != null) 접수줄.push({ 라벨: '준공액', 값: format천원(수주.준공액_공급가) })
  const 공사개요 = 정리(카드?.공사개요)
  const 진행사항 = 정리(카드?.진행사항)
  const 향후계획 = 정리(카드?.향후계획)
  const 추가연락처 = 정리(카드?.추가연락처)
  const 감독자 = 정리(수주.감독자)
  const 수용가 = 정리(수주.수용가)
  const 수용가연락처 = 정리(수주.수용가_연락처)

  const 편집시작 = () => {
    set글(글값(카드))
    set담당(담당값(수주))
    set작업내용(Object.fromEntries(시공.map((r) => [r.id, r.작업내용 ?? ''])))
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
        {gem링크 && (
          <Button asChild size="sm" variant="outline" className="h-8 ml-auto">
            <a href={gem링크} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5 mr-1" />Gem 열기
            </a>
          </Button>
        )}
      </div>

      {/* 접수 — 편집 모드는 모든 칸, 보기 모드는 값 있는 줄만(남는 게 없으면 섹션째 숨김) */}
      {편집 ? (
        <섹션 제목="접수">
          <dl className="grid grid-cols-[6.5rem_1fr] gap-y-1 text-sm">
            <dt className="text-gray-400 self-center">시공통보 접수</dt>
            <dd><Input type="date" className="h-8 text-sm w-44" {...글칸('시공통보_접수일')} /></dd>
            <dt className="text-gray-400">공급가액</dt>
            <dd className="text-gray-800 tabular-nums">{format천원(수주.수주금액_공급가)}</dd>
            <dt className="text-gray-400">영전사 금액</dt>
            <dd className="font-semibold text-gray-900 tabular-nums">{format천원(영전사금액)}</dd>
            {수주.준공여부 && (
              <>
                <dt className="text-gray-400">준공액</dt>
                <dd className="text-gray-800 tabular-nums">{format천원(수주.준공액_공급가)}</dd>
              </>
            )}
          </dl>
          <p className="text-[11px] text-gray-400 mt-1">공사개요</p>
          <Textarea rows={4} placeholder={'관로포설: 150mm 파형관 2공 약 118m\n개폐기 설치: 3회로 1대 + 기초대'} {...글칸('공사개요')} />
        </섹션>
      ) : (접수줄.length > 0 || 공사개요) && (
        <섹션 제목="접수">
          {접수줄.length > 0 && (
            <dl className="grid grid-cols-[6.5rem_1fr] gap-y-1 text-sm">
              {접수줄.map(({ 라벨, 값, 굵게 }) => (
                <div key={라벨} className="contents">
                  <dt className="text-gray-400">{라벨}</dt>
                  <dd className={`tabular-nums ${굵게 ? 'font-semibold text-gray-900' : 'text-gray-800'}`}>{값}</dd>
                </div>
              ))}
            </dl>
          )}
          {공사개요 && (
            <>
              <p className={`text-[11px] text-gray-400 ${접수줄.length > 0 ? 'mt-1' : ''}`}>공사개요</p>
              <줄보기 값={카드!.공사개요!} />
            </>
          )}
        </섹션>
      )}

      {/* 담당자 연락처 — 감독자·수용가는 수주 칸을 그대로 고친다(결정 1). 2026-12-23 관리자 → 수용가(관리자 칸은 DB에만 남김) */}
      {(편집 || 감독자 || 수용가 || 수용가연락처 || 추가연락처) && (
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
            {감독자 && <p><span className="text-gray-400 mr-2">감독자</span>{감독자}</p>}
            {/* 이름 없이 연락처만 있어도 줄을 그린다(A2) — 줄째 숨기면 입력한 연락처가 보기 화면에서 조용히 사라진다 */}
            {(수용가 || 수용가연락처) && (
              <p>
                <span className="text-gray-400 mr-2">수용가</span>
                {수용가}
                {수용가연락처 && <span className={`tabular-nums text-gray-600 ${수용가 ? 'ml-2' : ''}`}>{수용가연락처}</span>}
              </p>
            )}
            {추가연락처 && <p className="whitespace-pre-wrap text-gray-800 pt-1">{추가연락처}</p>}
          </div>
        )}
      </섹션>
      )}

      {(편집 || 진행사항) && (
        <섹션 제목="진행사항">
          {편집
            ? <Textarea rows={4} placeholder={'26.12.21 현장 미팅 — 내용'} {...글칸('진행사항')} />
            : <줄보기 값={카드!.진행사항!} />}
        </섹션>
      )}

      {/* 공사시행 = 공사이력 행. 날짜·금액은 이력 입력/수정에서, 작업내용만 여기서 고친다.
          이력이 없어도 투입이 있거나 투입을 못 읽었으면 보인다. 편집 모드는 입력칸이 좁아지지 않게 투입·손익을 뺀다 */}
      {(편집 || 시공.length > 0 || 투입?.ok === false || (투입?.ok && (투입.자재외주원 !== 0 || 투입.목록.some((t) => t.금액 !== 0)))) && (
      <섹션 제목={`공사시행 (공사이력 ${시공.length}건)`}>
        {!편집 ? (
          <공사시행표 시공={시공} 투입={투입} />
        ) : 시공.length === 0 ? (
          <p className="text-sm text-gray-300">아직 공사이력이 없습니다.</p>
        ) : (
          <ul className="space-y-1">
            {시공.map((s) => (
              <li key={s.id} className="flex items-start gap-2 text-sm">
                <span className="w-16 shrink-0 tabular-nums text-gray-500 pt-1">{짧은날짜(s.작업일자)}</span>
                <Input
                  className="h-8 text-sm flex-1" placeholder="작업내용"
                  value={작업내용[s.id] ?? ''}
                  onChange={(e) => set작업내용((m) => ({ ...m, [s.id]: e.target.value }))}
                />
                <span className="shrink-0 tabular-nums text-xs text-gray-400 pt-1.5">{format천원(s.성과금액)}</span>
              </li>
            ))}
          </ul>
        )}
      </섹션>
      )}

      {(편집 || 향후계획) && (
        <섹션 제목="향후계획">
          {편집
            ? <Textarea rows={3} {...글칸('향후계획')} />
            : <줄보기 값={카드!.향후계획!} />}
        </섹션>
      )}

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
        <p className="text-sm font-semibold text-gray-900">공사이력카드 <span className="ml-1 text-xs font-normal text-gray-500">단위: 천원</span></p>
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
          <SheetTitle>공사이력카드 <span className="ml-1 text-xs font-normal text-gray-500">단위: 천원</span></SheetTitle>
          <SheetDescription className="sr-only">선택한 공사의 접수·연락처·진행사항·공사시행·향후계획</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          {수주Id != null && <ConstructionCardBody key={수주Id} 수주Id={수주Id} showToast={showToast} 이력버전={이력버전} />}
        </div>
      </SheetContent>
    </Sheet>
  )
}
