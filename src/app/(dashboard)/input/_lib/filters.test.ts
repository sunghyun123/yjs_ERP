import { describe, expect, it } from 'vitest'
import type { 투입실적행 } from '../_types'
import { 선택목록, 없음, 초기필터, 투입수량, 투입필터, 필터적용중, type 투입필터조건 } from './filters'

const 행 = (id: number, 수주: Partial<NonNullable<투입실적행['수주']>>, 상세: [string, number, number][] = [], 옛칸 = {}) => ({
  id, 투입일: '2026-12-01',
  수주: { 지중no: `JY26-00${id}`, 공사명: `공사${id}`, 공사구분: '총가', 공사담당: null, 준공여부: false, 원청사: null, ...수주 },
  투입실적상세: 상세.map(([투입구분, 주간수량, 야간수량]) => ({ 투입구분, 주간수량, 야간수량 })),
  ...옛칸,
}) as unknown as 투입실적행

const rows = [
  행(1, { 원청사: { 거래처명: '가전기' }, 공사담당: '김00' }, [['상용직', 2, 0], ['크레인', 0, 1]]),
  행(2, { 공사구분: '관급', 원청사: { 거래처명: '나전기' }, 준공여부: true }, [['상용직', 0, 3], ['크레인', 0, 0]]),
  행(3, { 공사구분: null, 공사담당: ' ' }, [], { 크레인_주: 1 }),
]
const ids = (조건: Partial<투입필터조건>) => 투입필터(rows, { ...초기필터, ...조건 }).map((r) => r.id)

describe('투입필터', () => {
  it('조건이 없으면 전부 나온다', () => expect(ids({})).toEqual([1, 2, 3]))
  it('공사명·지중no로 찾는다', () => {
    expect(ids({ 검색어: '공사2' })).toEqual([2])
    expect(ids({ 검색어: ' jy26-003 ' })).toEqual([3])
  })
  it('관급은 민수로, 빈 공사구분은 미분류로 찾는다', () => {
    expect(ids({ 공사구분: '민수' })).toEqual([2])
    expect(ids({ 공사구분: '미분류' })).toEqual([3])
  })
  it('원청사·공사담당이 비어 있는 것도 고를 수 있다', () => {
    expect(ids({ 원청사: '가전기' })).toEqual([1])
    expect(ids({ 원청사: 없음 })).toEqual([3])
    expect(ids({ 공사담당: 없음 })).toEqual([2, 3])
  })
  it('준공 여부로 나눈다', () => {
    expect(ids({ 준공: '준공' })).toEqual([2])
    expect(ids({ 준공: '준공 전' })).toEqual([1, 3])
  })
  it('투입구분은 수량이 있는 기록만 찾는다. 상세가 없는 옛 기록은 옛 칸을 본다', () => {
    expect(ids({ 투입구분: '크레인' })).toEqual([1, 3])
  })
  it('투입구분과 주야를 함께 걸면 그 구분의 수량으로 판정한다', () => {
    expect(ids({ 주야: '주간' })).toEqual([1, 3])
    expect(ids({ 투입구분: '크레인', 주야: '주간' })).toEqual([3])
    expect(ids({ 투입구분: '상용직', 주야: '야간' })).toEqual([2])
  })
  it('여러 조건은 모두 맞아야 한다', () => {
    expect(ids({ 공사구분: '총가', 준공: '준공' })).toEqual([])
  })
})

it('투입수량은 고른 투입구분만 더한다', () => {
  const 상세 = rows[0].투입실적상세!
  expect(투입수량(상세, '크레인')).toEqual({ 주간: 0, 야간: 1 })
  expect(투입수량(상세, '전체')).toEqual({ 주간: 2, 야간: 1 })
})

describe('선택목록', () => {
  it('전체가 맨 앞, 없음이 맨 뒤다', () => {
    expect(선택목록(rows, '원청사', '전체')).toEqual(['전체', '가전기', '나전기', 없음])
  })
  it('자료에 없어도 고른 값은 남긴다', () => {
    expect(선택목록([], '원청사', '다전기')).toEqual(['전체', '다전기'])
  })
})

it('필터적용중', () => {
  expect(필터적용중(초기필터)).toBe(false)
  expect(필터적용중({ ...초기필터, 검색어: '  ' })).toBe(false)
  expect(필터적용중({ ...초기필터, 주야: '야간' })).toBe(true)
})
