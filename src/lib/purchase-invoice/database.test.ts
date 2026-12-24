// src/lib/purchase-invoice/database.test.ts
// 매입 계산서 마이그레이션을 실제 Postgres(PGlite)에 돌려 RLS·저장 함수의 원자성을 확인한다.
// (construction-card/database.test.ts와 같은 방식) 자료는 전부 지어낸 값이다.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const db = new PGlite()
const 관리자 = '00000000-0000-4000-a000-000000000001'
const 직원 = '00000000-0000-4000-a000-000000000002'
const migration = (name: string) => readFileSync(resolve('supabase/migrations', name), 'utf8')
const 새마이그레이션 = '20261224090000_purchase_invoices.sql'

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table auth.identities(user_id uuid,provider text,provider_id text,identity_data jsonb);
    create table public.whitelist(kakao_id text,user_name text,role text);
    insert into auth.identities values ('${관리자}','kakao','k-admin','{}'),('${직원}','kakao','k-staff','{}');
    insert into public.whitelist values('k-admin','관리자','admin'),('k-staff','직원','worker');
    create table public.거래처(id bigint primary key); create table public.공사단가(id bigint primary key);
    create table public.audit_log(id bigint generated always as identity,table_name text,operation text,row_id bigint,old_data jsonb,new_data jsonb);
    create function public.audit_trigger() returns trigger language plpgsql security definer as $$
      begin insert into public.audit_log(table_name,operation,row_id) values (tg_table_name,tg_op,coalesce(new.id,old.id)); return coalesce(new,old); end $$;
    create table public.수주(id bigint primary key);
    insert into public.수주 values (1),(2);
    grant usage on schema public,auth to authenticated,anon;`)
  await db.exec(migration('20260622090300_rls_admin_writes.sql'))
  await db.exec(migration(새마이그레이션))
  await db.exec(migration(새마이그레이션)) // 두 번 돌려도 된다(멱등)
  // Supabase는 새 표에 기본 권한을 준다(PGlite엔 없음). 막는 일은 RLS가 한다.
  await db.exec('grant select, insert, update, delete on all tables in schema public to authenticated;')
}, 30000)
afterAll(async () => { await db.close() })

/** 한 사용자로 실행하고 항상 되돌린다. */
async function asUser<T>(uid: string, operation: () => Promise<T>) {
  await db.exec('begin; set local role authenticated;')
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [uid])
  try { return await operation() } finally { await db.exec('rollback') }
}
/** 예외가 나도 트랜잭션을 이어 가서 '취소 뒤 상태'를 볼 수 있게 한다. */
async function 실패기대(operation: () => Promise<unknown>, 문구: RegExp) {
  await db.exec('savepoint s')
  await expect(operation()).rejects.toThrow(문구)
  await db.exec('rollback to savepoint s')
}

const 계산서 = (승인번호: string, 공급가액 = 1000, 작성일자 = '2026-01-15') => ({
  승인번호, 작성일자, 발급일자: 작성일자, 공급자번호: '000-00-00001', 상호: '가나상사',
  공급가액, 세액: 100, 합계금액: 공급가액 + 100, 종류: '세금계산서 / 일반', 품목: [{ 품목명: '자재' }], 비고: '',
})
const 올리기 = async (목록: unknown[], 시작 = '2026-01-01', 끝 = '2026-01-31') =>
  (await db.query<{ r: { 전체: number; 신규: number } }>(
    'select public.매입계산서_올리기($1::jsonb,$2::date,$3::date) r', [JSON.stringify(목록), 시작, 끝])).rows[0].r
const 배정저장 = (id: number, 목록: unknown[]) =>
  db.query('select public.매입계산서_배정저장($1::bigint,$2::jsonb)', [id, JSON.stringify(목록)])
const 개수 = async (표: string) => (await db.query<{ n: number }>(`select count(*)::int n from public.${표}`)).rows[0].n
const 첫id = async () => Number((await db.query<{ id: number }>('select id from public.매입계산서 order by id limit 1')).rows[0].id)

describe('매입계산서_올리기', () => {
  it('겹치는 기간을 다시 올리면 새 것만 들어간다', async () => {
    await asUser(관리자, async () => {
      expect(await 올리기([계산서('A'), 계산서('B')])).toEqual({ 전체: 2, 신규: 2 })
      expect(await 올리기([계산서('A'), 계산서('B'), 계산서('C', -500)])).toEqual({ 전체: 3, 신규: 1 })
      expect(await 개수('매입계산서')).toBe(3)
      expect(await 개수('매입계산서_업로드')).toBe(2)
    })
  })

  it('저장된 금액과 다르면 함께 올린 새 계산서도 들어가지 않는다', async () => {
    await asUser(관리자, async () => {
      await 올리기([계산서('A')])
      await 실패기대(() => 올리기([계산서('NEW'), 계산서('A', 9999)]), /내용이 다릅니다: A/)
      expect(await 개수('매입계산서')).toBe(1)
      expect(await 개수('매입계산서_업로드')).toBe(1)
    })
  })

  it('기간 밖 계산서와 빈 목록을 거절한다', async () => {
    await asUser(관리자, async () => {
      await 실패기대(() => 올리기([계산서('A', 1000, '2026-02-01')]), /조회 기간 밖/)
      await 실패기대(() => 올리기([]), /올릴 계산서가 없습니다/)
    })
  })

  it('관리자가 아니면 저장은 오류, 읽기는 0행', async () => {
    await db.exec("insert into public.매입계산서(출처,승인번호,작성일자,상호,공급가액,합계금액,종류) values ('홈택스','SEED','2026-01-01','씨앗',1,1,'일반')")
    try {
      await expect(asUser(직원, () => 올리기([계산서('A')]))).rejects.toThrow(/관리자만/)
      await asUser(직원, async () => { expect(await 개수('매입계산서')).toBe(0) })
    } finally { await db.exec("delete from public.매입계산서") }
  })
})

describe('원본 보호', () => {
  it('홈택스 원본은 관리자도 고치거나 지울 수 없고, 수기만 지울 수 있다', async () => {
    await asUser(관리자, async () => {
      await 올리기([계산서('A')])
      await db.exec("insert into public.매입계산서(출처,작성일자,상호,공급가액,합계금액,종류) values ('수기','2026-01-02','현금',500,500,'수기')")
      expect((await db.query('update public.매입계산서 set 공급가액=1 returning id')).rows).toHaveLength(0)
      expect((await db.query('delete from public.매입계산서 returning 출처')).rows).toEqual([{ 출처: '수기' }])
      expect(await 개수('매입계산서')).toBe(1)
    })
  })
})

describe('매입계산서_배정저장', () => {
  it('나눈 합이 다르면 기존 배정이 그대로 남는다', async () => {
    await asUser(관리자, async () => {
      await 올리기([계산서('A')])
      const id = await 첫id()
      await 배정저장(id, [{ 분류: '공사', 수주_id: 1, 금액: 1000 }])
      await 실패기대(() => 배정저장(id, [{ 분류: '공사', 수주_id: 2, 금액: 999 }]), /공급가액\(1000\)과 다릅니다/)
      expect((await db.query('select 수주_id::int, 금액::int from public.매입계산서_배정')).rows).toEqual([{ 수주_id: 1, 금액: 1000 }])
    })
  })

  it('여러 공사로 나누고, 빈 목록이면 배정을 지운다', async () => {
    await asUser(관리자, async () => {
      await 올리기([계산서('A')])
      const id = await 첫id()
      await 배정저장(id, [{ 분류: '공사', 수주_id: 1, 금액: 700 }, { 분류: '수량배분', 배분항목: '크레인', 금액: 300 }])
      expect(await 개수('매입계산서_배정')).toBe(2)
      await 배정저장(id, [])
      expect(await 개수('매입계산서_배정')).toBe(0)
    })
  })

  it('공사 없는 공사 배정·없는 계산서·관리자 아님을 거절한다', async () => {
    await asUser(관리자, async () => {
      await 올리기([계산서('A')])
      const id = await 첫id()
      await 실패기대(() => 배정저장(id, [{ 분류: '공사', 금액: 1000 }]), /매입계산서_배정_짝/)
      await 실패기대(() => 배정저장(999999, []), /찾을 수 없습니다/)
    })
    await expect(asUser(직원, () => 배정저장(1, []))).rejects.toThrow(/관리자만/)
  })

  it('비용이 지정된 공사는 지울 수 없다', async () => {
    await db.exec('begin')
    try {
      await db.exec("insert into public.매입계산서(출처,승인번호,작성일자,상호,공급가액,합계금액,종류) values ('홈택스','X','2026-01-01','가',1,1,'일반')")
      await db.query('insert into public.매입계산서_배정(계산서_id,분류,수주_id,금액) values ($1,$2,1,1)', [await 첫id(), '공사'])
      await expect(db.exec('delete from public.수주 where id=1')).rejects.toThrow(/foreign key/)
    } finally { await db.exec('rollback') }
  })
})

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
