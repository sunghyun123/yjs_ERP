import { formatKST } from './kst'

export function formatKRW(n: number): string {
  return new Intl.NumberFormat('ko-KR').format(Math.round(n)) + '원'
}

/** 천원 반올림(숫자). 원 단위로 먼저 반올림해 요율 곱셈의 부동소수 오차가 1천원을 깎지 않게 한다. */
export function to천원(원: number): number {
  // || 0: -1~-500원이 -0이 되어 화면에 "-0"으로 찍히는 것을 막는다
  return Math.round(Math.round(원) / 1000) || 0
}

/** 반올림된 행의 합(천원). 화면의 행을 손으로 더한 값과 합계가 같아야 해서, 원 합계를 반올림하지 않는다. */
export function sum천원(금액: (number | null)[]): number {
  return 금액.reduce<number>((s, 원) => s + to천원(원 ?? 0), 0)
}

/** 천원 표기. 단위는 붙이지 않는다 — 화면 위에 '단위: 천원'을 적는다. */
export function format천원(원: number | null): string {
  return 원 == null ? '—' : to천원(원).toLocaleString('ko-KR')
}

export function formatEok(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 100_000_000) {
    return (
      (n / 100_000_000).toLocaleString('ko-KR', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }) + '억원'
    )
  }
  if (abs >= 10_000) {
    return Math.round(n / 10_000).toLocaleString('ko-KR') + '만원'
  }
  return formatKRW(n)
}

export function formatDate(d: string | Date): string {
  // 이미 'YYYY-MM-DD' 형식 문자열이면 그대로 둔다(파싱 왕복 시 타임존으로 밀릴 위험 제거).
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 10)
  const date = typeof d === 'string' ? new Date(d) : d
  return formatKST(date)
}

export function formatPercent(n: number): string {
  return n.toFixed(1) + '%'
}
