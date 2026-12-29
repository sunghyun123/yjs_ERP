// 자재외주_집계 마이그레이션을 실제 Postgres(PGlite)에 돌려 고르기 규칙과 권한을 확인한다. 자료는 전부 지어낸 값이다.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { 계산서기준일 } from '@/app/(dashboard)/_lib/calc'

const db = new PGlite()
const 관리자 = '00000000-0000-4000-a000-000000000001'
const 직원 = '00000000-0000-4000-a000-000000000002'
const 명단밖 = '00000000-0000-4000-a000-000000000003'
const migration = (name: string) => readFileSync(resolve('supabase/migrations', name), 'utf8')
const 새마이그레이션 = '20261229150000_material_outsourcing_totals.sql'

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table auth.identities(user_id uuid,provider text,provider_id text,identity_data jsonb);
    create table public.whitelist(kakao_id text,user_name text,role text);
    insert into auth.identities values ('${관리자}','kakao','k-admin','{}'),('${직원}','kakao','k-staff','{}'),('${명단밖}','kakao','k-none','{}');
    insert into public.whitelist values('k-admin','관리자','admin'),('k-staff','직원','worker');
    create table public.거래처(id bigint primary key); create table public.공사단가(id bigint primary key);
    create function public.audit_trigger() returns trigger language plpgsql as $$ begin return coalesce(new,old); end $$;
    create table public.수주(id bigint primary key);
    insert into public.수주 select generate_series(1,9);
    create table public.투입실적(id bigint generated always as identity primary key, 수주_id bigint not null, 투입일 date not null,
      외주1 numeric not null default 0, 외주2 numeric not null default 0);
    grant usage on schema public,auth to authenticated,anon,service_role;`)
  await db.exec(migration('20260622090000_rls_whitelist_helper.sql'))
  await db.exec(migration('20260622090300_rls_admin_writes.sql'))
  await db.exec(migration('20260805090000_add_input_etc_material.sql'))
  await db.exec(migration('20261224090000_purchase_invoices.sql'))
  await db.exec(migration(새마이그레이션))
  await db.exec(migration(새마이그레이션)) // 두 번 돌려도 된다(멱등)
  await db.exec('grant select, insert, update, delete on all tables in schema public to authenticated;')
}, 30000)
afterAll(async () => { await db.close() })

type 결과 = { 행: { 수주_id: number; 날짜: string; 금액: number; 출처: string }[]; 업로드: Record<string, string>[] }
const 부르기 = async (기준일: string | null = 계산서기준일) =>
  (await db.query<{ r: 결과 }>('select public.자재외주_집계($1::date) r', [기준일])).rows[0].r

/** 자료를 넣고(소유자) 역할을 바꿔 부른 뒤 항상 되돌린다. */
async function 돌리기<T>(역할: string, uid: string, 넣기: () => Promise<unknown>, 하기: () => Promise<T>) {
  await db.exec('begin')
  try {
    await 넣기()
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [uid])
    await db.exec(`set local role ${역할}`)
    return await 하기()
  } finally { await db.exec('rollback') }
}
const 직원으로 = (넣기: () => Promise<unknown>) => 돌리기('authenticated', 직원, 넣기, 부르기)

/** 배정: [수주_id | 다른 분류, 금액][] */
async function 계산서(작성일자: string, 배정: [number | '공통비' | '공용배분' | '투입실적포함' | '수량배분', number][], 출처 = '수기') {
  const 합 = 배정.reduce((s, [, v]) => s + v, 0)
  const { rows } = await db.query<{ id: number }>(
    `insert into public.매입계산서(출처,승인번호,작성일자,상호,공급가액,합계금액,종류,비고) values ($1,$2,$3,'비밀상사',$4,$4,'일반','비밀비고') returning id`,
    [출처, 출처 === '홈택스' ? `A${Math.random()}` : null, 작성일자, 합])
  for (const [곳, 금액] of 배정) {
    const 공사 = typeof 곳 === 'number'
    await db.query('insert into public.매입계산서_배정(계산서_id,분류,배분항목,수주_id,금액) values ($1,$2,$3,$4,$5)',
      [rows[0].id, 공사 ? '공사' : 곳, 곳 === '수량배분' ? '크레인' : null, 공사 ? 곳 : null, 금액])
  }
}
const 손 = (수주_id: number, 투입일: string, 외주1 = 0, 외주2 = 0, 기타재료비 = 0) =>
  db.query('insert into public.투입실적(수주_id,투입일,외주1,외주2,기타재료비) values ($1,$2,$3,$4,$5)', [수주_id, 투입일, 외주1, 외주2, 기타재료비])
const 줄 = (수주_id: number, 날짜: string, 금액: number, 출처 = '계산서') => ({ 수주_id, 날짜, 금액, 출처 })

describe('무엇을 더하나', () => {
  it('2025-12-31은 빼고 2026-01-01부터 넣는다(계산서와 손 입력 모두)', async () => {
    const r = await 직원으로(async () => {
      await 계산서('2025-12-31', [[1, 100]]); await 계산서('2026-01-01', [[1, 200]])
      await 손(2, '2025-12-31', 1000); await 손(2, '2026-01-01', 300)
    })
    expect(r.행).toEqual([줄(1, '2026-01-01', 200), 줄(2, '2026-01-01', 300, '손입력')])
  })
  it('기준일 전 손 입력이 아무리 커도 고르기에 끼지 않는다', async () => {
    const r = await 직원으로(async () => { await 손(1, '2025-12-31', 9999); await 계산서('2026-01-05', [[1, 10]]) })
    expect(r.행).toEqual([줄(1, '2026-01-05', 10)])
  })
  it('공사로 지정한 줄만 넣고, 여러 공사로 나눈 계산서는 나눈 금액대로 넣는다. 수기 지출과 홈택스를 같이 센다', async () => {
    const r = await 직원으로(async () => {
      await 계산서('2026-03-05', [[1, 70], [2, 30], ['공통비', 5], ['공용배분', 6], ['투입실적포함', 7], ['수량배분', 8]], '홈택스')
      await 계산서('2026-03-05', [[1, 1]])
    })
    expect(r.행).toEqual([줄(1, '2026-03-05', 71), 줄(2, '2026-03-05', 30)])
  })
  it('음수 계산서를 그대로 더한다. 손 입력이 없으면 합계가 음수여도 버리지 않는다', async () => {
    const r = await 직원으로(async () => {
      await 계산서('2026-03-05', [[1, 100]]); await 계산서('2026-04-05', [[1, -100]]); await 계산서('2026-04-06', [[2, -40]])
    })
    expect(r.행).toEqual([줄(1, '2026-03-05', 100), 줄(1, '2026-04-05', -100), 줄(2, '2026-04-06', -40)])
  })
  it('아무것도 없으면 null이 아니라 빈 목록이다', async () =>
    expect(await 직원으로(async () => {})).toEqual({ 행: [], 업로드: [] }))
})

describe('큰 쪽 하나만 고르기', () => {
  it.each([
    ['손 입력만', null, 50, '손입력'],
    ['계산서만', 50, null, '계산서'],
    ['손 입력이 큼', 50, 51, '손입력'],
    ['계산서가 큼', 51, 50, '계산서'],
    ['같으면 계산서', 50, 50, '계산서'],
    ['취소로 음수가 된 계산서보다 손 입력', -10, 5, '손입력'],
  ])('%s', async (_, 장, 적음, 기대) => {
    const r = await 직원으로(async () => {
      if (장 !== null) await 계산서('2026-05-02', [[1, 장]])
      if (적음 !== null) await 손(1, '2026-06-03', 적음)
    })
    expect(r.행).toEqual([기대 === '계산서' ? 줄(1, '2026-05-02', 장!) : 줄(1, '2026-06-03', 적음!, '손입력')])
  })
  it('달마다가 아니라 공사 전체 합계로 고른다. 손 입력이 더 큰 달도 계산서로 나온다', async () => {
    const r = await 직원으로(async () => {
      await 손(1, '2026-01-10', 100); await 계산서('2026-01-20', [[1, 10]]); await 계산서('2026-12-20', [[1, 500]])
    })
    expect(r.행).toEqual([줄(1, '2026-01-20', 10), 줄(1, '2026-12-20', 500)])
  })
  it('손 입력은 외주1·외주2·기타재료비를 더하고, 고른 쪽의 날짜를 따른다. 공사마다 따로 고른다', async () => {
    const r = await 직원으로(async () => {
      await 손(1, '2026-02-01', 1, 2, 3); await 손(1, '2026-02-09', 4); await 손(1, '2026-02-10')
      await 계산서('2026-03-01', [[1, 9], [2, 9]]); await 손(2, '2026-02-01', 8)
    })
    expect(r.행).toEqual([줄(1, '2026-02-01', 6, '손입력'), 줄(1, '2026-02-09', 4, '손입력'), 줄(2, '2026-03-01', 9)])
  })
})

describe('권한과 내보내는 것', () => {
  const 자료 = async () => {
    await 계산서('2026-03-05', [[1, 70]])
    await db.exec("insert into public.매입계산서_업로드(기간시작,기간끝,전체건수,신규건수) values ('2026-03-01','2026-03-31',1,1)")
  }
  it.each([['관리자', 'authenticated', 관리자], ['일반 직원', 'authenticated', 직원], ['service_role', 'service_role', '']])(
    '%s은 같은 합계를 받는다', async (_, 역할, uid) =>
      expect((await 돌리기(역할, uid, 자료, 부르기)).행).toEqual([줄(1, '2026-03-05', 70)]))

  it('명단에 없는 계정과 로그인하지 않은 방문자는 0행이 아니라 오류다', async () => {
    await expect(돌리기('authenticated', 명단밖, 자료, 부르기)).rejects.toThrow(/권한이 없습니다/)
    await expect(돌리기('authenticated', '', 자료, 부르기)).rejects.toThrow(/권한이 없습니다/)
    await expect(돌리기('anon', '', 자료, 부르기)).rejects.toThrow(/permission denied/)
  })
  it('직원 응답에 거래처·비고가 없고, 계산서 표는 여전히 0행이다', async () => {
    const r = await 직원으로(자료)
    expect(Object.keys(r).sort()).toEqual(['업로드', '행'])
    expect(Object.keys(r.행[0]).sort()).toEqual(['금액', '날짜', '수주_id', '출처'])
    expect(Object.keys(r.업로드[0]).sort()).toEqual(['기간끝', '기간시작', '생성일'])
    expect(JSON.stringify(r)).not.toMatch(/비밀/)
    const 직접 = await 돌리기('authenticated', 직원, 자료, () => db.query('select id from public.매입계산서'))
    expect(직접.rows).toEqual([])
  })
  it('기준일 없이 부르면 오류다', async () =>
    expect(돌리기('authenticated', 직원, 자료, () => 부르기(null))).rejects.toThrow(/기준일/))
})
