'use client'
// 투입실적 에러 경계. 현황을 다 못 읽으면 일부러 throw한다 — 0건이나 잘린 합계로 보이면 정상으로 착각한다.
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="m-6 rounded-xl border border-red-200 bg-white p-8" role="alert">
      <h1 className="text-xl font-semibold">투입실적을 불러오지 못했습니다</h1>
      <p className="my-4 text-slate-600">잠시 후 다시 시도해 주세요. 문제가 계속되면 관리자에게 문의해 주세요.</p>
      <button className="rounded border px-4 py-2" onClick={reset}>다시 시도</button>
    </div>
  )
}
