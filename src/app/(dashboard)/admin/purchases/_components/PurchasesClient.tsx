'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { 달상태판정, type 달상태 } from '@/lib/purchase-invoice/month-status'
import { 계산서판정, 상태들, 상태별합계, 처리율, type 계산서상태 } from '@/lib/purchase-invoice/status'
import type { 매입거래처_규칙Row, 매입계산서_배정Row, 매입계산서_업로드Row, 매입계산서Row } from '@/types/database'
import { 손입력공사들 } from '@/lib/purchase-invoice/손입력공사'
import { 의심기준만들기, 지정의심찾기 } from '@/lib/purchase-invoice/지정의심'
import type { 자재외주행 } from '../../../_lib/투입모음'
import { AssignDialog } from './AssignDialog'
import { ManualExpenseDialog } from './ManualExpenseDialog'
import { HandEnteredTab } from './HandEnteredTab'
import { RulesTab } from './RulesTab'
import { SuspectTab } from './SuspectTab'
import { UploadPanel } from './UploadPanel'
import { 상태색, 지정요약, 품목요약, type 공사 } from './labels'

const 상태설명: Record<달상태, { 색: string; 글: string }> = {
  미반영: { 색: 'bg-red-50 text-red-700', 글: '이 달 자료를 올린 적이 없습니다. 비용이 0원이라는 뜻이 아닙니다.' },
  잠정: { 색: 'bg-amber-50 text-amber-700', 글: '계산서가 더 들어올 수 있습니다. 다음 달 11일 이후에 다시 올리면 확정됩니다.' },
  확정: { 색: 'bg-green-50 text-green-700', 글: '발급 기한이 지난 뒤 이 달 전체를 올렸습니다.' },
}

interface Props {
  계산서들: 매입계산서Row[]
  업로드들: 매입계산서_업로드Row[]
  배정들: 매입계산서_배정Row[]
  규칙들: 매입거래처_규칙Row[]
  공사들: 공사[]
  자재외주행들: 자재외주행[]
  이번달: string
}

export function PurchasesClient({ 계산서들, 업로드들, 배정들, 규칙들, 공사들, 자재외주행들, 이번달 }: Props) {
  const [탭, set탭] = useState<'계산서' | '의심' | '규칙' | '손입력'>('계산서')
  const [달, set달] = useState(이번달)
  const [볼상태, set볼상태] = useState<계산서상태[]>(['미확인', '확인 필요'])
  const [고른id, set고른id] = useState<number | null>(null)
  const [수기열림, set수기열림] = useState(false)

  const 저장된승인번호 = useMemo(() => new Set(계산서들.flatMap((r) => r.승인번호 ?? [])), [계산서들])
  const 공사맵 = useMemo(() => new Map(공사들.map((o) => [o.id, o])), [공사들])

  const 판정된것 = useMemo(() => 계산서판정(계산서들, 배정들, 규칙들, 공사들), [계산서들, 배정들, 규칙들, 공사들])

  const 손입력목록 = useMemo(() => 손입력공사들(자재외주행들, 계산서들, 배정들), [자재외주행들, 계산서들, 배정들])

  const 의심기준 = useMemo(() => 의심기준만들기(공사들), [공사들])
  const 의심 = useMemo(() => 지정의심찾기(판정된것, 의심기준), [판정된것, 의심기준])

  const 자동건수 = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of 판정된것) if (r.상태 === '자동' && r.공급자번호) m.set(r.공급자번호, (m.get(r.공급자번호) ?? 0) + 1)
    return m
  }, [판정된것])

  // 큰 금액부터. 취소(음수) 계산서도 크기로 견준다.
  const 이달 = useMemo(
    () => (달 ? 판정된것.filter((r) => r.작성일자.startsWith(달)) : []).sort((a, b) => Math.abs(b.공급가액) - Math.abs(a.공급가액)),
    [판정된것, 달],
  )
  const 달상태값 = 달 ? 달상태판정(달, 업로드들) : null
  const 합계 = 상태별합계(이달)
  const 율 = 처리율(이달)
  const 보이는것 = 이달.filter((r) => 볼상태.includes(r.상태))
  const 고른것 = 판정된것.find((r) => r.id === 고른id) ?? null

  const 상태켜기 = (s: 계산서상태) => set볼상태((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))

  return (
    <div className="space-y-5">
      <UploadPanel 저장된승인번호={저장된승인번호} />

      <div className="flex flex-wrap gap-2">
        {([['계산서', '계산서'], ['의심', `지정 확인 (${의심.건수})`], ['규칙', `거래처 규칙 (${규칙들.length})`], ['손입력', `계산서 없는 외주비 (${손입력목록.length})`]] as const).map(([값, 글]) => (
          <button
            key={값} type="button" aria-pressed={탭 === 값} onClick={() => set탭(값)}
            className={cn('rounded-md px-3 py-1.5 text-sm font-medium', 탭 === 값 ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 shadow-sm')}
          >
            {글}
          </button>
        ))}
      </div>

      {탭 === '의심' && <SuspectTab 의심={의심} 공사맵={공사맵} onPick={set고른id} />}

      {탭 === '규칙' && <RulesTab 규칙들={규칙들} 자동건수={자동건수} />}

      {탭 === '손입력' && <HandEnteredTab 목록={손입력목록} 공사맵={공사맵} />}

      {탭 === '계산서' && (
        <section className="rounded-xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="month" max="9999-12" aria-label="달 선택" value={달} onChange={(e) => set달(e.target.value)}
              className="h-9 rounded-md border border-gray-200 px-3 text-sm"
            />
            {달상태값 && <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium', 상태설명[달상태값].색)}>{달상태값}</span>}
            {이달.length > 0 && (
              <span className="text-sm text-gray-700">
                {이달.length}건 · 공급가액 <b>{이달.reduce((s, r) => s + r.공급가액, 0).toLocaleString('ko-KR')}원</b>
                {율 !== null && <> · 처리율 <b>{율}%</b></>}
              </span>
            )}
            <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => set수기열림(true)}>계산서 없는 지출 추가</Button>
          </div>
          <p className="mt-2 text-xs text-gray-400">{달상태값 ? 상태설명[달상태값].글 : '달을 골라 주세요.'}</p>

          {이달.length > 0 && (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
                {상태들.map((s) => (
                  <button
                    key={s} type="button" aria-pressed={볼상태.includes(s)} onClick={() => 상태켜기(s)}
                    className={cn('rounded-lg border px-3 py-2 text-left', 볼상태.includes(s) ? 'border-gray-900' : 'border-gray-200 opacity-60')}
                  >
                    <span className={cn('rounded px-1.5 py-0.5 text-xs font-medium', 상태색[s])}>{s}</span>
                    <span className="ml-1.5 text-xs text-gray-500">{합계[s].건수}건</span>
                    <span className="mt-1 block text-sm font-medium tabular-nums text-gray-900">{합계[s].금액.toLocaleString('ko-KR')}원</span>
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-gray-400">상태를 눌러 목록에서 켜고 끕니다. 줄을 누르면 공사를 지정합니다.</p>

              {보이는것.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-400">고른 상태의 계산서가 없습니다.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[960px] text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-gray-500">
                        <th className="py-2 pr-3 font-medium">작성일자</th>
                        <th className="py-2 pr-3 font-medium">거래처</th>
                        <th className="py-2 pr-3 font-medium">품목</th>
                        <th className="py-2 pr-3 font-medium">비고</th>
                        <th className="py-2 pr-3 text-right font-medium">공급가액</th>
                        <th className="py-2 pr-3 font-medium">상태</th>
                        <th className="py-2 font-medium">공사</th>
                      </tr>
                    </thead>
                    <tbody>
                      {보이는것.map((r) => (
                        <tr key={r.id} onClick={() => set고른id(r.id)} className="cursor-pointer border-b border-gray-100 align-top hover:bg-gray-50">
                          <td className="whitespace-nowrap py-2 pr-3 text-gray-600">{r.작성일자}</td>
                          <td className="py-2 pr-3 text-gray-900">
                            {/* 줄 전체를 눌러도 되지만, 키보드로도 열 수 있게 이름은 버튼으로 둔다 */}
                            <button type="button" className="text-left hover:underline">{r.상호}</button>
                            {r.종류.startsWith('수정') && <span className="ml-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">수정</span>}
                            {r.출처 === '수기' && <span className="ml-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">계산서 없음</span>}
                          </td>
                          <td className="py-2 pr-3 text-gray-600">{품목요약(r.품목)}</td>
                          <td className="py-2 pr-3 text-gray-500">{r.비고}</td>
                          <td className={cn('whitespace-nowrap py-2 pr-3 text-right tabular-nums', r.공급가액 < 0 && 'text-red-600')}>
                            {r.공급가액.toLocaleString('ko-KR')}
                          </td>
                          <td className="whitespace-nowrap py-2 pr-3"><span className={cn('rounded px-1.5 py-0.5 text-xs font-medium', 상태색[r.상태])}>{r.상태}</span></td>
                          <td className="py-2 text-gray-600">{지정요약(r, 공사맵)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {고른것 && (
        <AssignDialog
          key={고른것.id} 계산서={고른것} 공사들={공사들} 계산서들={판정된것} 의심기준={의심기준}
          함께바뀔건수={판정된것.filter((r) => r.id !== 고른것.id && r.공급자번호 === 고른것.공급자번호 && (r.상태 === '미확인' || r.상태 === '자동')).length}
          onClose={() => set고른id(null)}
        />
      )}
      {수기열림 && (
        <ManualExpenseDialog
          계산서들={계산서들} onClose={() => set수기열림(false)}
          onSaved={(새달) => { set달(새달); set볼상태((prev) => [...new Set<계산서상태>([...prev, '미확인', '확인 필요'])]) }}
        />
      )}
    </div>
  )
}
