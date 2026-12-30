// 손익비교_자료·부가세_자료 마이그레이션을 실제 Postgres(PGlite)에 돌려 권한과 제약을 확인한다. 자료는 전부 지어낸 값이다.
import { afterAll, beforeAll, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const db = new PGlite()
const 관리자 = '00000000-0000-4000-a000-000000000001'
const 직원 = '00000000-0000-4000-a000-000000000002'
const migration = (name: string) => readFileSync(resolve('supabase/migrations', name), 'utf8')

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table auth.identities(user_id uuid,provider text,provider_id text,identity_data jsonb);
    create table public.whitelist(kakao_id text,user_name text,role text);
    insert into auth.identities values ('${관리자}','kakao','k-admin','{}'),('${직원}','kakao','k-staff','{}');
    insert into public.whitelist values('k-admin','관리자','admin'),('k-staff','직원','worker');
    create table public.거래처(id bigint primary key); create table public.공사단가(id bigint primary key);
    create table public.audit_log(id bigint generated always as identity,table_name text,operation text,row_id bigint);
    create function public.audit_trigger() returns trigger language plpgsql security definer as $$
      begin insert into public.audit_log(table_name,operation,row_id) values (tg_table_name,tg_op,coalesce(new.id,old.id)); return coalesce(new,old); end $$;
    grant usage on schema public,auth to authenticated,anon;`)
  await db.exec(migration('20260622090300_rls_admin_writes.sql'))
  await db.exec(migration('20261230090000_profit_comparison.sql'))
  await db.exec(migration('20261230150000_vat_summary.sql'))
  // Supabase는 새 표에 기본 권한을 준다(PGlite엔 없음). 막는 일은 RLS가 한다.
  await db.exec('grant select, insert, update, delete on public.손익비교_자료, public.부가세_자료 to authenticated, anon;')
}, 30000)
afterAll(async () => { await db.close() })

/** 한 사용자로 실행하고 항상 되돌린다. uid가 없으면 로그인하지 않은 방문자다. */
async function asUser<T>(uid: string | null, operation: () => Promise<T>) {
  await db.exec(`begin; set local role ${uid ? 'authenticated' : 'anon'};`)
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [uid ?? ''])
  try { return await operation() } finally { await db.exec('rollback') }
}
type 칸 = { 매출?: number | null; 비용?: number | null; 계산서?: number | null; 기준일?: string | null }
const 넣기 = (달: string, { 매출 = null, 비용 = null, 계산서 = null, 기준일 = null }: 칸) =>
  db.query('insert into public.손익비교_자료(달,집계표_매출,집계표_비용,계산서_매출,계산서_기준일) values ($1,$2,$3,$4,$5) returning id',
    [달, 매출, 비용, 계산서, 기준일])
const 집계표만 = { 매출: 1000, 비용: 900 }
const 계산서만 = { 계산서: 1000, 기준일: '2026-11-05' }

it('관리자는 넣고 읽고 고치고 지울 수 있고, 모두 기록에 남는다', async () => {
  await asUser(관리자, async () => {
    await 넣기('2026-10-01', 집계표만)
    expect((await db.query('select 집계표_매출::int n from public.손익비교_자료')).rows).toEqual([{ n: 1000 }])
    expect((await db.query('update public.손익비교_자료 set 집계표_매출=2000 returning 집계표_매출::int n')).rows).toEqual([{ n: 2000 }])
    expect((await db.query('delete from public.손익비교_자료 returning id')).rows).toHaveLength(1)
    await db.exec('reset role')
    expect((await db.query("select operation from public.audit_log where table_name='손익비교_자료' order by id")).rows.map((r) => (r as { operation: string }).operation))
      .toEqual(['INSERT', 'UPDATE', 'DELETE'])
  })
})

it('관리자가 아니면 읽기·수정·삭제는 0행이고 넣기는 거절된다', async () => {
  await 넣기('2026-10-01', 집계표만)
  try {
    for (const 누구 of [직원, null]) {
      await asUser(누구, async () => {
        for (const sql of ['select id from public.손익비교_자료', 'update public.손익비교_자료 set 집계표_매출=1 returning id', 'delete from public.손익비교_자료 returning id'])
          expect((await db.query(sql)).rows, sql).toEqual([])
      })
      await expect(asUser(누구, () => 넣기('2026-11-01', 집계표만))).rejects.toThrow(/row-level security/)
    }
  } finally { await db.exec('delete from public.손익비교_자료') }
})

it.each<[string, 칸]>([
  ['집계표만', 집계표만],
  ['계산서만', 계산서만],
  ['0원', { 매출: 0, 비용: 0, 계산서: 0, 기준일: '2026-10-31' }],
  ['음수 계산서', { 계산서: -500, 기준일: '2026-10-01' }],
])('%s 있는 달은 저장된다', async (_, 값) => {
  expect((await asUser(관리자, () => 넣기('2026-10-01', 값))).rows).toHaveLength(1)
})

it.each<[string, () => Promise<unknown>]>([
  ['1일이 아닌 달', () => 넣기('2026-10-15', 집계표만)],
  ['집계표 매출만', () => 넣기('2026-10-01', { 매출: 1000 })],
  ['집계표 비용만', () => 넣기('2026-10-01', { 비용: 900 })],
  ['기준일 없는 계산서', () => 넣기('2026-10-01', { 계산서: 1000 })],
  ['계산서 없는 기준일', () => 넣기('2026-10-01', { ...집계표만, 기준일: '2026-10-31' })],
  ['그 달 1일보다 이른 기준일', () => 넣기('2026-10-01', { 계산서: 1000, 기준일: '2026-09-30' })],
  ['둘 다 빈 줄', () => 넣기('2026-10-01', {})],
  ['고쳐서 둘 다 비우기', async () => {
    await 넣기('2026-10-01', 집계표만)
    await db.query('update public.손익비교_자료 set 집계표_매출=null, 집계표_비용=null')
  }],
  ['같은 달 두 줄', async () => { await 넣기('2026-10-01', 집계표만); await 넣기('2026-10-01', 계산서만) }],
])('%s은 거절한다', async (_, 하기) => {
  await expect(asUser(관리자, 하기)).rejects.toThrow(/check constraint|unique constraint/)
})

it('고치면 수정일을 트리거가 찍는다', async () => {
  await asUser(관리자, async () => {
    await 넣기('2026-10-01', 집계표만)
    const r = await db.query("update public.손익비교_자료 set 수정일='2000-01-01' returning 수정일 = now() 맞음")
    expect(r.rows).toEqual([{ 맞음: true }])
  })
})

it('마이그레이션을 다시 돌려도 자료·정책·트리거가 그대로다', async () => {
  await 넣기('2026-10-01', 집계표만)
  try {
    await db.exec(migration('20261230090000_profit_comparison.sql'))
    expect((await db.query('select id from public.손익비교_자료')).rows).toHaveLength(1)
    expect((await db.query("select policyname from pg_policies where tablename='손익비교_자료'")).rows).toHaveLength(1)
    expect((await db.query("select tgname from pg_trigger where tgrelid='public.손익비교_자료'::regclass and not tgisinternal")).rows).toHaveLength(2)
  } finally { await db.exec('delete from public.손익비교_자료') }
})

const 부가세넣기 = (연도 = 2026, 기 = 2, 조회일 = '2026-12-10') =>
  db.query('insert into public.부가세_자료(연도,기,매출,매입_세금계산서,매입_계산서,매입_카드,매입_현금영수증,조회일) values ($1,$2,1000,500,0,30,-4,$3) returning id', [연도, 기, 조회일])

it('부가세 자료: 관리자는 넣고 고치고 지우고, 수정일과 기록이 남는다', async () => {
  await asUser(관리자, async () => {
    expect((await 부가세넣기()).rows).toHaveLength(1)
    expect((await db.query("update public.부가세_자료 set 매출=2000, 수정일='2000-01-01' returning 매출::int n, 수정일 = now() 맞음")).rows).toEqual([{ n: 2000, 맞음: true }])
    expect((await db.query('delete from public.부가세_자료 returning id')).rows).toHaveLength(1)
    await db.exec('reset role')
    expect((await db.query("select operation from public.audit_log where table_name='부가세_자료' order by id")).rows.map((r) => (r as { operation: string }).operation))
      .toEqual(['INSERT', 'UPDATE', 'DELETE'])
  })
})

it('부가세 자료: 관리자가 아니면 읽기·수정·삭제는 0행이고 넣기는 거절된다', async () => {
  await 부가세넣기()
  try {
    for (const 누구 of [직원, null]) {
      await asUser(누구, async () => {
        for (const sql of ['select id from public.부가세_자료', 'update public.부가세_자료 set 매출=1 returning id', 'delete from public.부가세_자료 returning id'])
          expect((await db.query(sql)).rows, sql).toEqual([])
      })
      await expect(asUser(누구, () => 부가세넣기(2026, 1))).rejects.toThrow(/row-level security/)
    }
  } finally { await db.exec('delete from public.부가세_자료') }
})

it.each<[string, () => Promise<unknown>]>([
  ['같은 기 두 줄', async () => { await 부가세넣기(); await 부가세넣기() }],
  ['3기', () => 부가세넣기(2026, 3)],
  ['2025년', () => 부가세넣기(2025, 2)],
  ['2기가 시작하기 전 조회일', () => 부가세넣기(2026, 2, '2026-06-30')],
])('부가세 자료: %s은 거절한다', async (_, 하기) => {
  await expect(asUser(관리자, 하기)).rejects.toThrow(/check constraint|unique constraint/)
})

it('부가세 마이그레이션을 다시 돌려도 자료·정책·트리거가 그대로다', async () => {
  await 부가세넣기()
  try {
    await db.exec(migration('20261230150000_vat_summary.sql'))
    expect((await db.query('select id from public.부가세_자료')).rows).toHaveLength(1)
    expect((await db.query("select policyname from pg_policies where tablename='부가세_자료'")).rows).toHaveLength(1)
    expect((await db.query("select tgname from pg_trigger where tgrelid='public.부가세_자료'::regclass and not tgisinternal")).rows).toHaveLength(2)
  } finally { await db.exec('delete from public.부가세_자료') }
})
