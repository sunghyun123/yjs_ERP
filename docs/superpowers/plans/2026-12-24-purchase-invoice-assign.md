# 매입 계산서 공사 지정 (1단계 PR-2) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans로 과제 순서대로 진행한다. 체크박스(`- [ ]`)로 진행을 표시한다.

**목표:** 쌓인 매입 계산서를 ERP에서 공사에 지정하거나 분류하고, 남은 것이 얼마인지 보이게 한다.

**구조:** 상태와 공사 후보는 저장하지 않고 화면을 열 때마다 순수 함수로 계산한다. 저장은 사람의 결정(배정)과 거래처 규칙뿐이다. 배정은 PR-1에서 만든 `매입계산서_배정저장` 함수로만 쓴다. **마이그레이션은 없다.**

**기술:** Next.js 16, Supabase(RLS), vitest, PGlite. 새 패키지 없음.

**설계:** `docs/superpowers/specs/2026-12-24-purchase-invoice-cost-design.md` 4·5·7·8·9장

> ⚠️ **공개 저장소다.** 실제 거래처명·공사명·금액·계좌·이름을 코드·테스트·문서·커밋·PR에 쓰지 않는다.
> ⚠️ **로컬 서버도 운영 DB를 본다.** 화면 확인은 과제 6의 가짜 주소로만 한다. 운영 화면에서 저장·규칙 만들기·지출 추가를 시험하지 않는다.

이 문서의 코드는 기획 세션에서 레포 밖 사본에 넣어 전체 테스트 562개(신규 23개), 타입 검사, 바뀐 파일의 린트, `next build --webpack`을 통과했다. 화면은 지어낸 자료로 확인했다. 운영 DB 저장은 해 보지 않았다.

---

## 공사 후보 기준: 5점

점수는 같은 동·같은 번지 10점, 고유 낱말 하나 5점이다. 저장된 계산서 147장(9~12월)과 수주 691건으로 쟀다.
정답은 계산서 글을 직접 읽어 "ERP에 있는 현장이 적혀 있다"고 본 16장이다. **담당자가 확인한 정답은 아니다.**

| 기준 | 단서 있는 16장 중 정답 공사가 후보에 나옴 | 후보가 모두 틀림 | 단서 없는 131장 중 후보가 뜸 |
|---|---|---|---|
| **5점(채택)** | **16장 (100%)** | **0장** | **1장 (0.8%)** |
| 10점 | 5장 (31%) | 0장 | 0장 |
| 15점 | 0장 | 0장 | 0장 |

- 16장 모두 정답이 첫 번째 후보였다. 한 현장에 공사가 둘인 경우는 둘 중 하나가 먼저 나오면 맞은 것으로 셌다.
- 흔한 말 목록은 같은 자료를 보고 만들었으므로 위 숫자는 새 달보다 좋게 나온 값이다. 목록을 통째로 빼면 16장은 그대로 다 찾고, 잘못 뜨는 후보가 7장(5.3%)이 된다. 마지막에 넣은 `조립식`·`자가용`만 빼면 3장(2.3%)이다.
- 남은 1장은 도시가스 회사 이름이 공사명에도 있는 경우다. 진짜 관련 공사일 수도 있어 그대로 둔다.

**시험 엑셀과 대조 (10~11월, 106장 = 엑셀 107줄. 한 장이 두 줄로 나뉨)**

- 공사번호가 확정된 11줄: 맞음 3줄(27%), 틀림 0줄, 후보 없음 8줄. 8줄은 계산서 글에 현장 단서가 없어 어떤 기준으로도 찾을 수 없다. 금액으로는 확정액의 약 11%만 찾는다. **큰 금액은 여전히 사람이 지정해야 한다.**
- 엑셀에 공사가 비어 있는데 후보가 나온 것은 10장이다. 9장은 글에 현장이 적혀 있고 1장은 위의 불확실한 경우다. 9장 중 1장은 엑셀에서 공용으로 분류돼 있어 담당자 확인이 필요하다.
- 엑셀의 분류를 거래처 규칙으로 옮기면 28개이고, 한 거래처에 분류가 섞인 경우는 없다.
- 규칙과 확정 공사를 모두 옮겼을 때 처리율은 83.9%, 엑셀은 84.7%다. 차이는 위의 공용 분류 1장이 `확인 필요`로 바뀐 몫이다.

---

## 설계 문서에 없어서 여기서 정한 것

1. **거래처 규칙을 만들면 그 계산서에는 배정을 따로 남기지 않는다.** 남기면 나중에 규칙을 고쳐도 그 한 장만 옛 분류로 남는다. 공사 후보가 있는 계산서는 `확인 필요`가 우선이므로 배정도 함께 저장한다.
2. **처리율**은 (확정 + 자동) ÷ 전체이고 금액의 절댓값으로 잰다. 취소 계산서가 있어도 0~100 안에 든다. 내림이라 조금이라도 남으면 100%가 아니다.
3. **나눈 금액의 부호는 계산서와 같아야 한다.** 합은 맞는데 한 공사 비용이 실제보다 커지는 입력을 막는다.
4. **화면의 공사 번호는 `지중no`다.** 회사에서 쓰는 번호가 이 칸에 있다. `공사번호` 칸은 비어 있는 공사가 많아 뒤에 붙여 검색에만 쓴다.
5. **수기 지출은 양수만** 받고 세액은 0이다. 내용의 전화·계좌번호는 업로드와 같은 규칙으로 가린다.

## 구현하면서 바뀐 것 (아래 코드 블록에는 반영하지 않음. 정본은 레포의 코드다)

- 공사 검색 칸에서 Esc를 누르면 지정 창까지 닫혀 나눠 적은 금액이 사라졌다. 검색 목록만 닫히게 했다.
- 메모를 적고 규칙으로 저장하면 메모가 사라졌다. 메모가 있으면 배정도 저장한다(`규칙이면충분`, 테스트 1개 추가 → 전체 563개).

## 파일

| 파일 | 할 일 |
|---|---|
| `src/types/database.ts` | 배정·규칙 표와 저장 함수 타입 추가 |
| `src/lib/purchase-invoice/suggest.ts` + 테스트 | 새로 만듦: 공사 후보 |
| `src/lib/purchase-invoice/status.ts` + 테스트 | 새로 만듦: 상태 판정, 합계, 처리율 |
| `src/lib/purchase-invoice/assignment.ts` + 테스트 | 새로 만듦: 나누기 계산과 검사 |
| `src/lib/purchase-invoice/database.test.ts` | 규칙·수기 지출 DB 테스트 추가 |
| `src/app/(dashboard)/admin/purchases/page.tsx` | 배정·규칙·수주를 함께 읽음 |
| `…/purchases/_components/labels.ts` | 새로 만듦: 표시 문구 |
| `…/purchases/_components/AssignDialog.tsx` | 새로 만듦: 지정·나누기 창 |
| `…/purchases/_components/ManualExpenseDialog.tsx` | 새로 만듦: 계산서 없는 지출 |
| `…/purchases/_components/RulesTab.tsx` | 새로 만듦: 거래처 규칙 탭 |
| `…/purchases/_components/PurchasesClient.tsx` | 전체 교체: 상태 카드, 목록, 탭 |

커밋은 과제마다 하지 않고 과제 7에서 한 번 한다(사용자가 메시지를 확인한다).

---

### 과제 1: 타입과 공사 후보 찾기

- [ ] **1. 브랜치 만들기:** `git switch -c feat/purchase-invoice-assign` (미커밋 문서는 그대로 따라온다)
- [ ] **2. `src/types/database.ts` 고치기**

```diff
@@ -6,4 +6,8 @@
 import type { EquipmentFunctions, EquipmentTables, Json } from '@/lib/equipment/types'
 
+// 매입 계산서 금액이 가는 곳. DB의 check 제약과 같은 목록이다.
+export type 매입분류 = '공사' | '수량배분' | '공용배분' | '공통비' | '투입실적포함'
+export type 매입배분항목 = '3W6W' | '덤프' | '접속' | '크레인'
+
 export type Database = {
   public: {
@@ -648,4 +652,17 @@
         Relationships: []
       }
+      매입계산서_배정: {
+        // 쓰기는 매입계산서_배정저장 함수로만 한다(합계 검사가 거기에 있다).
+        Row: { id: number; 계산서_id: number; 분류: 매입분류; 배분항목: 매입배분항목 | null; 수주_id: number | null; 금액: number; 메모: string; 생성일: string }
+        Insert: Record<string, never>
+        Update: Record<string, never>
+        Relationships: []
+      }
+      매입거래처_규칙: {
+        Row: { id: number; 공급자번호: string; 상호: string; 분류: Exclude<매입분류, '공사'>; 배분항목: 매입배분항목 | null; 생성일: string }
+        Insert: { 공급자번호: string; 상호: string; 분류: Exclude<매입분류, '공사'>; 배분항목: 매입배분항목 | null }
+        Update: { 분류?: Exclude<매입분류, '공사'>; 배분항목?: 매입배분항목 | null }
+        Relationships: []
+      }
       매입계산서_업로드: {
         Row: { id: number; 기간시작: string; 기간끝: string; 전체건수: number; 신규건수: number; 생성일: string }
@@ -658,4 +675,5 @@
     Functions: EquipmentFunctions & {
       매입계산서_올리기: { Args: { p_계산서들: Json; p_기간시작: string; p_기간끝: string }; Returns: Json }
+      매입계산서_배정저장: { Args: { p_계산서_id: number; p_배정들: Json }; Returns: number }
     }
     Enums: Record<string, never>
@@ -721,4 +739,6 @@
 export type 매입계산서Row = Database['public']['Tables']['매입계산서']['Row']
 export type 매입계산서_업로드Row = Database['public']['Tables']['매입계산서_업로드']['Row']
+export type 매입계산서_배정Row = Database['public']['Tables']['매입계산서_배정']['Row']
+export type 매입거래처_규칙Row = Database['public']['Tables']['매입거래처_규칙']['Row']
 export type 자재_드럼Insert     = Database['public']['Tables']['자재_드럼']['Insert']
 export type 자재_드럼기록Insert = Database['public']['Tables']['자재_드럼기록']['Insert']
```

- [ ] **3. 실패하는 테스트 쓰기:** `src/lib/purchase-invoice/suggest.test.ts`

```ts
// 자료는 전부 지어낸 값이다(공개 저장소 — 실제 거래처·공사·금액을 넣지 않는다).
import { describe, expect, it } from 'vitest'
import { 계산서글, 공사색인만들기, 공사후보찾기 } from './suggest'

const 찾기 = (글: string, 공사명들: string[]) =>
  공사후보찾기(글, 공사색인만들기(공사명들.map((공사명, i) => ({ id: i + 1, 공사명 })))).map((c) => c.수주_id)

describe('공사후보찾기', () => {
  it('같은 동 같은 번지를 찾고, 이름이 더 겹치는 공사를 앞에 둔다', () => {
    const 공사들 = ['가온동 12-3 상가 통신공사', '가온동 12-3 홍길동 저압 5kw 신설', '가온동 99 창고 신설']
    expect(찾기('가온동 12-3 상가 통신공사 인력지원', 공사들)).toEqual([1, 2])
    expect(찾기('교통신호수(가온동12-3번지)', 공사들)).toEqual([2, 1])
  })

  it('같은 동이라도 번지가 다르면 후보가 아니다', () => {
    expect(찾기('교통신호수(가온동 513-1번지)', ['가온동 528-1 저압 신설'])).toEqual([])
  })

  it('같은 현장에 공사가 둘이면 둘 다 나온다', () => {
    expect(찾기('안양 누리천현장', ['누리천 산책로 전기공사', '누리천 산책로 가설전기공사', '다솜로 지중화공사'])).toEqual([2, 1])
  })

  it('한 장에 현장이 둘 적혀 있으면 둘 다 나온다', () => {
    expect(찾기('안양누리천, 안산다솜현장 인건비', ['누리천 산책로', '다솜지하차도 조명 교체']).sort()).toEqual([1, 2])
  })

  it('지역 이름과 동·역·현장이 붙어도 땅 이름을 알아본다', () => {
    for (const 글 of ['안산 다솜동 포장공사', '안산 다솜역 지하차도', '안산다솜현장 인건비']) {
      expect(찾기(글, ['다솜지하차도 조명 교체'])).toEqual([1])
    }
  })

  it('흔한 말이나 시 이름만 같으면 후보를 내지 않는다', () => {
    const 공사들 = ['안산 지중 배전선로 건설공사', '크레인 접속 케이블 교체공사']
    expect(찾기('안산 배전 이설공사 케이블 접속 / 크레인사용료 / 농협', 공사들)).toEqual([])
  })

  it('여러 공사에 흔한 낱말은 단서로 치지 않는다', () => {
    expect(찾기('보도블럭(미리내마을)', ['미리내마을 1', '미리내마을 2', '미리내마을 3', '미리내마을 4'])).toEqual([])
  })

  it('규격 숫자를 번지로 읽지 않고, 단서가 없으면 비어 있다', () => {
    const 색인 = 공사색인만들기([{ id: 1, 공사명: '가온동 30 상가' }])
    expect(공사후보찾기('가온동 30kw 분전반', 색인)).toEqual([{ 수주_id: 1, 점수: 5, 단어: ['가온동'] }]) // 동 이름만 단서
    expect(찾기('', ['가온동 12-3 상가'])).toEqual([])
  })

  it('후보는 최대 3개다', () => {
    expect(찾기('가온동 12-3', Array.from({ length: 5 }, () => '가온동 12-3 상가'))).toEqual([5, 4, 3])
  })
})

it('계산서글은 품목명·규격·품목비고·비고만 모은다', () => {
  expect(계산서글([{ 품목명: '전선', 규격: '16C', 수량: '1', 비고: '누리천' }, { 품목명: '관로' }], '메모')).toBe('전선 / 16C / 누리천 / 관로 / 메모')
  expect(계산서글(null, '')).toBe('')
})
```

- [ ] **4. 실패 확인:** `npx vitest run src/lib/purchase-invoice/suggest.test.ts` → `./suggest`를 찾지 못해 실패
- [ ] **5. 구현:** `src/lib/purchase-invoice/suggest.ts`

```ts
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
```

- [ ] **6. 통과 확인:** 같은 명령 → 10개 통과

### 과제 2: 상태 판정과 합계

- [ ] **1. 실패하는 테스트 쓰기:** `src/lib/purchase-invoice/status.test.ts`

```ts
import { describe, expect, it } from 'vitest'
import type { 매입계산서_배정Row, 매입거래처_규칙Row } from '@/types/database'
import { 상태판정, 상태별합계, 처리율, type 계산서상태 } from './status'

const 배정: 매입계산서_배정Row = { id: 1, 계산서_id: 1, 분류: '공통비', 배분항목: null, 수주_id: null, 금액: 1, 메모: '', 생성일: '' }
const 규칙: 매입거래처_규칙Row = { id: 1, 공급자번호: '000-00-00001', 상호: '가나상사', 분류: '공용배분', 배분항목: null, 생성일: '' }
const 후보 = { 수주_id: 1, 점수: 5, 단어: ['누리천'] }

describe('상태판정', () => {
  it('확정 → 확인 필요 → 자동 → 미확인 순서로 정한다', () => {
    expect(상태판정([배정], [후보], 규칙)).toBe('확정')
    expect(상태판정([], [후보], 규칙)).toBe('확인 필요')
    expect(상태판정([], [], 규칙)).toBe('자동')
    expect(상태판정([], [], null)).toBe('미확인')
  })
})

const 장 = (공급가액: number, 상태: 계산서상태) => ({ 공급가액, 상태 })

describe('합계와 처리율', () => {
  it('상태별 합계를 더하면 전체 합계다(취소 계산서 포함)', () => {
    const 목록 = [장(1000, '확정'), 장(-300, '자동'), 장(500, '확인 필요'), 장(70, '미확인'), 장(30, '미확인')]
    const 합 = 상태별합계(목록)
    expect(합['미확인']).toEqual({ 건수: 2, 금액: 100 })
    expect(Object.values(합).reduce((s, v) => s + v.금액, 0)).toBe(목록.reduce((s, r) => s + r.공급가액, 0))
  })

  it('처리율은 취소 계산서가 있어도 0~100이고, 조금이라도 남으면 100이 아니다', () => {
    expect(처리율([장(100, '확정'), 장(-100, '미확인')])).toBe(50)
    expect(처리율([장(1_000_000, '자동'), 장(1, '미확인')])).toBe(99.9)
    expect(처리율([장(5, '자동')])).toBe(100)
    expect(처리율([])).toBeNull()
  })
})
```

- [ ] **2. 실패 확인:** `npx vitest run src/lib/purchase-invoice/status.test.ts` → `./status`를 찾지 못해 실패
- [ ] **3. 구현:** `src/lib/purchase-invoice/status.ts`

```ts
// src/lib/purchase-invoice/status.ts
// 계산서 한 장의 상태와 상태별 합계. 저장하지 않고 볼 때마다 판정한다(규칙을 고치면 과거에도 바로 반영).
import type { 매입계산서_배정Row, 매입거래처_규칙Row } from '@/types/database'
import type { 공사후보 } from './suggest'

export const 상태들 = ['미확인', '확인 필요', '자동', '확정'] as const
export type 계산서상태 = (typeof 상태들)[number]

/** 위가 우선: 사람이 저장한 배정 → 공사 후보 → 거래처 규칙 → 단서 없음. */
export function 상태판정(배정들: 매입계산서_배정Row[], 후보들: 공사후보[], 규칙: 매입거래처_규칙Row | null): 계산서상태 {
  if (배정들.length) return '확정'
  if (후보들.length) return '확인 필요' // 규칙이 있는 업체도 현장명을 적어 보낼 때가 있다
  if (규칙) return '자동'
  return '미확인'
}

type 금액과상태 = { 공급가액: number; 상태: 계산서상태 }

export function 상태별합계(목록: 금액과상태[]): Record<계산서상태, { 건수: number; 금액: number }> {
  const 합 = Object.fromEntries(상태들.map((s) => [s, { 건수: 0, 금액: 0 }])) as Record<계산서상태, { 건수: number; 금액: number }>
  for (const r of 목록) {
    합[r.상태].건수 += 1
    합[r.상태].금액 += r.공급가액
  }
  return 합
}

/**
 * 갈 곳이 정해진 금액의 비율(%). 취소(음수) 계산서가 있어도 0~100 안에 들도록 크기로 잰다.
 * 내림이라 1원이라도 남으면 100%가 되지 않는다. 계산서가 없으면 null(0%와 다르다).
 */
export function 처리율(목록: 금액과상태[]): number | null {
  const 전체 = 목록.reduce((s, r) => s + Math.abs(r.공급가액), 0)
  if (!전체) return null
  const 끝남 = 목록.reduce((s, r) => s + (r.상태 === '확정' || r.상태 === '자동' ? Math.abs(r.공급가액) : 0), 0)
  return Math.floor((끝남 / 전체) * 1000) / 10
}
```

- [ ] **4. 통과 확인:** 같은 명령 → 3개 통과

### 과제 3: 나누기 계산과 검사

- [ ] **1. 실패하는 테스트 쓰기:** `src/lib/purchase-invoice/assignment.test.ts`

```ts
import { describe, expect, it } from 'vitest'
import { 규칙가능, 금액읽기, 남은금액, 빈줄, 저장못하는이유, 저장용, 후보넣기, type 줄 } from './assignment'

const 공사줄 = (키: number, 수주_id: number | null, 금액: string): 줄 => ({ ...빈줄(키, 0), 수주_id, 금액 })

describe('금액', () => {
  it('쉼표와 음수를 읽고, 못 읽으면 0이 아니라 null이다', () => {
    expect(금액읽기('1,234,000')).toBe(1234000)
    expect(금액읽기('-500')).toBe(-500)
    for (const 글 of ['', '-', '12만', '1.5']) expect(금액읽기(글)).toBeNull()
  })

  it('남은 금액을 센다', () => {
    expect(남은금액(1000, [공사줄(0, 1, '700')])).toBe(300)
    expect(남은금액(-1000, [공사줄(0, 1, '-1,000')])).toBe(0)
    expect(남은금액(1000, [공사줄(0, 1, '')])).toBeNull()
  })
})

describe('저장못하는이유', () => {
  it('1원이라도 다르면 막고, 맞으면 통과한다', () => {
    expect(저장못하는이유(1000, [공사줄(0, 1, '700'), 공사줄(1, 2, '299')])).toMatch(/남은 금액이 1원/)
    expect(저장못하는이유(1000, [공사줄(0, 1, '700'), 공사줄(1, 2, '300')])).toBeNull()
  })

  it('빠진 선택, 0원, 반대 부호, 겹친 공사를 막는다', () => {
    expect(저장못하는이유(1000, [])).toMatch(/내용이 없습니다/)
    expect(저장못하는이유(1000, [공사줄(0, null, '1000')])).toMatch(/공사를 골라/)
    expect(저장못하는이유(1000, [{ ...공사줄(0, null, '1000'), 분류: '수량배분' }])).toMatch(/어떤 수량/)
    expect(저장못하는이유(1000, [공사줄(0, 1, '1500'), 공사줄(1, 2, '-500')])).toMatch(/0보다 커야/)
    expect(저장못하는이유(1000, [공사줄(0, 1, '1000'), 공사줄(1, 2, '0')])).toMatch(/0보다 커야/)
    expect(저장못하는이유(-1000, [공사줄(0, 1, '1000')])).toMatch(/음수/)
    expect(저장못하는이유(1000, [공사줄(0, 1, '500'), 공사줄(1, 1, '500')])).toMatch(/같은 공사/)
  })
})

it('저장용은 분류에 맞지 않는 값을 비운다', () => {
  const 줄들: 줄[] = [{ 키: 0, 분류: '공통비', 배분항목: '덤프', 수주_id: 3, 금액: '1,000', 메모: ' 유류 ' }]
  expect(저장용(줄들)).toEqual([{ 분류: '공통비', 배분항목: null, 수주_id: null, 금액: 1000, 메모: '유류' }])
})

describe('후보넣기', () => {
  it('빈 줄을 채우고, 한 줄뿐이면 바꾼다', () => {
    expect(후보넣기([공사줄(0, null, '1000')], 7, 1000)).toEqual([공사줄(0, 7, '1000')])
    expect(후보넣기([공사줄(0, 7, '1000')], 8, 1000)).toEqual([공사줄(0, 8, '1000')])
  })
  it('여러 줄이면 남은 금액으로 더하고, 이미 있는 공사는 그대로 둔다', () => {
    const 두줄 = [공사줄(0, 1, '400'), 공사줄(1, 2, '100')]
    expect(후보넣기(두줄, 3, 1000)).toEqual([...두줄, 공사줄(2, 3, '500')])
    expect(후보넣기(두줄, 2, 1000)).toBe(두줄)
  })
})

it('규칙은 사업자번호가 있고 한 줄이며 특정 공사가 아닐 때만 만든다', () => {
  const 공통: 줄 = { ...공사줄(0, null, '1'), 분류: '공통비' }
  expect(규칙가능('000-00-00001', [공통])).toBe(true)
  expect(규칙가능(null, [공통])).toBe(false)
  expect(규칙가능('000-00-00001', [공사줄(0, 1, '1')])).toBe(false)
  expect(규칙가능('000-00-00001', [공통, { ...공통, 키: 1 }])).toBe(false)
})
```

- [ ] **2. 실패 확인:** `npx vitest run src/lib/purchase-invoice/assignment.test.ts` → `./assignment`를 찾지 못해 실패
- [ ] **3. 구현:** `src/lib/purchase-invoice/assignment.ts`

```ts
// src/lib/purchase-invoice/assignment.ts
// 지정 창에서 나눈 줄들의 계산과 검사. 합계는 DB 함수(매입계산서_배정저장)가 한 번 더 막는다.
import type { 매입계산서_배정Row, 매입분류, 매입배분항목 } from '@/types/database'

export const 분류이름: Record<매입분류, string> = {
  공사: '특정 공사',
  수량배분: '투입실적 수량대로 나눔',
  공용배분: '여러 공사 공용(상용 인일로 나눔)',
  공통비: '공통비(공사와 무관)',
  투입실적포함: '투입실적에 이미 있음(신호수)',
}
export const 배분항목이름: Record<매입배분항목, string> = { '3W6W': '3W·6W', 덤프: '덤프', 접속: '접속', 크레인: '크레인' }

export type 줄 = { 키: number; 분류: 매입분류; 배분항목: 매입배분항목 | null; 수주_id: number | null; 금액: string; 메모: string }
export type 저장할배정 = { 분류: 매입분류; 배분항목: 매입배분항목 | null; 수주_id: number | null; 금액: number; 메모: string }

/** 숫자가 아니면 null. 0으로 바꾸면 '못 읽음'이 '0원'으로 저장된다. */
export function 금액읽기(글: string): number | null {
  const s = 글.replace(/[,\s]/g, '')
  return /^-?\d+$/.test(s) ? Number(s) : null
}
export const 금액쓰기 = (n: number) => n.toLocaleString('ko-KR')

export const 빈줄 = (키: number, 금액: number): 줄 =>
  ({ 키, 분류: '공사', 배분항목: null, 수주_id: null, 금액: 금액쓰기(금액), 메모: '' })

export const 배정을줄로 = (배정들: 매입계산서_배정Row[]): 줄[] =>
  배정들.map((b, i) => ({ 키: i, 분류: b.분류, 배분항목: b.배분항목, 수주_id: b.수주_id, 금액: 금액쓰기(b.금액), 메모: b.메모 }))

/** 못 읽은 금액이 있으면 null(남은 금액을 말할 수 없다). */
export function 남은금액(공급가액: number, 줄들: 줄[]): number | null {
  let 남음 = 공급가액
  for (const z of 줄들) {
    const n = 금액읽기(z.금액)
    if (n === null) return null
    남음 -= n
  }
  return 남음
}

/** 저장을 막을 이유. 없으면 null. */
export function 저장못하는이유(공급가액: number, 줄들: 줄[]): string | null {
  if (!줄들.length) return '지정할 내용이 없습니다.'
  for (const z of 줄들) {
    if (z.분류 === '공사' && z.수주_id === null) return '공사를 골라 주세요.'
    if (z.분류 === '수량배분' && z.배분항목 === null) return '어떤 수량으로 나눌지 골라 주세요.'
    const n = 금액읽기(z.금액)
    if (n === null) return '금액은 숫자로 적어 주세요.'
    // 부호가 다르면 합은 맞아도 한 공사 비용이 실제보다 커진다.
    if (공급가액 !== 0 && n * 공급가액 <= 0) return 공급가액 > 0 ? '금액은 0보다 커야 합니다.' : '취소 계산서라 금액은 음수여야 합니다.'
  }
  const 공사들 = 줄들.flatMap((z) => (z.분류 === '공사' ? [z.수주_id] : []))
  if (new Set(공사들).size !== 공사들.length) return '같은 공사가 두 줄에 있습니다.'
  const 남음 = 남은금액(공급가액, 줄들)
  if (남음 !== 0) return `남은 금액이 ${금액쓰기(남음 ?? 0)}원입니다. 0원이어야 저장됩니다.`
  return null
}

/** 저장못하는이유가 null일 때만 부른다. 분류에 맞지 않는 값은 여기서 비운다(DB check와 같은 규칙). */
export const 저장용 = (줄들: 줄[]): 저장할배정[] =>
  줄들.map((z) => ({
    분류: z.분류,
    배분항목: z.분류 === '수량배분' ? z.배분항목 : null,
    수주_id: z.분류 === '공사' ? z.수주_id : null,
    금액: 금액읽기(z.금액)!,
    메모: z.메모.trim(),
  }))

/** 후보를 눌렀을 때: 공사가 빈 줄을 채우고, 한 줄뿐이면 그 줄을 바꾸고, 여러 줄이면 남은 금액으로 줄을 더한다. */
export function 후보넣기(줄들: 줄[], 수주_id: number, 공급가액: number): 줄[] {
  if (줄들.some((z) => z.분류 === '공사' && z.수주_id === 수주_id)) return 줄들
  const 빈칸 = 줄들.findIndex((z) => z.분류 === '공사' && z.수주_id === null)
  const 자리 = 빈칸 >= 0 ? 빈칸 : 줄들.length === 1 ? 0 : -1
  if (자리 >= 0) return 줄들.map((z, i) => (i === 자리 ? { ...z, 분류: '공사', 배분항목: null, 수주_id } : z))
  return [...줄들, { ...빈줄(다음키(줄들), 남은금액(공급가액, 줄들) ?? 0), 수주_id }]
}
export const 다음키 = (줄들: 줄[]) => Math.max(-1, ...줄들.map((z) => z.키)) + 1

/** 거래처 규칙은 줄이 하나이고 특정 공사가 아닐 때만 만들 수 있다. 수기 지출은 사업자번호가 없다. */
export const 규칙가능 = (공급자번호: string | null, 줄들: 줄[]) =>
  !!공급자번호 && 줄들.length === 1 && 줄들[0].분류 !== '공사'
```

- [ ] **4. 통과 확인:** 같은 명령 → 8개 통과

### 과제 4: 규칙과 수기 지출의 DB 테스트

DB는 PR-1에서 이미 만들어졌다. 화면이 기대는 동작(규칙 덮어쓰기, 직원 거절, 지출 삭제 때 배정도 삭제)을 고정하는 테스트라 처음부터 통과한다.

- [ ] **1. `src/lib/purchase-invoice/database.test.ts` 맨 아래에 추가**

```ts
describe('거래처 규칙과 수기 지출', () => {
  const 규칙저장 = (분류: string, 배분항목: string | null) => db.query(
    `insert into public.매입거래처_규칙(공급자번호,상호,분류,배분항목) values ('000-00-00001','가나상사',$1,$2)
     on conflict (공급자번호) do update set 분류=excluded.분류, 배분항목=excluded.배분항목, 상호=excluded.상호`, [분류, 배분항목])

  it('같은 거래처를 다시 저장하면 규칙이 바뀌고, 짝이 안 맞거나 공사 분류면 거절한다', async () => {
    await asUser(관리자, async () => {
      await 규칙저장('공통비', null)
      await 규칙저장('수량배분', '덤프')
      expect((await db.query('select 분류, 배분항목 from public.매입거래처_규칙')).rows).toEqual([{ 분류: '수량배분', 배분항목: '덤프' }])
      await 실패기대(() => 규칙저장('수량배분', null), /매입거래처_규칙_짝/)
      await 실패기대(() => 규칙저장('공사', null), /check/)
    })
    await expect(asUser(직원, () => 규칙저장('공통비', null))).rejects.toThrow(/row-level security/)
  })

  it('수기 지출을 지우면 배정도 함께 지워지고 기록이 남는다', async () => {
    await asUser(관리자, async () => {
      await db.exec("insert into public.매입계산서(출처,작성일자,상호,공급가액,합계금액,종류) values ('수기','2026-01-02','가나단체',500,500,'수기')")
      await 배정저장(await 첫id(), [{ 분류: '공사', 수주_id: 1, 금액: 500 }])
      expect((await db.query('delete from public.매입계산서 returning id')).rows).toHaveLength(1)
      expect(await 개수('매입계산서_배정')).toBe(0)
      await db.exec('reset role')
      expect((await db.query("select table_name, operation from public.audit_log where operation='DELETE' order by table_name")).rows)
        .toEqual([{ table_name: '매입계산서', operation: 'DELETE' }, { table_name: '매입계산서_배정', operation: 'DELETE' }])
    })
  })
})
```

- [ ] **2. 확인:** `npx vitest run src/lib/purchase-invoice/database.test.ts` → 모두 통과

### 과제 5: 화면

- [ ] **1. `_components/labels.ts` 만들기**

```ts
import { 계산서글, type 공사후보 } from '@/lib/purchase-invoice/suggest'
import { 분류이름, 배분항목이름 } from '@/lib/purchase-invoice/assignment'
import type { 계산서상태 } from '@/lib/purchase-invoice/status'
import type { 매입거래처_규칙Row, 매입계산서_배정Row, 매입계산서Row } from '@/types/database'

export type 공사 = { id: number; 공사번호: string | null; 지중no: string; 공사명: string }
export type 판정된계산서 = 매입계산서Row & {
  상태: 계산서상태
  배정들: 매입계산서_배정Row[]
  규칙: 매입거래처_규칙Row | null
  후보들: 공사후보[]
}

export const 상태색: Record<계산서상태, string> = {
  미확인: 'bg-red-50 text-red-700',
  '확인 필요': 'bg-amber-50 text-amber-700',
  자동: 'bg-blue-50 text-blue-700',
  확정: 'bg-green-50 text-green-700',
}

/** 이름이 같은 공사가 있어 번호(지중no)를 앞에 붙인다. 공사번호는 검색에 걸리도록 뒤에 둔다. */
export const 공사표시 = (o: 공사 | undefined) => (o ? `[${o.지중no}] ${o.공사명}${o.공사번호 ? ` · ${o.공사번호}` : ''}` : '찾을 수 없는 공사')

export function 품목요약(품목: 매입계산서Row['품목']): string {
  const 목록 = Array.isArray(품목) ? 품목 : []
  const 첫째 = 계산서글(목록.slice(0, 1), '')
  return 목록.length > 1 ? `${첫째} 외 ${목록.length - 1}건` : 첫째
}

export const 갈곳 = (r: Pick<매입계산서_배정Row, '분류' | '배분항목'>) =>
  r.배분항목 ? `${배분항목이름[r.배분항목]} 수량대로` : 분류이름[r.분류]

/** 목록의 '공사' 칸. */
export function 지정요약(r: 판정된계산서, 공사맵: Map<number, 공사>): string {
  if (r.상태 === '확정') {
    const b = r.배정들[0]
    const 첫째 = b.수주_id !== null ? 공사표시(공사맵.get(b.수주_id)) : 갈곳(b)
    return r.배정들.length > 1 ? `${첫째} 외 ${r.배정들.length - 1}줄` : 첫째
  }
  if (r.상태 === '확인 필요') return `후보: ${공사표시(공사맵.get(r.후보들[0].수주_id))}${r.후보들.length > 1 ? ` 외 ${r.후보들.length - 1}` : ''}`
  if (r.상태 === '자동' && r.규칙) return 갈곳(r.규칙)
  return ''
}
```

- [ ] **2. `_components/AssignDialog.tsx` 만들기**

```tsx
'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  규칙가능, 금액쓰기, 남은금액, 다음키, 배분항목이름, 배정을줄로, 분류이름, 빈줄, 저장못하는이유, 저장용, 후보넣기, type 줄,
} from '@/lib/purchase-invoice/assignment'
import { 계산서글 } from '@/lib/purchase-invoice/suggest'
import type { 매입분류, 매입배분항목 } from '@/types/database'
import { SearchableSelect } from '../../../orders/_components/SearchableSelect'
import { 공사표시, type 공사, type 판정된계산서 } from './labels'

const 칸 = 'h-9 rounded-md border border-gray-200 bg-white px-2 text-sm'

interface Props {
  계산서: 판정된계산서
  공사들: 공사[]
  /** 이 거래처의 다른 계산서 중 규칙을 만들면 '자동'이 될 것의 수 */
  함께바뀔건수: number
  onClose: () => void
}

function 처음줄(r: 판정된계산서): 줄[] {
  if (r.배정들.length) return 배정을줄로(r.배정들)
  if (r.상태 === '자동' && r.규칙) return [{ ...빈줄(0, r.공급가액), 분류: r.규칙.분류, 배분항목: r.규칙.배분항목 }]
  return [빈줄(0, r.공급가액)]
}

export function AssignDialog({ 계산서: r, 공사들, 함께바뀔건수, onClose }: Props) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [줄들, set줄들] = useState<줄[]>(() => 처음줄(r))
  const [규칙으로, set규칙으로] = useState(false)
  const [saving, setSaving] = useState(false)
  const [오류, set오류] = useState<string | null>(null)

  const 공사맵 = useMemo(() => new Map(공사들.map((o) => [o.id, o])), [공사들])
  const 옵션 = useMemo(() => 공사들.map((o) => ({ id: o.id, 거래처명: 공사표시(o) })), [공사들])
  const 남음 = 남은금액(r.공급가액, 줄들)
  const 이유 = 저장못하는이유(r.공급가액, 줄들)
  const 규칙칸 = 규칙가능(r.공급자번호, 줄들)
  const 규칙만들기 = 규칙칸 && 규칙으로

  const 고치기 = (키: number, 바꿈: Partial<줄>) => set줄들((prev) => prev.map((z) => (z.키 === 키 ? { ...z, ...바꿈 } : z)))

  const 끝내기 = () => { router.refresh(); onClose() }

  /** 빈 배열이면 저장된 배정을 지워 자동 판정으로 되돌린다. */
  const 배정저장 = async (배정들: ReturnType<typeof 저장용>) => {
    const { error } = await supabase.rpc('매입계산서_배정저장', { p_계산서_id: r.id, p_배정들: 배정들 })
    return error?.message ?? null
  }

  const handleSave = async () => {
    if (이유) return
    setSaving(true); set오류(null)
    const 배정들 = 저장용(줄들)
    if (규칙만들기 && r.공급자번호 && 배정들[0].분류 !== '공사') {
      const { data, error } = await supabase.from('매입거래처_규칙')
        .upsert({ 공급자번호: r.공급자번호, 상호: r.상호, 분류: 배정들[0].분류, 배분항목: 배정들[0].배분항목 }, { onConflict: '공급자번호' })
        .select('id')
      if (error || !data?.length) {
        setSaving(false); set오류(`저장하지 못했습니다. 아무것도 바뀌지 않았습니다. (${error?.message ?? '권한 없음'})`); return
      }
    }
    // 규칙이 이 계산서에도 적용되면 배정을 따로 남기지 않는다. 남기면 나중에 규칙을 고쳐도 이 계산서만 옛 분류로 남는다.
    // 공사 후보가 있는 계산서는 규칙보다 '확인 필요'가 우선이라 배정까지 저장해야 끝난다.
    const 규칙으로충분 = 규칙만들기 && !r.후보들.length
    const 실패 = 규칙으로충분 && !r.배정들.length ? null : await 배정저장(규칙으로충분 ? [] : 배정들)
    setSaving(false)
    if (실패) {
      set오류(규칙만들기
        ? `거래처 규칙은 저장됐지만 이 계산서 지정은 저장하지 못했습니다. 다시 저장해 주세요. (${실패})`
        : `저장하지 못했습니다. 이전 지정이 그대로 남아 있습니다. (${실패})`)
      if (규칙만들기) router.refresh()
      return
    }
    끝내기()
  }

  const handleReset = async () => {
    setSaving(true); set오류(null)
    const 실패 = await 배정저장([])
    setSaving(false)
    if (실패) { set오류(`되돌리지 못했습니다. (${실패})`); return }
    끝내기()
  }

  const handleDelete = async () => {
    if (!window.confirm('이 지출을 지울까요? 지정한 공사도 함께 지워집니다.')) return
    setSaving(true); set오류(null)
    // 권한이 없으면 오류 없이 0행이 온다. 지워진 행을 돌려받아 확인한다.
    const { data, error } = await supabase.from('매입계산서').delete().eq('id', r.id).select('id')
    setSaving(false)
    if (error || !data?.length) { set오류(`지우지 못했습니다. (${error?.message ?? '권한 없음'})`); return }
    끝내기()
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{r.상호} · {금액쓰기(r.공급가액)}원</DialogTitle>
          <DialogDescription>{r.작성일자} · {계산서글(r.품목, r.비고) || '품목·비고 없음'}</DialogDescription>
        </DialogHeader>

        {r.후보들.length > 0 && (
          <div>
            <p className="text-xs text-gray-500">글에서 찾은 공사 (맞는지 확인하고 눌러 주세요)</p>
            <div className="mt-1.5 flex flex-col gap-1.5">
              {r.후보들.map((c) => (
                <button
                  key={c.수주_id} type="button" disabled={saving}
                  onClick={() => set줄들((prev) => 후보넣기(prev, c.수주_id, r.공급가액))}
                  className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-left text-sm hover:bg-amber-100"
                >
                  {공사표시(공사맵.get(c.수주_id))}
                  <span className="ml-2 text-xs text-amber-700">찾은 단어: {c.단어.join(', ')}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          {줄들.map((z) => (
            <div key={z.키} className="space-y-2 rounded-lg border border-gray-200 p-3">
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="분류" className={칸} value={z.분류} disabled={saving}
                  onChange={(e) => 고치기(z.키, { 분류: e.target.value as 매입분류, 배분항목: null, 수주_id: null })}
                >
                  {Object.entries(분류이름).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                {z.분류 === '수량배분' && (
                  <select
                    aria-label="나눌 수량" className={칸} value={z.배분항목 ?? ''} disabled={saving}
                    onChange={(e) => 고치기(z.키, { 배분항목: (e.target.value || null) as 매입배분항목 | null })}
                  >
                    <option value="">수량 고르기</option>
                    {Object.entries(배분항목이름).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                )}
                <Input
                  aria-label="금액" inputMode="numeric" className="h-9 w-36 text-right" value={z.금액} disabled={saving}
                  onChange={(e) => 고치기(z.키, { 금액: e.target.value })}
                />
                {줄들.length > 1 && (
                  <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => set줄들((prev) => prev.filter((x) => x.키 !== z.키))}>
                    줄 빼기
                  </Button>
                )}
              </div>
              {z.분류 === '공사' && (
                <SearchableSelect options={옵션} value={z.수주_id} placeholder="공사번호나 공사명으로 검색..." onChange={(id) => 고치기(z.키, { 수주_id: id })} />
              )}
              <Input
                aria-label="메모" className="h-9" placeholder="메모 (선택)" value={z.메모} disabled={saving}
                onChange={(e) => 고치기(z.키, { 메모: e.target.value })}
              />
            </div>
          ))}
          <div className="flex items-center justify-between">
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => set줄들((prev) => [...prev, 빈줄(다음키(prev), 남음 ?? 0)])}>
              줄 추가해서 나누기
            </Button>
            <span className={남음 === 0 ? 'text-sm text-gray-500' : 'text-sm font-medium text-red-600'}>
              남은 금액 {남음 === null ? '계산할 수 없음' : `${금액쓰기(남음)}원`}
            </span>
          </div>
        </div>

        {규칙칸 && (
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5" checked={규칙으로} disabled={saving} onChange={(e) => set규칙으로(e.target.checked)} />
            <span>
              이 거래처는 앞으로도 이렇게
              <span className="block text-xs text-gray-500">
                {함께바뀔건수 > 0 ? `아직 지정하지 않은 이 거래처의 다른 계산서 ${함께바뀔건수}건에도 바로 적용됩니다.` : '다음에 올리는 계산서부터 자동으로 분류됩니다.'}
              </span>
            </span>
          </label>
        )}

        {오류 && <p role="alert" className="text-sm text-red-600">{오류}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          {r.출처 === '수기' && <Button type="button" variant="ghost" size="sm" className="mr-auto text-red-600" disabled={saving} onClick={handleDelete}>지출 지우기</Button>}
          {r.배정들.length > 0 && <Button type="button" variant="outline" size="sm" disabled={saving} onClick={handleReset}>지정 취소</Button>}
          {이유 && <span className="text-xs text-gray-500">{이유}</span>}
          <Button type="button" size="sm" disabled={saving || !!이유} onClick={handleSave}>{saving ? '저장 중...' : '저장'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **3. `_components/ManualExpenseDialog.tsx` 만들기**

```tsx
'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { 금액쓰기, 금액읽기 } from '@/lib/purchase-invoice/assignment'
import { 가리기 } from '@/lib/purchase-invoice/mask'
import type { 매입계산서Row } from '@/types/database'

interface Props {
  계산서들: 매입계산서Row[]
  onClose: () => void
  /** 저장한 지출이 보이도록 그 달로 옮긴다. */
  onSaved: (달: string) => void
}

export function ManualExpenseDialog({ 계산서들, onClose, onSaved }: Props) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [날짜, set날짜] = useState('')
  const [지급처, set지급처] = useState('')
  const [금액글, set금액글] = useState('')
  const [내용, set내용] = useState('')
  const [saving, setSaving] = useState(false)
  const [오류, set오류] = useState<string | null>(null)

  const 금액 = 금액읽기(금액글)
  const 채움 = !!날짜 && !!지급처.trim() && !!내용.trim() && 금액 !== null && 금액 > 0
  // 계산서가 이미 올라온 지출을 또 적으면 비용이 두 번 잡힌다. 부가세를 넣고 적는 경우까지 본다.
  const 겹침 = 금액 === null || !날짜 ? [] : 계산서들.filter((r) =>
    r.작성일자.slice(0, 7) === 날짜.slice(0, 7) && (r.공급가액 === 금액 || r.합계금액 === 금액))

  const handleSave = async () => {
    if (!채움 || 금액 === null) return
    setSaving(true); set오류(null)
    const 품목명 = 가리기(내용.trim())
    const { data, error } = await supabase.from('매입계산서').insert({
      출처: '수기', 작성일자: 날짜, 상호: 지급처.trim(), 공급가액: 금액, 세액: 0, 합계금액: 금액, 종류: '수기',
      품목: [{ 품목명, 규격: '', 수량: '', 공급가액: 금액, 비고: '' }],
    }).select('id')
    setSaving(false)
    if (error || !data?.length) { set오류(`저장하지 못했습니다. (${error?.message ?? '권한 없음'})`); return }
    onSaved(날짜.slice(0, 7))
    router.refresh()
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>계산서 없는 지출 추가</DialogTitle>
          <DialogDescription>세금계산서를 받지 않고 지급한 돈만 적습니다. 저장한 뒤 목록에서 눌러 공사를 지정합니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm text-gray-700">날짜
            <Input type="date" max="9999-12-31" className="mt-1 h-9" value={날짜} disabled={saving} onChange={(e) => set날짜(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-700">지급처
            <Input className="mt-1 h-9" value={지급처} disabled={saving} onChange={(e) => set지급처(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-700">금액 (원)
            <Input inputMode="numeric" className="mt-1 h-9" value={금액글} disabled={saving} onChange={(e) => set금액글(e.target.value)} />
          </label>
          <label className="block text-sm text-gray-700">내용
            <Input className="mt-1 h-9" value={내용} disabled={saving} onChange={(e) => set내용(e.target.value)} />
          </label>
        </div>
        {겹침.length > 0 && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-700">
            같은 달에 금액이 같은 자료가 있습니다: {겹침.slice(0, 3).map((r) => `${r.작성일자} ${r.상호} ${금액쓰기(r.공급가액)}원`).join(', ')}. 같은 지출이면 저장하지 마세요.
          </p>
        )}
        {오류 && <p role="alert" className="text-sm text-red-600">{오류}</p>}
        <div className="flex justify-end">
          <Button type="button" size="sm" disabled={saving || !채움} onClick={handleSave}>{saving ? '저장 중...' : '저장'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **4. `_components/RulesTab.tsx` 만들기**

```tsx
'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { 배분항목이름, 분류이름 } from '@/lib/purchase-invoice/assignment'
import type { 매입거래처_규칙Row, 매입배분항목 } from '@/types/database'

// 분류와 배분항목을 한 번에 고른다. 따로 고르면 '수량배분인데 항목이 없는' 중간 상태가 생긴다.
const 선택지 = [
  ...Object.entries(배분항목이름).map(([k, v]) => ({ 값: `수량배분:${k}`, 글: `${v} 수량대로 나눔` })),
  ...(['공용배분', '공통비', '투입실적포함'] as const).map((k) => ({ 값: `${k}:`, 글: 분류이름[k] })),
]
const 값으로 = (r: 매입거래처_규칙Row) => `${r.분류}:${r.배분항목 ?? ''}`

export function RulesTab({ 규칙들, 자동건수 }: { 규칙들: 매입거래처_규칙Row[]; 자동건수: Map<string, number> }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [저장중, set저장중] = useState<number | null>(null)
  const [알림, set알림] = useState<{ ok: boolean; msg: string } | null>(null)

  // 권한이 없으면 오류 없이 0행이 온다. 바뀐 행을 돌려받아 확인한다.
  const 마무리 = (r: { data: { id: number }[] | null; error: { message: string } | null }, 한일: '수정' | '삭제') => {
    set저장중(null)
    if (r.error || !r.data?.length) { set알림({ ok: false, msg: `${한일}하지 못했습니다. (${r.error?.message ?? '권한 없음'})` }); return }
    set알림({ ok: true, msg: `${한일}했습니다. 확정하지 않은 과거 계산서에도 바로 반영됩니다.` })
    router.refresh()
  }

  const handleChange = async (r: 매입거래처_규칙Row, 값: string) => {
    const [분류, 배분항목] = 값.split(':')
    set저장중(r.id); set알림(null)
    마무리(await supabase.from('매입거래처_규칙')
      .update({ 분류: 분류 as 매입거래처_규칙Row['분류'], 배분항목: (배분항목 || null) as 매입배분항목 | null })
      .eq('id', r.id).select('id'), '수정')
  }

  const handleDelete = async (r: 매입거래처_규칙Row) => {
    if (!window.confirm(`'${r.상호}' 규칙을 지울까요? 자동으로 분류되던 계산서가 다시 '미확인'이 됩니다.`)) return
    set저장중(r.id); set알림(null)
    마무리(await supabase.from('매입거래처_규칙').delete().eq('id', r.id).select('id'), '삭제')
  }

  return (
    <section className="rounded-xl bg-white p-5 shadow-sm">
      <p className="text-xs text-gray-500">규칙은 계산서를 지정할 때 &lsquo;이 거래처는 앞으로도 이렇게&rsquo;를 체크하면 생깁니다. 직접 확정한 계산서는 규칙을 고쳐도 바뀌지 않습니다.</p>
      {알림 && <p role="status" className={알림.ok ? 'mt-3 text-sm text-green-600' : 'mt-3 text-sm text-red-600'}>{알림.msg}</p>}
      {규칙들.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-400">아직 규칙이 없습니다.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-gray-500">
                <th className="py-2 pr-3 font-medium">거래처</th>
                <th className="py-2 pr-3 font-medium">분류</th>
                <th className="py-2 pr-3 text-right font-medium">자동으로 분류된 계산서</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {규칙들.map((r) => (
                <tr key={r.id} className="border-b border-gray-100">
                  <td className="py-2 pr-3 text-gray-900">{r.상호}</td>
                  <td className="py-2 pr-3">
                    <select
                      aria-label={`${r.상호} 분류`} className="h-9 rounded-md border border-gray-200 bg-white px-2 text-sm"
                      value={값으로(r)} disabled={저장중 !== null} onChange={(e) => handleChange(r, e.target.value)}
                    >
                      {선택지.map((o) => <option key={o.값} value={o.값}>{o.글}</option>)}
                    </select>
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums text-gray-600">{자동건수.get(r.공급자번호) ?? 0}건</td>
                  <td className="py-2 text-right">
                    <Button type="button" variant="ghost" size="sm" className="text-red-600" disabled={저장중 !== null} onClick={() => handleDelete(r)}>지우기</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
```

- [ ] **5. `_components/PurchasesClient.tsx` 전체 교체**

```tsx
'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { 달상태판정, type 달상태 } from '@/lib/purchase-invoice/month-status'
import { 상태들, 상태별합계, 상태판정, 처리율, type 계산서상태 } from '@/lib/purchase-invoice/status'
import { 계산서글, 공사색인만들기, 공사후보찾기 } from '@/lib/purchase-invoice/suggest'
import type { 매입거래처_규칙Row, 매입계산서_배정Row, 매입계산서_업로드Row, 매입계산서Row } from '@/types/database'
import { AssignDialog } from './AssignDialog'
import { ManualExpenseDialog } from './ManualExpenseDialog'
import { RulesTab } from './RulesTab'
import { UploadPanel } from './UploadPanel'
import { 상태색, 지정요약, 품목요약, type 공사, type 판정된계산서 } from './labels'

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
  이번달: string
}

export function PurchasesClient({ 계산서들, 업로드들, 배정들, 규칙들, 공사들, 이번달 }: Props) {
  const [탭, set탭] = useState<'계산서' | '규칙'>('계산서')
  const [달, set달] = useState(이번달)
  const [볼상태, set볼상태] = useState<계산서상태[]>(['미확인', '확인 필요'])
  const [고른id, set고른id] = useState<number | null>(null)
  const [수기열림, set수기열림] = useState(false)

  const 저장된승인번호 = useMemo(() => new Set(계산서들.flatMap((r) => r.승인번호 ?? [])), [계산서들])
  const 공사맵 = useMemo(() => new Map(공사들.map((o) => [o.id, o])), [공사들])
  const 색인 = useMemo(() => 공사색인만들기(공사들), [공사들])

  const 판정된것 = useMemo<판정된계산서[]>(() => {
    const 배정맵 = new Map<number, 매입계산서_배정Row[]>()
    for (const b of 배정들) 배정맵.set(b.계산서_id, [...(배정맵.get(b.계산서_id) ?? []), b])
    const 규칙맵 = new Map(규칙들.map((k) => [k.공급자번호, k]))
    return 계산서들.map((r) => {
      const 내배정 = 배정맵.get(r.id) ?? []
      const 규칙 = (r.공급자번호 && 규칙맵.get(r.공급자번호)) || null
      const 후보들 = 공사후보찾기(계산서글(r.품목, r.비고), 색인)
      return { ...r, 배정들: 내배정, 규칙, 후보들, 상태: 상태판정(내배정, 후보들, 규칙) }
    })
  }, [계산서들, 배정들, 규칙들, 색인])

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

      <div className="flex gap-2">
        {([['계산서', '계산서'], ['규칙', `거래처 규칙 (${규칙들.length})`]] as const).map(([값, 글]) => (
          <button
            key={값} type="button" aria-pressed={탭 === 값} onClick={() => set탭(값)}
            className={cn('rounded-md px-3 py-1.5 text-sm font-medium', 탭 === 값 ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 shadow-sm')}
          >
            {글}
          </button>
        ))}
      </div>

      {탭 === '규칙' && <RulesTab 규칙들={규칙들} 자동건수={자동건수} />}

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
          key={고른것.id} 계산서={고른것} 공사들={공사들}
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
```

- [ ] **6. `page.tsx` 고치기**

```diff
@@ -2,6 +2,7 @@
 import { fetchAllRows } from '@/lib/supabase/fetch-all'
 import { partsKST } from '@/lib/kst'
-import type { 매입계산서Row, 매입계산서_업로드Row } from '@/types/database'
+import type { 매입거래처_규칙Row, 매입계산서_배정Row, 매입계산서_업로드Row, 매입계산서Row } from '@/types/database'
 import { PurchasesClient } from './_components/PurchasesClient'
+import type { 공사 } from './_components/labels'
 
 export const metadata = { title: '매입 계산서 | 영전사 ERP' }
@@ -9,11 +10,17 @@
 export default async function Page() {
   const supabase = await createClient()
-  let 자료: { 계산서들: 매입계산서Row[]; 업로드들: 매입계산서_업로드Row[] } | null = null
+  let 자료: {
+    계산서들: 매입계산서Row[]; 업로드들: 매입계산서_업로드Row[]
+    배정들: 매입계산서_배정Row[]; 규칙들: 매입거래처_규칙Row[]; 공사들: 공사[]
+  } | null = null
   try {
-    const [계산서들, 업로드들] = await Promise.all([
+    const [계산서들, 업로드들, 배정들, 규칙들, 공사들] = await Promise.all([
       fetchAllRows<매입계산서Row>('매입 계산서', (from, to) => supabase.from('매입계산서').select().order('id').range(from, to)),
       fetchAllRows<매입계산서_업로드Row>('업로드 기록', (from, to) => supabase.from('매입계산서_업로드').select().order('id').range(from, to)),
+      fetchAllRows<매입계산서_배정Row>('계산서 지정', (from, to) => supabase.from('매입계산서_배정').select().order('id').range(from, to)),
+      fetchAllRows<매입거래처_규칙Row>('거래처 규칙', (from, to) => supabase.from('매입거래처_규칙').select().order('id').range(from, to)),
+      fetchAllRows<공사>('공사', (from, to) => supabase.from('수주').select('id, 공사번호, 지중no, 공사명').order('id', { ascending: false }).range(from, to).returns<공사[]>()),
     ])
-    자료 = { 계산서들, 업로드들 }
+    자료 = { 계산서들, 업로드들, 배정들, 규칙들, 공사들 }
   } catch (e) {
     // 조회 실패를 빈 목록으로 바꾸지 않는다. '매입 0원'과 구분돼야 한다.
```

### 과제 6: 확인

- [ ] **1. 자동 검사 (동시에 돌려도 된다)**
  - `npx vitest run` → 562개 통과
  - `npx tsc --noEmit` → 오류 없음
  - `npx eslint src/lib/purchase-invoice "src/app/(dashboard)/admin/purchases" src/types/database.ts` → 오류 없음
- [ ] **2. 지어낸 자료로 화면 띄우기.** 임시 파일 `src/app/preview-purchases/page.tsx`를 만든다. **커밋하지 않는다.**

```tsx
import { PurchasesClient } from '../(dashboard)/admin/purchases/_components/PurchasesClient'
const g = (id: number, 상호: string, 공급가액: number, 품목명: string, 비고 = '', 번호: string | null = '000-00-0000' + id, 출처: '홈택스' | '수기' = '홈택스') => ({ id, 출처, 승인번호: 출처 === '수기' ? null : 'T' + id, 작성일자: '2026-01-10', 발급일자: null, 공급자번호: 번호, 상호, 공급가액, 세액: 0, 합계금액: 공급가액, 종류: 출처 === '수기' ? '수기' : '세금계산서 / 일반', 품목: [{ 품목명, 규격: '', 수량: '', 공급가액, 비고: '' }], 비고, 생성일: '' })
export default function P() {
  return <div className="p-6"><PurchasesClient 이번달="2026-01" 업로드들={[]} 
    계산서들={[g(1, '가나전선', 1000000, '전선'), g(2, '다라설비', 500000, '누리천현장 인건비'), g(3, '마바덤프', 300000, '덤프'), g(4, '사아단체', 90000, '신호수', '', null, '수기'), g(5, '가나전선', 200000, '관로', '', '000-00-00001')]}
    배정들={[]} 규칙들={[{ id: 1, 공급자번호: '000-00-00003', 상호: '마바덤프', 분류: '수량배분', 배분항목: '덤프', 생성일: '' }]}
    공사들={[{ id: 1, 공사번호: null, 지중no: 'TT-1', 공사명: '누리천 전기공사' }, { id: 2, 공사번호: '9-2', 지중no: 'TT-2', 공사명: '누리천 가설전기공사' }]} /></div>
}
```

  운영 DB로 저장이 나가지 않게 가짜 주소로 켠다(Git Bash):

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:59999 NEXT_PUBLIC_SUPABASE_ANON_KEY=fake npx next dev -p 3987
```

  `http://localhost:3987/preview-purchases`에서 확인한다.
  - 처음엔 `미확인`·`확인 필요`만 보이고, 네 카드의 금액 합이 위쪽 합계와 같다.
  - 후보가 2개인 줄: 첫 후보 → 금액 줄이기 → 줄 추가 → 둘째 후보 → 남은 금액 0원, 저장 버튼 켜짐.
  - 저장을 누르면 "저장하지 못했습니다"가 뜨고 입력이 남아 있다(가짜 주소라 실패가 정상).
  - 분류를 공통비로 바꾸면 "이 거래처는 앞으로도 이렇게"가 나오고, 특정 공사면 사라진다. 수기 지출에는 나오지 않는다.
  - 지출 추가에서 같은 달 같은 금액이면 경고가 뜨고, 저장은 막히지 않는다.
  - 창 안에서 공사 검색 목록이 열리고 마우스와 키보드로 골라진다.
- [ ] **3. 서버를 끄고 `src/app/preview-purchases/`와 자동 생성 폴더 `.next/dev`를 지운 뒤 `npx next build`** → 성공. `.next/dev`를 남기면 지운 미리보기를 찾다가 타입 오류가 난다. `git status`에 임시 파일이 없다.
- [ ] **4. 스스로 리뷰하고 고친다.** 볼 곳: 저장 실패가 성공으로 보이는 경로, 0행이 온 수정·삭제, 규칙만 저장되고 배정이 실패한 경우.

### 과제 7: 문서와 PR

- [ ] **1. 설계 문서 고치기:** 상태 줄, 위 "여기서 정한 것" 1~3번을 7장에 한 줄씩, `### PR-2 결과`에 바뀐 것·확인한 수치·PR 번호·남은 일 2~3줄. 미커밋 상태인 `PR-1 결과`도 같은 커밋에 들어간다.
- [ ] **2. 이름 검사:** `git diff main`에서 실제 거래처명·공사명·금액이 없는지 눈으로 확인한다.
- [ ] **3. 커밋 메시지 초안을 사용자에게 보여주고 확인받는다.** 파일은 이름을 지정해 담는다. `docs/공사이력카드 자동화/`는 이 작업과 무관하니 넣지 않는다.

```
매입 계산서를 공사에 지정하는 화면 추가 - 계산서 금액의 대부분은 글만 보고 현장을 알 수 없어서, 찾은 공사는 제안만 하고 사람이 확정하게 함. 늘 같은 거래처는 규칙으로 자동 분류하고, 나눈 금액이 계산서와 1원이라도 다르면 저장되지 않음. 기존 투입 금액과 매출손익은 바꾸지 않음
```

- [ ] **4. 푸시 → PR → 머지.** 운영 배포는 사용자가 따로 한다.
- [ ] **5. PR-2가 1단계의 마지막이다.** 설계 문서 기록과 PR 내용으로 개발 보고서를 한 번 쓰고, 세 줄 기록 초안을 보여준다.

## 배포 후 사용자가 확인할 것

- 지정과 규칙이 하나도 없을 때 `확인 필요`는 10월 6건, 11월 7건이다.
- 한 장을 지정하고 새로고침해도 `확정`이고, "지정 취소"를 누르면 원래 상태로 돌아온다.
- 시험 엑셀의 규칙과 확정 공사를 옮기면 10~11월 처리율이 약 84%다. 두 달을 합친 값이라 화면의 달별 값과는 다르다.
- 관리자가 아닌 계정으로 `/admin/purchases`에 들어갈 수 없다(PR-1에서 미확인으로 남은 항목).
- 새 달 자료를 올린 뒤 엉뚱한 후보가 자주 뜨면 `suggest.ts`의 `흔한말`을 고친다.
