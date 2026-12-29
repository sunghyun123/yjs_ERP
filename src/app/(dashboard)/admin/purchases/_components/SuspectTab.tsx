import { cn } from '@/lib/utils'
import type { 판정된계산서 } from '@/lib/purchase-invoice/status'
import { 계약대비, type 의심줄, type 지정의심 } from '@/lib/purchase-invoice/지정의심'
import { 공사표시, 품목요약, type 공사 } from './labels'

const 원 = (v: number) => v.toLocaleString('ko-KR')
type 줄 = 의심줄<판정된계산서>

interface Props {
  의심: 지정의심<판정된계산서>
  공사맵: Map<number, 공사>
  onPick: (계산서id: number) => void
}

/** 다른 공사에 잘못 지정한 것으로 의심되는 계산서. 줄을 누르면 지정 창이 열린다. */
export function SuspectTab({ 의심, 공사맵, onPick }: Props) {
  return (
    <section className="space-y-6 rounded-xl bg-white p-5 shadow-sm">
      <div>
        <p className="text-sm text-gray-700">잘못됐다는 뜻이 아니라 확인해 볼 것입니다. 틀리면 공사를 바꾸고, 맞으면 메모를 적어 주세요.</p>
        <p className="mt-1 text-xs text-gray-400">2026년 1월 1일부터 공사에 지정한 계산서를 달과 상관없이 모두 봅니다. 줄을 누르면 지정을 고칩니다.</p>
      </div>

      <div>
        <h2 className="text-sm font-semibold text-gray-900">계산서가 계약금액보다 큰 공사 ({의심.큰공사.length})</h2>
        {의심.큰공사.length === 0 && <p className="py-4 text-sm text-gray-400">해당하는 공사가 없습니다.</p>}
        <div className="mt-2 space-y-4">
          {의심.큰공사.map((o) => (
            <div key={o.수주_id} className="rounded-lg border border-gray-200 p-3">
              <p className="text-sm font-medium text-gray-900">{공사표시(공사맵.get(o.수주_id))}</p>
              <p className="mt-0.5 text-xs text-gray-600">
                {o.계약금액 === null
                  ? <>계약금액이 없어 비교하지 못함 · 계산서 합계 {원(o.합계)}원</>
                  : <>계약금액 {원(o.계약금액)}원 · 계산서 합계 {원(o.합계)}원 · <b className="text-amber-700">{계약대비(o.합계, o.계약금액)}%</b></>}
                {o.확인한금액 !== 0 && <> (확인한 계산서 {원(o.확인한금액)}원 포함)</>}
              </p>
              <줄표 줄들={o.줄들} 공사맵={공사맵} onPick={onPick} 끝칸="글" />
            </div>
          ))}
        </div>
      </div>

      <div>
        <h2 className="text-sm font-semibold text-gray-900">글에 공사 이름이 없는 큰 계산서 ({의심.이름없음.length})</h2>
        {의심.이름없음.length === 0
          ? <p className="py-4 text-sm text-gray-400">해당하는 계산서가 없습니다.</p>
          : <줄표 줄들={의심.이름없음} 공사맵={공사맵} onPick={onPick} 끝칸="공사" />}
      </div>

      {의심.확인함.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-gray-600">확인한 계산서 {의심.확인함.length}건</summary>
          <줄표 줄들={의심.확인함} 공사맵={공사맵} onPick={onPick} 끝칸="메모" />
        </details>
      )}
    </section>
  )
}

function 줄표({ 줄들, 공사맵, onPick, 끝칸 }: { 줄들: 줄[]; 공사맵: Map<number, 공사>; onPick: Props['onPick']; 끝칸: '글' | '공사' | '메모' }) {
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-gray-500">
            <th className="py-2 pr-3 font-medium">작성일자</th>
            <th className="py-2 pr-3 font-medium">거래처</th>
            <th className="py-2 pr-3 font-medium">품목 · 비고</th>
            <th className="py-2 pr-3 text-right font-medium">지정한 금액</th>
            {끝칸 !== '글' && <th className="py-2 pr-3 font-medium">지정한 공사</th>}
            {끝칸 === '메모' && <th className="py-2 font-medium">메모</th>}
            {끝칸 === '글' && <th className="py-2 font-medium"><span className="sr-only">글 확인</span></th>}
          </tr>
        </thead>
        <tbody>
          {줄들.map((z) => (
            <tr key={`${z.계산서.id}-${z.배정id}`} onClick={() => onPick(z.계산서.id)} className="cursor-pointer border-b border-gray-100 align-top hover:bg-gray-50">
              <td className="whitespace-nowrap py-2 pr-3 text-gray-600">{z.계산서.작성일자}</td>
              <td className="py-2 pr-3 text-gray-900"><button type="button" className="text-left hover:underline">{z.계산서.상호}</button></td>
              <td className="py-2 pr-3 text-gray-600">{[품목요약(z.계산서.품목), z.계산서.비고].filter(Boolean).join(' · ')}</td>
              <td className={cn('whitespace-nowrap py-2 pr-3 text-right tabular-nums', z.금액 < 0 && 'text-red-600')}>{원(z.금액)}</td>
              {끝칸 !== '글' && <td className="py-2 pr-3 text-gray-600">{공사표시(공사맵.get(z.수주_id))}</td>}
              {끝칸 === '메모' && <td className="py-2 text-gray-900">{z.메모}</td>}
              {끝칸 === '글' && <td className="whitespace-nowrap py-2 text-right text-xs text-amber-700">{z.이름없음 && '글에 공사 이름 없음'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
