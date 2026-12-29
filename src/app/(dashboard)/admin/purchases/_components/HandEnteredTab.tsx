import type { 손입력공사 } from '@/lib/purchase-invoice/손입력공사'
import { 공사표시, type 공사 } from './labels'

const 원 = (v: number) => v.toLocaleString('ko-KR')

/** 투입실적에 손으로 적은 외주비가 쓰이고 있는 공사. 계산서를 지정하면 저절로 목록에서 빠진다. */
export function HandEnteredTab({ 목록, 공사맵 }: { 목록: 손입력공사[]; 공사맵: Map<number, 공사> }) {
  return (
    <section className="rounded-xl bg-white p-5 shadow-sm">
      <p className="text-sm text-gray-700">투입실적에 손으로 적은 외주비가 지정된 계산서보다 커서, 손으로 적은 금액을 투입에 쓰는 공사입니다.</p>
      <p className="mt-1 text-xs text-gray-400">
        계산서를 공사에 지정하거나 &lsquo;계산서 없는 지출 추가&rsquo;로 등록해 합계가 같거나 커지면 계산서 금액으로 바뀝니다. 2026년 1월 1일부터의 합계입니다.
      </p>
      {목록.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-400">해당하는 공사가 없습니다.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-gray-500">
                <th className="py-2 pr-3 font-medium">공사</th>
                <th className="py-2 pr-3 font-medium">적은 날짜</th>
                <th className="py-2 pr-3 text-right font-medium">손으로 적은 금액</th>
                <th className="py-2 pr-3 text-right font-medium">지정된 계산서</th>
                <th className="py-2 text-right font-medium">모자란 금액</th>
              </tr>
            </thead>
            <tbody>
              {목록.map((r) => (
                <tr key={r.수주_id} className="border-b border-gray-100 align-top">
                  <td className="py-2 pr-3 text-gray-900">{공사표시(공사맵.get(r.수주_id))}</td>
                  <td className="py-2 pr-3 text-gray-600">{r.날짜들.join(', ')}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{원(r.손입력)}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-gray-600">{원(r.계산서)}</td>
                  <td className="whitespace-nowrap py-2 text-right font-medium tabular-nums">{원(r.손입력 - r.계산서)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
