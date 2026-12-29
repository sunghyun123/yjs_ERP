// 월급여 마이그레이션을 실제 Postgres(PGlite)에 돌려 권한과 제약을 확인한다. 자료는 전부 지어낸 값이다.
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
  await db.exec(migration('20261229090000_monthly_payroll.sql'))
  await db.exec(migration('20261229090000_monthly_payroll.sql')) // 두 번 돌려도 된다(멱등)
  // Supabase는 새 표에 기본 권한을 준다(PGlite엔 없음). 막는 일은 RLS가 한다.
  await db.exec('grant select, insert, update, delete on public.월급여 to authenticated, anon;')
}, 30000)
afterAll(async () => { await db.close() })

/** 한 사용자로 실행하고 항상 되돌린다. uid가 없으면 로그인하지 않은 방문자다. */
async function asUser<T>(uid: string | null, operation: () => Promise<T>) {
  await db.exec(`begin; set local role ${uid ? 'authenticated' : 'anon'};`)
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [uid ?? ''])
  try { return await operation() } finally { await db.exec('rollback') }
}
const 넣기 = (근무월: string, 총액 = 1000, 인원 = 5) =>
  db.query('insert into public.월급여(근무월,급여총액,급여인원) values ($1,$2,$3) returning id', [근무월, 총액, 인원])

it('관리자는 넣고 고치고 지울 수 있고, 모두 기록에 남는다', async () => {
  await asUser(관리자, async () => {
    await 넣기('2026-10-01')
    expect((await db.query('update public.월급여 set 급여총액=2000 returning 급여총액::int n')).rows).toEqual([{ n: 2000 }])
    expect((await db.query('delete from public.월급여 returning id')).rows).toHaveLength(1)
    await db.exec('reset role')
    expect((await db.query('select operation from public.audit_log order by id')).rows.map((r) => (r as { operation: string }).operation))
      .toEqual(['INSERT', 'UPDATE', 'DELETE'])
  })
})

it('관리자가 아니면 읽기·수정·삭제는 0행이고 넣기는 거절된다', async () => {
  await 넣기('2026-10-01')
  try {
    for (const 누구 of [직원, null]) {
      await asUser(누구, async () => {
        for (const sql of ['select id from public.월급여', 'update public.월급여 set 급여총액=1 returning id', 'delete from public.월급여 returning id'])
          expect((await db.query(sql)).rows, sql).toEqual([])
      })
      await expect(asUser(누구, () => 넣기('2026-11-01'))).rejects.toThrow(/row-level security/)
    }
  } finally { await db.exec('delete from public.월급여') }
})

it.each([
  ['1일이 아닌 근무월', () => 넣기('2026-10-15')],
  ['0원 급여', () => 넣기('2026-10-01', 0)],
  ['0명', () => 넣기('2026-10-01', 1000, 0)],
  ['같은 달 두 줄', async () => { await 넣기('2026-10-01'); await 넣기('2026-10-01') }],
])('%s은 거절한다', async (_, 하기) => {
  await expect(asUser<unknown>(관리자, 하기)).rejects.toThrow(/check constraint|unique constraint/)
})
