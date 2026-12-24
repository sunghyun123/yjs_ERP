// src/lib/purchase-invoice/parse.ts
// 홈택스 '매입 전자(수정)세금계산서 목록' 엑셀 → 계산서 목록. 하나라도 어긋나면 통째로 거절한다.
// (일부만 저장하면 합계가 조용히 모자란 채로 남는다)
import { 가리기 } from './mask'

export type 품목 = { 품목명: string; 규격: string; 수량: string; 공급가액: number; 비고: string }
export type 올릴계산서 = {
  승인번호: string
  작성일자: string
  발급일자: string | null
  공급자번호: string
  상호: string
  공급가액: number
  세액: number
  합계금액: number
  종류: string
  품목: 품목[]
  비고: string
}
export type 시트 = unknown[][]
export type 파싱결과 =
  | { ok: true; 계산서: 올릴계산서[]; 첫날: string; 끝날: string; 공급가액합: number }
  | { ok: false; 오류: string[] }

const 글 = (v: unknown) => String(v ?? '').trim()
/** 숫자가 아니면 null. 0으로 바꾸면 '금액 0원'과 '못 읽음'이 구분되지 않는다. */
const 숫자 = (v: unknown): number | null => {
  const s = 글(v).replace(/,/g, '')
  return /^-?\d+$/.test(s) ? Number(s) : null
}
const 날짜꼴 = /^\d{4}-\d{2}-\d{2}$/

export function parse매입목록(시트들: Record<string, 시트 | undefined>): 파싱결과 {
  const 본문 = 시트들['세금계산서']
  const 품목시트 = 시트들['품목']
  if (!본문 || !품목시트) return { ok: false, 오류: ["'세금계산서'와 '품목' 시트가 있는 홈택스 엑셀이 아닙니다."] }

  const 머리 = 본문.findIndex((r) => r.some((c) => 글(c) === '승인번호'))
  const 품목머리 = 품목시트.findIndex((r) => r.some((c) => 글(c) === '승인번호'))
  if (머리 < 0 || 품목머리 < 0) return { ok: false, 오류: ['표의 제목 줄(승인번호)을 찾지 못했습니다.'] }

  const 위쪽 = 본문.slice(0, 머리)
  if (!위쪽.some((r) => r.some((c) => /매입.*세금계산서 목록/.test(글(c))))) {
    return { ok: false, 오류: ['매입 목록 파일이 아닙니다. 홈택스에서 매입을 골라 내려받았는지 확인해 주세요.'] }
  }

  // 열은 위치가 아니라 이름으로 찾는다. '상호'는 공급자·공급받는자에 한 번씩 나오므로 공급자번호 뒤 첫 번째를 쓴다.
  const 제목 = 본문[머리].map(글)
  const 공급자번호열 = 제목.indexOf('공급자사업자등록번호')
  const 열 = {
    작성일자: 제목.indexOf('작성일자'), 승인번호: 제목.indexOf('승인번호'), 발급일자: 제목.indexOf('발급일자'),
    공급자사업자등록번호: 공급자번호열, 상호: 공급자번호열 < 0 ? -1 : 제목.indexOf('상호', 공급자번호열),
    합계금액: 제목.indexOf('합계금액'), 공급가액: 제목.indexOf('공급가액'), 세액: 제목.indexOf('세액'),
    전자세금계산서분류: 제목.indexOf('전자세금계산서분류'), 전자세금계산서종류: 제목.indexOf('전자세금계산서종류'),
    비고: 제목.indexOf('비고'),
  }
  const 품목제목 = 품목시트[품목머리].map(글)
  const 품열 = {
    승인번호: 품목제목.indexOf('승인번호'), 품목명: 품목제목.indexOf('품목명'), 규격: 품목제목.indexOf('규격'),
    수량: 품목제목.indexOf('수량'), 공급가액: 품목제목.indexOf('공급가액'), 비고: 품목제목.indexOf('비고'),
  }
  const 없는열 = [
    ...Object.entries(열).filter(([, i]) => i < 0).map(([k]) => k),
    ...Object.entries(품열).filter(([, i]) => i < 0).map(([k]) => `품목 시트의 ${k}`),
  ]
  if (없는열.length) return { ok: false, 오류: [`필요한 열이 없습니다: ${없는열.join(', ')}`] }

  const 오류: string[] = []

  const 품목맵 = new Map<string, 품목[]>()
  품목시트.slice(품목머리 + 1).forEach((r, i) => {
    const 승인번호 = 글(r[품열.승인번호])
    if (r.every((c) => 글(c) === '')) return
    const 공급가액 = 숫자(r[품열.공급가액])
    if (!승인번호 || 공급가액 === null) { 오류.push(`품목 시트 ${품목머리 + i + 2}행을 읽지 못했습니다.`); return }
    const 목록 = 품목맵.get(승인번호) ?? []
    목록.push({
      품목명: 가리기(글(r[품열.품목명])), 규격: 가리기(글(r[품열.규격])), 수량: 글(r[품열.수량]),
      공급가액, 비고: 가리기(글(r[품열.비고])),
    })
    품목맵.set(승인번호, 목록)
  })

  const 계산서: 올릴계산서[] = []
  const 본적있음 = new Set<string>()
  본문.slice(머리 + 1).forEach((r, i) => {
    if (r.every((c) => 글(c) === '')) return
    const 행 = `${머리 + i + 2}행`
    const 승인번호 = 글(r[열.승인번호])
    const 작성일자 = 글(r[열.작성일자])
    const 발급일자 = 글(r[열.발급일자])
    const 상호 = 글(r[열.상호])
    const 공급가액 = 숫자(r[열.공급가액])
    const 세액 = 숫자(r[열.세액])
    const 합계금액 = 숫자(r[열.합계금액])
    if (!승인번호 || !날짜꼴.test(작성일자) || !상호 || 공급가액 === null || 세액 === null || 합계금액 === null) {
      오류.push(`${행}을 읽지 못했습니다.`)
      return
    }
    if (본적있음.has(승인번호)) { 오류.push(`${행}: 승인번호가 겹칩니다.`); return }
    본적있음.add(승인번호)
    if (공급가액 + 세액 !== 합계금액) 오류.push(`${행}: 공급가액과 세액의 합이 합계금액과 다릅니다.`)
    const 품목들 = 품목맵.get(승인번호) ?? []
    if (품목들.reduce((s, p) => s + p.공급가액, 0) !== 공급가액) 오류.push(`${행}: 품목 합계가 공급가액과 다릅니다.`)
    계산서.push({
      승인번호, 작성일자, 발급일자: 날짜꼴.test(발급일자) ? 발급일자 : null,
      공급자번호: 글(r[열.공급자사업자등록번호]), 상호, 공급가액, 세액, 합계금액,
      종류: `${글(r[열.전자세금계산서분류])} / ${글(r[열.전자세금계산서종류])}`,
      품목: 품목들, 비고: 가리기(글(r[열.비고])),
    })
  })
  if ([...품목맵.keys()].some((k) => !본적있음.has(k))) 오류.push('품목 시트에 짝이 없는 계산서가 있습니다.')

  // 파일 머리에 적힌 총액은 홈택스가 계산한 값이라, 우리가 행을 흘렸는지 잡아 주는 유일한 외부 기준이다.
  const 표지 = (이름: string) => {
    for (const r of 위쪽) {
      const i = r.findIndex((c) => 글(c) === 이름)
      if (i >= 0) return 숫자(r[i + 1])
    }
    return null
  }
  const 합 = (k: '공급가액' | '세액' | '합계금액') => 계산서.reduce((s, r) => s + r[k], 0)
  for (const [이름, k] of [['총 공급가액', '공급가액'], ['총 세액', '세액'], ['총 합계금액', '합계금액']] as const) {
    const 적힌값 = 표지(이름)
    if (적힌값 === null) 오류.push(`파일에서 '${이름}'을 찾지 못했습니다.`)
    else if (적힌값 !== 합(k)) 오류.push(`'${이름}'이 파일에는 ${적힌값.toLocaleString()}원, 행 합계는 ${합(k).toLocaleString()}원입니다.`)
  }

  if (!계산서.length && !오류.length) 오류.push('계산서가 한 건도 없습니다.')
  if (오류.length) return { ok: false, 오류 }
  const 날짜들 = 계산서.map((r) => r.작성일자).sort()
  return { ok: true, 계산서, 첫날: 날짜들[0], 끝날: 날짜들[날짜들.length - 1], 공급가액합: 합('공급가액') }
}
