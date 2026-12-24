// src/lib/purchase-invoice/suggest.ts
// 계산서의 품목·비고에서 공사 후보를 찾는다. 제안만 한다 — 확정은 사람이 한다.
//
// 점수: 같은 동의 같은 번지 = 10점, 고유 낱말 하나 = 5점. 5점부터 후보로 낸다(기준점수).
// 낱말은 앞에서부터 맞춘다. 가운데 글자까지 맞추면 '크레인', '장비' 같은 말이 엉뚱한 공사에 붙는다.
// 기준과 목록은 2026년 9~12월 실제 계산서로 맞췄다(docs/superpowers/plans/2026-12-24-purchase-invoice-assign.md).

export type 후보공사 = { id: number; 공사명: string }
export type 공사후보 = { 수주_id: number; 점수: number; 단어: string[] }
type 낱말 = { 글: string; 현장말: boolean }
type 색인항목 = { id: number; 조각들: string[]; 낱말들: string[]; 번지들: Set<string>; 동들: Set<string> }
export type 공사색인 = { 항목들: 색인항목[]; 흔한정도: (앞글자: string) => number }

export const 기준점수 = 5
const 최대후보 = 3
/** 이보다 많은 공사에 나오는 낱말은 특정 공사를 가리키지 못한다. */
const 고유한도 = 3

// 낱말 앞에 붙은 지역 이름은 떼고 본다('안산다솜현장' → '다솜현장'). 지역만 같은 것은 단서가 아니다.
const 지역 = ['서울', '경기', '인천', '안양', '안산', '광명', '군포', '의왕', '과천', '평택', '화성', '시흥', '수원', '성남', '용인', '부천', '고양', '금천']
// 이 말로 시작하는 낱말은 공사를 가리키지 않는다(공사 종류·자재·거래 용어·회사 이름).
const 흔한말 = [
  '공사', '전기', '통신', '신설', '증설', '이설', '철거', '교체', '설치', '보수', '보강', '점검', '청소', '용역', '건설', '배전', '선로', '지중', '지상', '지장',
  '전주', '케이블', '접속', '엘보', '종단', '개폐기', '변압기', '맨홀', '핸드홀', '관로', '포장', '저압', '고압', '임시', '일반', '주택', '산업', '가로등', '분전반', '수배전반',
  '외부', '내부', '주변', '노후', '긴급', '고장', '시험', '납품', '외주', '현장', '사용', '장비', '크레인', '지게차', '굴착기', '덤프', '운반', '운송', '교통', '신호',
  '안전', '계좌', '입금', '예금', '은행', '농협', '국민', '신한', '기업', '우리', '하나', '담당', '주식회사', '에스케이', '한국', '정기', '지하차도', '도로', '아파트', '오피스텔', '조립식', '자가용',
]
const 현장꼬리 = /^(동|역|현장|지구|초|중|고)/

const 정리 = (글: string) => 글.normalize('NFKC').toLowerCase()

function 낱말들(글: string): 낱말[] {
  return (정리(글).match(/[가-힣]+/g) ?? []).flatMap((원래) => {
    const 앞 = 지역.find((r) => 원래.startsWith(r))
    const 남은 = 앞 ? 원래.slice(앞.length) : 원래
    if (남은.length < 2 || 흔한말.some((w) => 남은.startsWith(w))) return []
    return [{ 글: 남은, 현장말: 현장꼬리.test(남은.slice(2)) }]
  })
}

/** '가나동12-3번지' → '가나동 12-3'. 규격·계좌 숫자와 섞이지 않게 동 이름이 바로 앞에 있을 때만 번지로 본다. */
function 번지들(글: string): string[] {
  return [...정리(글).matchAll(/([가-힣]{1,4}동)\s*(\d+(?:-\d+)?)(?![\d.]|\s*(?:kw|kv|v|w|공구|단지|차))/g)].map((m) => `${m[1]} ${m[2]}`)
}

/** 공백으로 끊은 조각. 점수가 같은 공사끼리 이름이 더 많이 겹치는 쪽을 앞에 둘 때만 쓴다. */
const 조각내기 = (글: string) => 정리(글).split(/\s+/).filter((t) => t.length >= 2)

function 공통앞(a: string, b: string): string {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return a.slice(0, i)
}

export function 공사색인만들기(공사들: 후보공사[]): 공사색인 {
  const 항목들 = 공사들.map((o) => {
    const 번지 = 번지들(o.공사명)
    return { id: o.id, 조각들: 조각내기(o.공사명), 낱말들: 낱말들(o.공사명).map((w) => w.글), 번지들: new Set(번지), 동들: new Set(번지.map((b) => b.split(' ')[0])) }
  })
  const 기억 = new Map<string, number>()
  return {
    항목들,
    흔한정도: (앞글자) => {
      const 있던값 = 기억.get(앞글자)
      if (있던값 !== undefined) return 있던값
      const n = 항목들.filter((o) => o.낱말들.some((w) => w.startsWith(앞글자))).length
      기억.set(앞글자, n)
      return n
    },
  }
}

/** 계산서에서 공사 단서가 될 글만 모은다. 상호는 넣지 않는다(회사 이름이 공사 이름과 겹친다). */
export function 계산서글(품목: unknown, 비고: string): string {
  const 목록 = (Array.isArray(품목) ? 품목 : []) as { 품목명?: string; 규격?: string; 비고?: string }[]
  return [...목록.flatMap((p) => [p.품목명, p.규격, p.비고]), 비고].filter(Boolean).join(' / ')
}

/** 점수 높은 순, 같으면 이름이 더 많이 겹치는 순, 그것도 같으면 최근에 등록한 공사부터. 단서가 없으면 빈 배열. */
export function 공사후보찾기(글: string, 색인: 공사색인): 공사후보[] {
  const 내낱말 = 낱말들(글)
  const 내번지 = 번지들(글)
  const 내동 = new Set(내번지.map((b) => b.split(' ')[0]))
  const 내조각 = new Set(조각내기(글))
  const 결과: (공사후보 & { 겹침: number })[] = []
  for (const o of 색인.항목들) {
    const 단어 = 내번지.filter((b) => o.번지들.has(b))
    let 점수 = 단어.length ? 10 : 0
    const 맞은말 = new Set<string>()
    for (const w of 내낱말) {
      for (const 상대 of o.낱말들) {
        const 앞 = 공통앞(w.글, 상대)
        // 두 글자는 '다솜동 ↔ 다솜지하차도'처럼 뒤에 동·역·현장이 붙은 땅 이름일 때만 믿는다.
        if (앞.length < 2 || (앞.length === 2 && !w.현장말)) continue
        // 같은 동이라도 번지가 서로 다르면 다른 현장이다.
        if ([...내동].some((d) => d.startsWith(앞) && o.동들.has(d))) continue
        if (색인.흔한정도(앞) <= 고유한도) 맞은말.add(앞)
      }
    }
    점수 += 맞은말.size * 5
    if (점수 >= 기준점수) 결과.push({ 수주_id: o.id, 점수, 단어: [...단어, ...맞은말], 겹침: o.조각들.filter((t) => 내조각.has(t)).length })
  }
  return 결과
    .sort((a, b) => b.점수 - a.점수 || b.겹침 - a.겹침 || b.수주_id - a.수주_id)
    .slice(0, 최대후보)
    .map(({ 수주_id, 점수, 단어 }) => ({ 수주_id, 점수, 단어 }))
}
