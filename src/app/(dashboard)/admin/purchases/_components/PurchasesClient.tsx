'use client'

import { useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import { 달상태판정, type 달상태 } from '@/lib/purchase-invoice/month-status'
import type { 매입계산서Row, 매입계산서_업로드Row } from '@/types/database'
import { UploadPanel } from './UploadPanel'

const 상태설명: Record<달상태, { 색: string; 글: string }> = {
  미반영: { 색: 'bg-red-50 text-red-700', 글: '이 달 자료를 올린 적이 없습니다. 비용이 0원이라는 뜻이 아닙니다.' },
  잠정: { 색: 'bg-amber-50 text-amber-700', 글: '계산서가 더 들어올 수 있습니다. 다음 달 11일 이후에 다시 올리면 확정됩니다.' },
  확정: { 색: 'bg-green-50 text-green-700', 글: '발급 기한이 지난 뒤 이 달 전체를 올렸습니다.' },
}

function 품목요약(품목: 매입계산서Row['품목']): string {
  const 목록 = (Array.isArray(품목) ? 품목 : []) as { 품목명?: string; 규격?: string }[]
  if (!목록.length) return ''
  const 첫째 = [목록[0].품목명, 목록[0].규격].filter(Boolean).join(' ')
  return 목록.length > 1 ? `${첫째} 외 ${목록.length - 1}건` : 첫째
}

interface Props {
  계산서들: 매입계산서Row[]
  업로드들: 매입계산서_업로드Row[]
  이번달: string
}

export function PurchasesClient({ 계산서들, 업로드들, 이번달 }: Props) {
  const [달, set달] = useState(이번달)
  const 저장된승인번호 = useMemo(() => new Set(계산서들.flatMap((r) => r.승인번호 ?? [])), [계산서들])
  // 큰 금액부터. 취소(음수) 계산서도 크기로 견준다.
  const 이달 = useMemo(
    () => 계산서들.filter((r) => r.작성일자.startsWith(달)).sort((a, b) => Math.abs(b.공급가액) - Math.abs(a.공급가액)),
    [계산서들, 달],
  )
  const 상태 = 달 ? 달상태판정(달, 업로드들) : null

  return (
    <div className="space-y-5">
      <UploadPanel 저장된승인번호={저장된승인번호} />

      <section className="rounded-xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="month" max="9999-12" aria-label="달 선택" value={달} onChange={(e) => set달(e.target.value)}
            className="h-9 rounded-md border border-gray-200 px-3 text-sm"
          />
          {상태 && <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium', 상태설명[상태].색)}>{상태}</span>}
          {상태 && 상태 !== '미반영' && (
            <span className="text-sm text-gray-700">
              {이달.length}건 · 공급가액 <b>{이달.reduce((s, r) => s + r.공급가액, 0).toLocaleString('ko-KR')}원</b>
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-gray-400">{상태 ? 상태설명[상태].글 : '달을 골라 주세요.'}</p>

        {이달.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-gray-500">
                  <th className="py-2 pr-3 font-medium">작성일자</th>
                  <th className="py-2 pr-3 font-medium">거래처</th>
                  <th className="py-2 pr-3 font-medium">품목</th>
                  <th className="py-2 pr-3 font-medium">비고</th>
                  <th className="py-2 text-right font-medium">공급가액</th>
                </tr>
              </thead>
              <tbody>
                {이달.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100 align-top">
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-600">{r.작성일자}</td>
                    <td className="py-2 pr-3 text-gray-900">
                      {r.상호}
                      {r.종류.startsWith('수정') && <span className="ml-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">수정</span>}
                    </td>
                    <td className="py-2 pr-3 text-gray-600">{품목요약(r.품목)}</td>
                    <td className="py-2 pr-3 text-gray-500">{r.비고}</td>
                    <td className={cn('whitespace-nowrap py-2 text-right tabular-nums', r.공급가액 < 0 && 'text-red-600')}>
                      {r.공급가액.toLocaleString('ko-KR')}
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
