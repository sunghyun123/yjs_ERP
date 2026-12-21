// src/lib/construction-card/database.test.ts
// 공사이력카드 마이그레이션을 실제 Postgres(PGlite)에 돌려 RLS·트리거·동시 수정 조건을 확인한다.
// (equipment/database.test.ts와 같은 방식 — Supabase의 auth·whitelist는 최소한으로 흉내 낸다)
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const db = new PGlite()
const 직원 = '00000000-0000-4000-a000-000000000001'
const 외부인 = '00000000-0000-4000-a000-000000000099'
const migration = (name: string) => readFileSync(resolve('supabase/migrations', name), 'utf8')

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table auth.identities(user_id uuid,provider text,provider_id text,identity_data jsonb);
    create table public.whitelist(kakao_id text,user_name text,role text);
    insert into auth.identities values ('${직원}','kakao','k-staff','{}'),('${외부인}','kakao','k-outsider','{}');
    insert into public.whitelist values('k-staff','조성현','user');
    create table public.audit_log(id bigint generated always as identity,table_name text,operation text,row_id bigint,old_data jsonb,new_data jsonb);
    create function public.audit_trigger() returns trigger language plpgsql security definer as $$
      begin insert into public.audit_log(table_name,operation,row_id) values (tg_table_name,tg_op,coalesce(new.id,old.id)); return coalesce(new,old); end $$;
    create table public.수주(id bigint primary key);
    insert into public.수주 values (1),(2);
    grant usage on schema public,auth to authenticated,anon;`)
  await db.exec(migration('20260622090000_rls_whitelist_helper.sql'))
  await db.exec(migration('20261221090000_construction_card.sql'))
  // Supabase는 새 표에 기본 권한을 준다(PGlite엔 없음) — 실제와 같게 맞춘다. 막는 일은 RLS가 한다.
  await db.exec('grant select, insert, update, delete on public.공사이력카드 to authenticated;')
}, 30000)
afterAll(async () => { await db.close() })

async function asUser<T>(uid: string, operation: () => Promise<T>) {
  await db.exec('begin; set local role authenticated;')
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [uid])
  try { return await operation() } finally { await db.exec('rollback') }
}

type 행 = { 수정자: string | null; 수정일: string }

describe('공사이력카드 DB', () => {
  it('화이트리스트 직원이 쓰면 트리거가 수정자(화면 이름)·수정일을 찍는다', async () => {
    await asUser(직원, async () => {
      const r = await db.query<행>("insert into public.공사이력카드(수주_id,진행사항) values (1,'현장 미팅') returning 수정자, 수정일")
      expect(r.rows[0].수정자).toBe('조성현')
      expect(r.rows[0].수정일).toBeTruthy()
      // 앱이 수정자를 보내도 트리거가 덮는다(남의 이름으로 저장 못 함)
      const u = await db.query<행>("update public.공사이력카드 set 향후계획='x', 수정자='사장님' where 수주_id=1 returning 수정자")
      expect(u.rows[0].수정자).toBe('조성현')
    })
  })

  it('화이트리스트 밖이면 읽기 0행, 쓰기는 RLS 위반', async () => {
    await db.exec("insert into public.공사이력카드(수주_id,진행사항) values (2,'기존')")
    await asUser(외부인, async () => {
      expect((await db.query('select * from public.공사이력카드')).rows).toHaveLength(0)
    })
    await expect(asUser(외부인, () => db.query("insert into public.공사이력카드(수주_id) values (1)"))).rejects.toThrow(/row-level security/)
  })

  it('세션 없는 쓰기(이관 스크립트 등)는 수정자 null', async () => {
    const r = await db.query<행>('select 수정자 from public.공사이력카드 where 수주_id=2')
    expect(r.rows[0].수정자).toBeNull()
  })

  it('연 시점의 수정일이 아니면 0행 — 앱이 충돌로 알린다', async () => {
    await asUser(직원, async () => {
      const 원본 = (await db.query<행>('select 수정일 from public.공사이력카드 where 수주_id=2')).rows[0].수정일
      await db.query("update public.공사이력카드 set 진행사항='먼저 고침' where 수주_id=2")
      const r = await db.query('update public.공사이력카드 set 진행사항=$1 where 수주_id=2 and 수정일=$2 returning id', ['나중 고침', 원본])
      expect(r.rows).toHaveLength(0)
    })
  })

  it('수주 1건에 카드 1장(unique) — 두 번째 insert는 23505', async () => {
    await expect(asUser(직원, () => db.query('insert into public.공사이력카드(수주_id) values (2)'))).rejects.toMatchObject({ code: '23505' })
  })

  it('직원도 카드 행을 지울 수 없다(정책 없음) — 수주가 지워질 때만 같이 사라진다', async () => {
    await asUser(직원, async () => {
      expect((await db.query('delete from public.공사이력카드 where 수주_id=2 returning id')).rows).toHaveLength(0)
    })
    await db.exec('delete from public.수주 where id=2')
    expect((await db.query('select * from public.공사이력카드 where 수주_id=2')).rows).toHaveLength(0)
  })

  it('쓰기마다 audit_log에 남는다', async () => {
    const r = await db.query<{ n: number }>("select count(*)::int n from public.audit_log where table_name='공사이력카드'")
    expect(r.rows[0].n).toBeGreaterThan(0)
  })
})
