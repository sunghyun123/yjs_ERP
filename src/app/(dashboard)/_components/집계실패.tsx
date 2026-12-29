/** 손익 집계를 못 읽었을 때. 0원이나 계산서를 뺀 금액을 대신 보이지 않는다. */
export function 집계실패() {
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-600">
      투입·손익을 불러오지 못했습니다. 새로고침해 주세요.
    </p>
  )
}
