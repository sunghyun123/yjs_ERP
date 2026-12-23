// src/lib/construction-card/card.test.ts
import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { save카드, 정리, 바뀐칸, 바뀐시공, 통보서초안, 저장실패메시지, 천원, type 카드글, type 수주담당, type 카드저장입력 } from './card'

type 호출 = { table: string; op: 'insert' | 'update'; values: unknown; eq: [string, unknown][] }

/** 호출마다 다음 결과를 돌려주는 가짜 클라이언트. 호출 순서·내용을 기록한다. */
function fakeClient(results: { data: unknown; error: unknown }[]) {
  const calls: 호출[] = []
  let i = 0
  const client = {
    from(table: string) {
      const call: 호출 = { table, op: 'update', values: null, eq: [] }
      const chain = {
        insert(v: unknown) { call.op = 'insert'; call.values = v; return chain },
        update(v: unknown) { call.op = 'update'; call.values = v; return chain },
        eq(c: string, v: unknown) { call.eq.push([c, v]); return chain },
        select() { calls.push(call); return Promise.resolve(results[i++] ?? { data: [], error: null }) },
      }
      return chain
    },
  } as unknown as SupabaseClient<Database>
  return { client, calls }
}

const 빈글: 카드글 = { 시공통보_접수일: null, 공사개요: null, 추가연락처: null, 진행사항: null, 향후계획: null }
const 빈담당: 수주담당 = { 감독자: null, 수용가: null, 수용가_연락처: null }

function 입력(over: Partial<카드저장입력> = {}): 카드저장입력 {
  return {
    수주_id: 7, 원본카드: null, 원본글: 빈글, 새글: 빈글, 원본담당: 빈담당, 새담당: 빈담당, 원본시공: [], 새시공: [],
    ...over,
  }
}

describe('정리', () => {
  it('빈 글·공백만은 null, 줄 끝 공백과 CRLF를 정리하고 줄바꿈은 살린다', () => {
    expect(정리('')).toBeNull()
    expect(정리('  \n ')).toBeNull()
    expect(정리(null)).toBeNull()
    expect(정리(' 금성전기  \r\n 김소장 ')).toBe('금성전기\n 김소장')
  })
})

describe('바뀐칸 / 바뀐시공', () => {
  it('정리한 값이 같으면 바뀐 게 아니다(공백만 다른 저장으로 수정자가 바뀌지 않게)', () => {
    expect(바뀐칸({ a: '가 ' }, { a: '가' }, ['a'])).toEqual({})
    expect(바뀐칸({ a: '가' }, { a: '' }, ['a'])).toEqual({ a: null })
  })
  it('공사시행은 원본에 있는 행만, 작업내용이 바뀐 것만', () => {
    const 원본 = [{ id: 1, 작업일자: '2026-12-01', 성과금액: 0, 작업내용: '관로' }, { id: 2, 작업일자: '2026-12-02', 성과금액: 0, 작업내용: null }]
    expect(바뀐시공(원본, [{ id: 1, 작업내용: '관로' }, { id: 2, 작업내용: ' 접속 ' }, { id: 99, 작업내용: '남의 행' }]))
      .toEqual([{ id: 2, 작업내용: '접속' }])
  })
})

describe('save카드', () => {
  it('바뀐 게 없으면 아무 요청도 보내지 않고 성공', async () => {
    const { client, calls } = fakeClient([])
    await expect(save카드(client, 입력())).resolves.toEqual({ ok: true, 수정일: null, 수정자: null })
    expect(calls).toEqual([])
  })

  it('첫 작성은 insert, 바뀐 칸만 보내고 트리거가 찍은 수정일·수정자를 돌려준다', async () => {
    const { client, calls } = fakeClient([{ data: [{ 수정일: 't1', 수정자: '조성현' }], error: null }])
    const r = await save카드(client, 입력({ 새글: { ...빈글, 진행사항: '12/21 현장 미팅' } }))
    expect(r).toEqual({ ok: true, 수정일: 't1', 수정자: '조성현' })
    expect(calls).toEqual([{ table: '공사이력카드', op: 'insert', values: { 수주_id: 7, 진행사항: '12/21 현장 미팅' }, eq: [] }])
  })

  it('첫 작성인데 그 사이 남이 만들었으면(23505) 충돌', async () => {
    const { client } = fakeClient([{ data: null, error: { code: '23505' } }])
    await expect(save카드(client, 입력({ 새글: { ...빈글, 향후계획: 'x' } }))).resolves.toEqual({ ok: false, reason: 'conflict', 단계: '카드' })
  })

  it('수정은 연 시점의 수정일을 조건으로 건다 — 0행이면 충돌(남이 먼저 고침)', async () => {
    const { client, calls } = fakeClient([{ data: [], error: null }])
    const r = await save카드(client, 입력({ 원본카드: { 수정일: 't0' }, 새글: { ...빈글, 향후계획: 'x' } }))
    expect(r).toEqual({ ok: false, reason: 'conflict', 단계: '카드' })
    expect(calls[0].eq).toEqual([['수주_id', 7], ['수정일', 't0']])
  })

  it('카드가 충돌하면 수주·공사이력은 건드리지 않는다', async () => {
    const { client, calls } = fakeClient([{ data: [], error: null }])
    await save카드(client, 입력({
      원본카드: { 수정일: 't0' }, 새글: { ...빈글, 향후계획: 'x' }, 새담당: { ...빈담당, 감독자: '김준규' },
    }))
    expect(calls.map((c) => c.table)).toEqual(['공사이력카드'])
  })

  it('수주 담당 칸은 수주에, 작업내용은 같은 수주의 공사이력 행에만 쓴다', async () => {
    const { client, calls } = fakeClient([{ data: [{ id: 7 }], error: null }, { data: [{ id: 3 }], error: null }])
    const r = await save카드(client, 입력({
      새담당: { ...빈담당, 수용가: '(주)한빛물류 김과장', 수용가_연락처: '010-0000-0000' },
      원본시공: [{ id: 3, 작업일자: '2026-12-01', 성과금액: 100, 작업내용: null }],
      새시공: [{ id: 3, 작업내용: '관로 포설' }],
    }))
    expect(r.ok).toBe(true)
    expect(calls).toEqual([
      { table: '수주', op: 'update', values: { 수용가: '(주)한빛물류 김과장', 수용가_연락처: '010-0000-0000' }, eq: [['id', 7]] },
      { table: '공사이력', op: 'update', values: { 작업내용: '관로 포설' }, eq: [['id', 3], ['수주_id', 7]] },
    ])
  })

  it('수주가 0행이면 not-updated(수주 단계) — RLS는 에러 없이 0행을 준다', async () => {
    const { client } = fakeClient([{ data: [], error: null }])
    await expect(save카드(client, 입력({ 새담당: { ...빈담당, 감독자: 'x' } }))).resolves.toEqual({ ok: false, reason: 'not-updated', 단계: '수주' })
  })

  it('에러면 error와 단계', async () => {
    const { client } = fakeClient([{ data: null, error: { message: 'boom' } }])
    await expect(save카드(client, 입력({ 새글: { ...빈글, 공사개요: 'x' } }))).resolves.toEqual({ ok: false, reason: 'error', 단계: '카드' })
  })
})

describe('저장실패메시지', () => {
  it('충돌은 다시 열라고 안내한다', () => {
    expect(저장실패메시지({ ok: false, reason: 'conflict', 단계: '카드' })).toContain('다시 열어')
  })
  it('단계별로 무엇이 안 됐는지 말한다', () => {
    expect(저장실패메시지({ ok: false, reason: 'not-updated', 단계: '수주' })).toContain('감독자·수용가')
    expect(저장실패메시지({ ok: false, reason: 'error', 단계: '공사이력' })).toContain('공사시행')
  })
})

describe('천원', () => {
  it('천원 버림, 부동소수 오차로 1천원이 깎이지 않는다, null은 —', () => {
    expect(천원(49_303_999)).toBe('49,303천원')
    expect(천원(39_386_000 - 1e-7)).toBe('39,386천원')
    expect(천원(null)).toBe('—')
  })
})

describe('통보서초안', () => {
  it('공사시행 초안이 있으면 줄바꿈으로 잇고, 날짜 형식이 틀리면 비운다', () => {
    expect(통보서초안({ 시공통보일자: '2026-01-08', 공사개요: '원문', 공사시행초안: ['관로포설', ' 3회로 개폐기\t1대 '] }))
      .toEqual({ 시공통보_접수일: '2026-01-08', 공사개요: '관로포설\n3회로 개폐기 1대' })
    expect(통보서초안({ 시공통보일자: '26.01.08', 공사개요: ' 원문 ', 공사시행초안: [] }))
      .toEqual({ 시공통보_접수일: null, 공사개요: '원문' })
  })
})
