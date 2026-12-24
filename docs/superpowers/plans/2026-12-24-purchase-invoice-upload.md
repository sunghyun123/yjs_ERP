# 매입 계산서 올리기 (1단계 PR-1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 관리자가 홈택스 매입 목록 엑셀을 올리면 계산서가 ERP에 중복 없이 쌓이고, 달마다 미반영·잠정·확정이 보인다.

**Architecture:** 엑셀은 브라우저에서만 열어 검사하고 계좌·전화번호를 가린 뒤, DB 함수 하나를 한 번 불러 저장한다(호출 하나 = 한 트랜잭션). 파싱·가리기·달 상태는 DB와 화면을 모르는 순수 함수다. 네 표 모두 RLS로 관리자만 접근한다.

**Tech Stack:** Next.js 16, Supabase(Postgres RLS·RPC), xlsx 0.18.5(기존 의존성), vitest, PGlite

**설계 문서:** `docs/superpowers/specs/2026-12-24-purchase-invoice-cost-design.md`

---

## 시작 전에 읽을 것
- ⚠️ **공개 저장소다.** 실제 거래처명·계산서 금액·계좌·이름을 코드·테스트·커밋·PR·스크린샷에 넣지 않는다. 테스트 자료는 전부 지어낸 값이다.
- ⚠️ **로컬 개발 서버도 운영 DB를 본다.** 마이그레이션을 적용하기 전에는 `/admin/purchases`가 빨간 오류로 나오는 것이 정상이다.
- 아래 코드는 기획 세션에서 임시 폴더로 옮겨 검증했다: 테스트 33개, `tsc`, `eslint` 통과. 실제 홈택스 파일의 건수·공급가액·세액이 홈택스 표시와 같았다. **화면은 아직 브라우저로 보지 않았고 `next build`도 돌리지 않았다.**
- 작업마다 커밋하지 않고 **마지막에 한 번** 커밋한다. 커밋 메시지는 Claude가 초안을 쓰고 사용자가 확인한다.
- `.gitignore`의 `/*.xls`·`/*.pdf`는 기획 세션에서 추가했다(미커밋). 이 PR 커밋에 넣는다.

## 파일
| 파일 | 하는 일 |
|---|---|
| `supabase/migrations/20261224090000_purchase_invoices.sql` | 표 4개, RLS, 변경 기록, 저장 함수 2개(배정 저장은 PR-2 화면이 쓴다) |
| `src/lib/purchase-invoice/mask.ts` | 계좌·전화번호 가리기 |
| `src/lib/purchase-invoice/parse.ts` | 엑셀 행 → 계산서, 검사 |
| `src/lib/purchase-invoice/month-status.ts` | 달 상태 |
| `src/lib/purchase-invoice/read-file.ts` | 브라우저에서 엑셀 열기 |
| `src/app/(dashboard)/admin/purchases/page.tsx` | 서버 조회 |
| `src/app/(dashboard)/admin/purchases/_components/UploadPanel.tsx` | 파일 고르기, 미리보기, 저장 |
| `src/app/(dashboard)/admin/purchases/_components/PurchasesClient.tsx` | 달 선택, 목록 |
| 수정: `src/types/database.ts`, `src/components/sidebar/Sidebar.tsx`, `src/app/(dashboard)/orders/_components/OrderForm.tsx` | 타입, 메뉴, 삭제 실패 문구 |

---

### Task 1: 브랜치와 마이그레이션

**Files:** Create `supabase/migrations/20261224090000_purchase_invoices.sql` / Test `src/lib/purchase-invoice/database.test.ts`

- [ ] **Step 1: 브랜치 만들기**

Run: `git switch -c feat/purchase-invoice-upload`

- [ ] **Step 2: 실패하는 테스트 작성** — `src/lib/purchase-invoice/database.test.ts` 전체:

```ts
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
```

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run src/lib/purchase-invoice/database.test.ts`
Expected: FAIL — `ENOENT ... 20261224090000_purchase_invoices.sql`

- [ ] **Step 4: 마이그레이션 작성** — `supabase/migrations/20261224090000_purchase_invoices.sql` 전체:

```sql
-- 매입 계산서 원본·배정·거래처 규칙·업로드 기록 — 2026-12-24 (매입 계산서로 공사별 투입 계산 1단계)
--
-- 왜: 투입이 '수량 × 고정단가'라 실제 비용과 어긋난다. 홈택스 매입 목록 원본을 쌓고 공사에 지정한다.
--     1단계는 쌓기만 한다. 기존 투입 금액·매출손익은 바뀌지 않는다.
-- 문지기: 네 표 모두 읽기·쓰기 전부 is_admin(). admin/layout.tsx의 이동 처리는 화면 편의일 뿐이다.
-- 홈택스 원본은 수정·삭제 정책이 없다(아무도 못 고친다). 수기 지출만 삭제할 수 있고, 고칠 때는 지우고 다시 넣는다
--   (금액만 바뀌면 이미 저장한 배정 합계와 어긋나므로 update를 열지 않는다).
-- 저장은 함수 두 개로만 한다: 함수 호출 한 번 = 한 트랜잭션이라 반쪽 저장이 남지 않는다.
--
-- 선행: 20260622090300(is_admin), 20260624120000(audit_trigger)
-- 적용: 운영 Supabase SQL 편집기에서 이 파일 통째로 1회 실행. 앱 배포보다 먼저. 멱등.
-- 롤백: drop function if exists public.매입계산서_배정저장(bigint, jsonb), public.매입계산서_올리기(jsonb, date, date);
--       drop table if exists public.매입계산서_업로드, public.매입거래처_규칙, public.매입계산서_배정, public.매입계산서;

create table if not exists public.매입계산서 (
  id         bigint generated always as identity primary key,
  출처       text not null check (출처 in ('홈택스', '수기')),
  승인번호   text unique,
  작성일자   date not null,
  발급일자   date,
  공급자번호 text,
  상호       text not null,
  공급가액   bigint not null,          -- 수정 계산서는 음수 그대로
  세액       bigint not null default 0,
  합계금액   bigint not null,
  종류       text not null,
  품목       jsonb not null default '[]'::jsonb check (jsonb_typeof(품목) = 'array'),
  비고       text not null default '',
  생성일     timestamptz not null default now(),
  constraint 매입계산서_출처별_승인번호 check ((출처 = '홈택스') = (승인번호 is not null))
);
create index if not exists 매입계산서_작성일자_idx on public.매입계산서 (작성일자);

create table if not exists public.매입계산서_배정 (
  id        bigint generated always as identity primary key,
  계산서_id bigint not null references public.매입계산서(id) on delete cascade,
  분류      text not null check (분류 in ('공사', '수량배분', '공용배분', '공통비', '투입실적포함')),
  배분항목  text check (배분항목 in ('3W6W', '덤프', '접속', '크레인')),
  -- restrict: 비용이 달린 공사를 지우면 그 비용이 조용히 사라지므로 삭제를 막는다
  수주_id   bigint references public.수주(id) on delete restrict,
  금액      bigint not null,
  메모      text not null default '',
  생성일    timestamptz not null default now(),
  constraint 매입계산서_배정_짝 check (
    (분류 = '공사') = (수주_id is not null) and (분류 = '수량배분') = (배분항목 is not null)
  )
);
create index if not exists 매입계산서_배정_계산서_idx on public.매입계산서_배정 (계산서_id);
create index if not exists 매입계산서_배정_수주_idx on public.매입계산서_배정 (수주_id);

create table if not exists public.매입거래처_규칙 (
  id         bigint generated always as identity primary key,
  공급자번호 text not null unique,     -- 상호는 표기가 흔들려서 사업자번호로 찾는다
  상호       text not null,
  분류       text not null check (분류 in ('수량배분', '공용배분', '공통비', '투입실적포함')),
  배분항목   text check (배분항목 in ('3W6W', '덤프', '접속', '크레인')),
  생성일     timestamptz not null default now(),
  constraint 매입거래처_규칙_짝 check ((분류 = '수량배분') = (배분항목 is not null))
);

create table if not exists public.매입계산서_업로드 (
  id       bigint generated always as identity primary key,
  기간시작 date not null,
  기간끝   date not null,
  전체건수 int not null,
  신규건수 int not null,
  생성일   timestamptz not null default now(),
  check (기간시작 <= 기간끝)
);

-- ── 권한 ─────────────────────────────────────────────
alter table public.매입계산서        enable row level security;
alter table public.매입계산서_배정   enable row level security;
alter table public.매입거래처_규칙   enable row level security;
alter table public.매입계산서_업로드 enable row level security;

drop policy if exists 매입계산서_select_admin on public.매입계산서;
drop policy if exists 매입계산서_insert_admin on public.매입계산서;
drop policy if exists 매입계산서_delete_manual on public.매입계산서;
create policy 매입계산서_select_admin on public.매입계산서 for select to authenticated using ((select public.is_admin()));
create policy 매입계산서_insert_admin on public.매입계산서 for insert to authenticated with check ((select public.is_admin()));
create policy 매입계산서_delete_manual on public.매입계산서 for delete to authenticated using ((select public.is_admin()) and 출처 = '수기');

drop policy if exists 매입계산서_배정_all_admin on public.매입계산서_배정;
create policy 매입계산서_배정_all_admin on public.매입계산서_배정 for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists 매입거래처_규칙_all_admin on public.매입거래처_규칙;
create policy 매입거래처_규칙_all_admin on public.매입거래처_규칙 for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists 매입계산서_업로드_select_admin on public.매입계산서_업로드;
drop policy if exists 매입계산서_업로드_insert_admin on public.매입계산서_업로드;
create policy 매입계산서_업로드_select_admin on public.매입계산서_업로드 for select to authenticated using ((select public.is_admin()));
create policy 매입계산서_업로드_insert_admin on public.매입계산서_업로드 for insert to authenticated with check ((select public.is_admin()));

-- ── 변경 기록: 사람의 결정만 남긴다(홈택스 원본은 바뀌지 않으므로 제외) ──────────
drop trigger if exists audit_매입계산서_배정 on public.매입계산서_배정;
create trigger audit_매입계산서_배정 after insert or update or delete on public.매입계산서_배정
  for each row execute function public.audit_trigger();
drop trigger if exists audit_매입거래처_규칙 on public.매입거래처_규칙;
create trigger audit_매입거래처_규칙 after insert or update or delete on public.매입거래처_규칙
  for each row execute function public.audit_trigger();
drop trigger if exists audit_매입계산서_수기추가 on public.매입계산서;
create trigger audit_매입계산서_수기추가 after insert on public.매입계산서
  for each row when (new.출처 = '수기') execute function public.audit_trigger();
drop trigger if exists audit_매입계산서_수기삭제 on public.매입계산서;
create trigger audit_매입계산서_수기삭제 after delete on public.매입계산서
  for each row when (old.출처 = '수기') execute function public.audit_trigger();

-- ── 올리기 ────────────────────────────────────────────
create or replace function public.매입계산서_올리기(p_계산서들 jsonb, p_기간시작 date, p_기간끝 date)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_전체 int;
  v_신규 int;
  v_다름 text;
begin
  -- 이 줄이 없으면 읽기는 조용한 0행이 된다. 시끄럽게 막는다.
  if not public.is_admin() then
    raise exception '관리자만 올릴 수 있습니다.' using errcode = '42501';
  end if;
  if p_기간시작 is null or p_기간끝 is null or p_기간시작 > p_기간끝 then
    raise exception '조회 기간이 올바르지 않습니다.';
  end if;
  if p_계산서들 is null or jsonb_typeof(p_계산서들) <> 'array' or jsonb_array_length(p_계산서들) = 0 then
    raise exception '올릴 계산서가 없습니다.';
  end if;
  v_전체 := jsonb_array_length(p_계산서들);

  if exists (
    select 1 from jsonb_to_recordset(p_계산서들) as t(작성일자 date)
    where t.작성일자 is null or t.작성일자 not between p_기간시작 and p_기간끝
  ) then
    raise exception '조회 기간 밖의 계산서가 있습니다.';
  end if;

  -- 같은 승인번호는 같은 내용이어야 한다. 다르면 어느 쪽이 맞는지 알 수 없으므로 전부 취소한다.
  select string_agg(t.승인번호, ', ') into v_다름
  from jsonb_to_recordset(p_계산서들) as t(승인번호 text, 작성일자 date, 공급가액 bigint, 세액 bigint)
  join public.매입계산서 m on m.승인번호 = t.승인번호
  where (m.작성일자, m.공급가액, m.세액) is distinct from (t.작성일자, t.공급가액, t.세액);
  if v_다름 is not null then
    raise exception '이미 저장된 계산서와 내용이 다릅니다: %', v_다름;
  end if;

  insert into public.매입계산서
    (출처, 승인번호, 작성일자, 발급일자, 공급자번호, 상호, 공급가액, 세액, 합계금액, 종류, 품목, 비고)
  select '홈택스', t.승인번호, t.작성일자, t.발급일자, t.공급자번호, t.상호, t.공급가액, t.세액, t.합계금액, t.종류, t.품목, t.비고
  from jsonb_to_recordset(p_계산서들) as t(
    승인번호 text, 작성일자 date, 발급일자 date, 공급자번호 text, 상호 text,
    공급가액 bigint, 세액 bigint, 합계금액 bigint, 종류 text, 품목 jsonb, 비고 text)
  on conflict (승인번호) do nothing;
  get diagnostics v_신규 = row_count;

  insert into public.매입계산서_업로드 (기간시작, 기간끝, 전체건수, 신규건수)
  values (p_기간시작, p_기간끝, v_전체, v_신규);

  return jsonb_build_object('전체', v_전체, '신규', v_신규);
end;
$$;

-- ── 배정 저장 (화면은 PR-2) ─────────────────────────────
create or replace function public.매입계산서_배정저장(p_계산서_id bigint, p_배정들 jsonb)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_공급가액 bigint;
  v_합계 bigint;
  v_건수 int;
begin
  if not public.is_admin() then
    raise exception '관리자만 지정할 수 있습니다.' using errcode = '42501';
  end if;
  if p_배정들 is null or jsonb_typeof(p_배정들) <> 'array' then
    raise exception '배정 내용이 올바르지 않습니다.';
  end if;
  -- 같은 계산서를 두 사람이 동시에 저장하면 두 벌이 남을 수 있어 줄을 세운다.
  -- select ... for update를 쓰지 않는 이유: 홈택스 원본엔 update 정책이 없어 RLS가 그 행을 숨긴다.
  perform pg_advisory_xact_lock(hashtext('매입계산서_배정'), p_계산서_id::int);

  select 공급가액 into v_공급가액 from public.매입계산서 where id = p_계산서_id;
  if v_공급가액 is null then
    raise exception '계산서를 찾을 수 없습니다.';
  end if;

  delete from public.매입계산서_배정 where 계산서_id = p_계산서_id;
  insert into public.매입계산서_배정 (계산서_id, 분류, 배분항목, 수주_id, 금액, 메모)
  select p_계산서_id, t.분류, t.배분항목, t.수주_id, t.금액, coalesce(t.메모, '')
  from jsonb_to_recordset(p_배정들) as t(분류 text, 배분항목 text, 수주_id bigint, 금액 bigint, 메모 text);
  get diagnostics v_건수 = row_count;

  if v_건수 > 0 then
    select sum(금액) into v_합계 from public.매입계산서_배정 where 계산서_id = p_계산서_id;
    if v_합계 <> v_공급가액 then
      raise exception '나눈 금액의 합(%)이 공급가액(%)과 다릅니다.', v_합계, v_공급가액;
    end if;
  end if;
  return v_건수;
end;
$$;

revoke all on function public.매입계산서_올리기(jsonb, date, date) from public, anon;
revoke all on function public.매입계산서_배정저장(bigint, jsonb) from public, anon;
grant execute on function public.매입계산서_올리기(jsonb, date, date) to authenticated;
grant execute on function public.매입계산서_배정저장(bigint, jsonb) to authenticated;

-- 확인용: 네 표 모두 rowsecurity = true
-- select tablename, rowsecurity from pg_tables where schemaname='public' and tablename like '매입%';
```

- [ ] **Step 5: 통과 확인**

Run: `npx vitest run src/lib/purchase-invoice/database.test.ts`
Expected: 9 passed

### Task 2: 계좌·전화번호 가리기

**Files:** Create `src/lib/purchase-invoice/mask.ts` / Test `src/lib/purchase-invoice/mask.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성** — `src/lib/purchase-invoice/mask.test.ts` 전체:

```ts
import { describe, expect, it } from 'vitest'
import { 가리기 } from './mask'

describe('가리기', () => {
  it.each([
    ['가나은행 123-456789-01-234 홍길동', '가나은행 # 홍길동'],
    ['123456 01 789012', '#'],
    ['담당 010-1234-5678', '담당 #'],
    ['010)1234-5678', '#'],
    ['010.1234.5', '#'],
    ['계좌 1234567890123(홍길동)', '계좌 #(홍길동)'],
  ])('%s → %s', (입력, 기대) => { expect(가리기(입력)).toBe(기대) })

  it.each([
    '가나동 421-6외 2필지',
    '작업 26.10.24~26.10.30',
    '22.9KV TR-CN/CE-W 325SQ 1C',
    '장비임대(12/17,18)',
    '신설 5-2공구 #1',
    '당초 승인번호 (20260101-10260101-12345678)',
  ])('가리지 않는다: %s', (글) => { expect(가리기(글)).toBe(글) })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/lib/purchase-invoice/mask.test.ts`
Expected: FAIL — `./mask` 를 찾지 못함

- [ ] **Step 3: 구현** — `src/lib/purchase-invoice/mask.ts` 전체:

```ts
// src/lib/purchase-invoice/mask.ts
// 비고·품목에 섞인 계좌번호와 전화번호를 저장 전에 가린다. 저장할 이유가 없는 정보라 브라우저 밖으로 내보내지 않는다.

const 승인번호 = /(\d{8}-\d{8}-\d{8})/
// 하이픈·점·공백으로 이어진 숫자 덩어리
const 숫자덩어리 = /\d(?:[\s.\-－‐–]*\d)+/g
// 010)1234-5678처럼 괄호가 낀 전화번호까지. 끝이 잘린 번호도 있어 마지막 자리는 1~4자리.
const 전화번호 = /(?<!\d)01[016789][\s.\-－‐–)]*\d{3,4}[\s.\-－‐–]*\d{1,4}/g

export function 가리기(글: string): string {
  return 글
    .split(승인번호) // 당초 승인번호는 수정 계산서의 짝을 찾는 열쇠라 남긴다
    .map((조각, i) => i % 2 === 1 ? 조각 : 조각
      .replace(전화번호, '#')
      .replace(숫자덩어리, (m) => (m.replace(/\D/g, '').length >= 9 ? '#' : m)))
    .join('')
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/lib/purchase-invoice/mask.test.ts`
Expected: 12 passed

### Task 3: 엑셀 읽기와 검사

**Files:** Create `src/lib/purchase-invoice/parse.ts`, `src/lib/purchase-invoice/read-file.ts` / Test `src/lib/purchase-invoice/parse.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성** — `src/lib/purchase-invoice/parse.test.ts` 전체:

```ts
// 자료는 전부 지어낸 값이다(공개 저장소 — 실제 거래처·금액을 넣지 않는다).
import { describe, expect, it } from 'vitest'
import { parse매입목록, type 시트 } from './parse'

const 제목 = ['작성일자', '승인번호', '발급일자', '전송일자', '공급자사업자등록번호', '종사업장번호', '상호', '대표자명', '주소',
  '공급받는자사업자등록번호', '종사업장번호', '상호', '대표자명', '주소', '합계금액', '공급가액', '세액',
  '전자세금계산서분류', '전자세금계산서종류', '발급유형', '비고', '영수/청구 구분', '공급자 이메일', '공급받는자 이메일1', '공급받는자 이메일2',
  '품목일자', '품목명', '품목규격', '품목수량', '품목단가', '품목공급가액', '품목세액', '품목비고']
const 행 = (승인: string, 공급가액: number, 세액: number, 날짜 = '2026-01-10', 비고 = '') =>
  [날짜, 승인, 날짜, 날짜, '000-00-00001', '', '가나상사', '홍길동', '서울 어딘가', '000-00-00002', '', '우리회사', '김대표', '경기 어딘가',
    공급가액 + 세액, 공급가액, 세액, '세금계산서', '일반', '인터넷발급', 비고, '청구', 'a@example.com', 'b@example.com', '']
const 품목제목 = ['승인번호', '품목순번', '공급자등록번호', '공급받는자등록번호', '일자', '품목명', '규격', '수량', '단가', '공급가액', '세액', '비고']
const 품목행 = (승인: string, 공급가액: number, 품목명 = '자재') => [승인, '1', '', '', '2026-01-10', 품목명, '', '1', '', 공급가액, 0, '']

function 파일(행들: unknown[][], 품목들: unknown[][], 바꿈: { 총공급가액?: string; 구분?: string; 제목?: string[] } = {}): Record<string, 시트> {
  const 합 = (i: number) => 행들.reduce((s, r) => s + Number(r[i]), 0)
  return {
    세금계산서: [
      ['사업자 등록번호', '000-00-00002', '상호', '우리회사'], [],
      ['총 합계금액', 합(14).toLocaleString(), '총 공급가액', 바꿈.총공급가액 ?? 합(15).toLocaleString(), '총 세액', 합(16).toLocaleString()], [],
      [`${바꿈.구분 ?? '매입'} 전자(수정) 세금계산서 목록조회`], 바꿈.제목 ?? 제목, ...행들,
    ],
    품목: [[], [], [], [], 품목제목, ...품목들],
  }
}
const 오류들 = (r: ReturnType<typeof parse매입목록>) => (r.ok ? [] : r.오류)

describe('parse매입목록', () => {
  it('정상 파일을 읽고, 저장하지 않을 정보는 결과에 없다', () => {
    const r = parse매입목록(파일(
      [행('A', 1000, 100, '2026-01-20', '가나은행 123-456789-01-234'), 행('B', 2000, 200, '2026-01-05')],
      [품목행('A', 400, '전선'), 품목행('A', 600, '관로'), 품목행('B', 2000)],
    ))
    if (!r.ok) throw new Error(r.오류.join())
    expect(r).toMatchObject({ 첫날: '2026-01-05', 끝날: '2026-01-20', 공급가액합: 3000 })
    expect(r.계산서[0]).toMatchObject({ 상호: '가나상사', 종류: '세금계산서 / 일반', 비고: '가나은행 #' })
    expect(r.계산서[0].품목.map((p) => p.품목명)).toEqual(['전선', '관로'])
    expect(JSON.stringify(r)).not.toMatch(/홍길동|example\.com|서울 어딘가|우리회사/)
  })

  it('음수(수정) 계산서를 그대로 읽는다', () => {
    const r = parse매입목록(파일([행('A', 1000, 100), 행('B', -1000, -100)], [품목행('A', 1000), 품목행('B', -1000)]))
    expect(r).toMatchObject({ ok: true, 공급가액합: 0 })
  })

  it('파일에 적힌 총액과 다르면 거절한다', () => {
    const r = parse매입목록(파일([행('A', 1000, 100)], [품목행('A', 1000)], { 총공급가액: '9,999' }))
    expect(오류들(r)).toEqual(["'총 공급가액'이 파일에는 9,999원, 행 합계는 1,000원입니다."])
  })

  it('품목 합계가 다르거나 품목이 없으면 거절한다', () => {
    expect(오류들(parse매입목록(파일([행('A', 1000, 100)], [품목행('A', 999)])))).toEqual(['7행: 품목 합계가 공급가액과 다릅니다.'])
    expect(오류들(parse매입목록(파일([행('A', 1000, 100)], [])))).toEqual(['7행: 품목 합계가 공급가액과 다릅니다.'])
  })

  it('승인번호가 겹치면 거절한다', () => {
    const r = parse매입목록(파일([행('A', 1000, 100), 행('A', 1000, 100)], [품목행('A', 1000)]))
    expect(오류들(r)).toContain('8행: 승인번호가 겹칩니다.')
  })

  it('금액을 못 읽으면 0원으로 넘기지 않고 거절한다', () => {
    const 깨진행 = 행('A', 1000, 100); 깨진행[15] = ''
    expect(오류들(parse매입목록(파일([깨진행], [품목행('A', 1000)])))).toContain('7행을 읽지 못했습니다.')
  })

  it('매출 파일·다른 엑셀·열이 바뀐 파일을 거절한다', () => {
    expect(오류들(parse매입목록(파일([행('A', 1000, 100)], [품목행('A', 1000)], { 구분: '매출' })))[0]).toMatch(/매입 목록 파일이 아닙니다/)
    expect(오류들(parse매입목록({ Sheet1: [['x']] }))[0]).toMatch(/홈택스 엑셀이 아닙니다/)
    const 바뀐제목 = 제목.map((t) => (t === '공급가액' ? '금액' : t))
    expect(오류들(parse매입목록(파일([행('A', 1000, 100)], [품목행('A', 1000)], { 제목: 바뀐제목 })))[0]).toBe('필요한 열이 없습니다: 공급가액')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/lib/purchase-invoice/parse.test.ts`
Expected: FAIL — `./parse` 를 찾지 못함

- [ ] **Step 3: 구현** — `src/lib/purchase-invoice/parse.ts` 전체:

```ts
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
```

`src/lib/purchase-invoice/read-file.ts` 전체:

```ts
// src/lib/purchase-invoice/read-file.ts
// 엑셀 파일은 브라우저에서만 연다. 원본(이메일·계좌·주소 포함)은 서버로 보내지 않는다.
import { parse매입목록, type 시트, type 파싱결과 } from './parse'

export async function read매입파일(file: File): Promise<파싱결과> {
  try {
    const XLSX = await import('xlsx')
    const book = XLSX.read(await file.arrayBuffer())
    const 시트들: Record<string, 시트> = {}
    for (const 이름 of book.SheetNames) {
      시트들[이름] = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[이름], { header: 1, defval: '', blankrows: true })
    }
    return parse매입목록(시트들)
  } catch {
    return { ok: false, 오류: ['엑셀 파일을 열지 못했습니다. 홈택스에서 받은 파일인지 확인해 주세요.'] }
  }
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/lib/purchase-invoice/parse.test.ts`
Expected: 7 passed

### Task 4: 달 상태

**Files:** Create `src/lib/purchase-invoice/month-status.ts` / Test `src/lib/purchase-invoice/month-status.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성** — `src/lib/purchase-invoice/month-status.test.ts` 전체:

```ts
import { describe, expect, it } from 'vitest'
import { 달상태판정 } from './month-status'

const 올림 = (기간시작: string, 기간끝: string, 생성일: string) => ({ 기간시작, 기간끝, 생성일 })

describe('달상태판정', () => {
  it('겹치는 업로드가 없으면 미반영', () => {
    expect(달상태판정('2026-11', [])).toBe('미반영')
    expect(달상태판정('2026-11', [올림('2026-12-01', '2026-12-31', '2027-01-15T00:00:00Z')])).toBe('미반영')
  })

  it('다음 달 10일과 11일의 경계를 KST로 가른다', () => {
    // UTC 12/10 14:59 = KST 12/10 23:59, UTC 12/10 15:00 = KST 12/11 00:00
    expect(달상태판정('2026-11', [올림('2026-09-01', '2026-12-10', '2026-12-10T14:59:00Z')])).toBe('잠정')
    expect(달상태판정('2026-11', [올림('2026-09-01', '2026-12-10', '2026-12-10T15:00:00Z')])).toBe('확정')
  })

  it('늦게 올렸어도 달 전체를 덮지 못하면 잠정', () => {
    expect(달상태판정('2026-11', [올림('2026-11-02', '2026-11-30', '2026-12-20T00:00:00Z')])).toBe('잠정')
  })

  it('여러 번 나눠 올려 이어지면 확정, 하루라도 비면 잠정', () => {
    const 앞 = 올림('2026-11-01', '2026-11-15', '2026-12-20T00:00:00Z')
    expect(달상태판정('2026-11', [올림('2026-11-16', '2026-11-30', '2026-12-20T00:00:00Z'), 앞])).toBe('확정')
    expect(달상태판정('2026-11', [올림('2026-11-17', '2026-11-30', '2026-12-20T00:00:00Z'), 앞])).toBe('잠정')
  })

  it('12월은 다음 해 1월 11일부터 확정', () => {
    expect(달상태판정('2026-12', [올림('2026-12-01', '2026-12-31', '2027-01-10T00:00:00Z')])).toBe('잠정')
    expect(달상태판정('2026-12', [올림('2026-12-01', '2026-12-31', '2027-01-11T00:00:00Z')])).toBe('확정')
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run src/lib/purchase-invoice/month-status.test.ts`
Expected: FAIL — `./month-status` 를 찾지 못함

- [ ] **Step 3: 구현** — `src/lib/purchase-invoice/month-status.ts` 전체:

```ts
// src/lib/purchase-invoice/month-status.ts
// 그 달 계산서가 다 들어왔나. '안 올림'을 0원으로 보이지 않게 하는 판정이다.
import { formatKST } from '@/lib/kst'

export type 업로드기간 = { 기간시작: string; 기간끝: string; 생성일: string }
export type 달상태 = '미반영' | '잠정' | '확정'

/** 'YYYY-MM-DD'에 날수를 더한다. 날짜끼리의 계산이라 시간대가 끼지 않게 UTC로만 다룬다. */
function 더하기(날짜: string, 일: number): string {
  const [y, m, d] = 날짜.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 일)).toISOString().slice(0, 10)
}

/** 달: 'YYYY-MM' */
export function 달상태판정(달: string, 업로드들: 업로드기간[]): 달상태 {
  const [y, m] = 달.split('-').map(Number)
  const 첫날 = `${달}-01`
  const 다음달첫날 = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
  const 끝날 = 더하기(다음달첫날, -1)

  const 겹침 = 업로드들.filter((u) => u.기간시작 <= 끝날 && u.기간끝 >= 첫날)
  if (!겹침.length) return '미반영'

  // 월합계 계산서 발급 기한이 다음 달 10일 → 11일(KST)부터 올린 것만 '다 들어왔다'의 근거가 된다.
  const 확정가능일 = 더하기(다음달첫날, 10)
  const 늦게올림 = 겹침
    .filter((u) => formatKST(new Date(u.생성일)) >= 확정가능일)
    .sort((a, b) => a.기간시작.localeCompare(b.기간시작))
  let 다음필요 = 첫날
  for (const u of 늦게올림) {
    if (u.기간시작 > 다음필요) break // 빈 날이 있다
    if (u.기간끝 >= 다음필요) 다음필요 = 더하기(u.기간끝, 1)
  }
  return 다음필요 > 끝날 ? '확정' : '잠정'
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run src/lib/purchase-invoice/month-status.test.ts`
Expected: 5 passed

### Task 5: 타입·메뉴·문구

**Files:** Modify `src/types/database.ts`, `src/components/sidebar/Sidebar.tsx`, `src/app/(dashboard)/orders/_components/OrderForm.tsx`

- [ ] **Step 1: `src/types/database.ts` 네 곳 수정**

import에 `Json` 추가:

```ts
import type { EquipmentFunctions, EquipmentTables, Json } from '@/lib/equipment/types'
```

`공사이력카드_설정` 표 바로 뒤에 추가:

```ts
      매입계산서: {
        // 홈택스 원본은 수정·삭제 정책이 없다. 쓰기는 매입계산서_올리기 함수로만 한다.
        Row: {
          id: number; 출처: '홈택스' | '수기'; 승인번호: string | null; 작성일자: string; 발급일자: string | null
          공급자번호: string | null; 상호: string; 공급가액: number; 세액: number; 합계금액: number
          종류: string; 품목: Json; 비고: string; 생성일: string
        }
        Insert: {
          출처: '홈택스' | '수기'; 승인번호?: string | null; 작성일자: string; 발급일자?: string | null
          공급자번호?: string | null; 상호: string; 공급가액: number; 세액?: number; 합계금액: number
          종류: string; 품목?: Json; 비고?: string
        }
        Update: Record<string, never>
        Relationships: []
      }
      매입계산서_업로드: {
        Row: { id: number; 기간시작: string; 기간끝: string; 전체건수: number; 신규건수: number; 생성일: string }
        Insert: { 기간시작: string; 기간끝: string; 전체건수: number; 신규건수: number }
        Update: Record<string, never>
        Relationships: []
      }
```

`Functions: EquipmentFunctions` 를 교체:

```ts
    Functions: EquipmentFunctions & {
      매입계산서_올리기: { Args: { p_계산서들: Json; p_기간시작: string; p_기간끝: string }; Returns: Json }
    }
```

`공사이력카드_설정Row` export 다음 줄에 추가:

```ts
export type 매입계산서Row = Database['public']['Tables']['매입계산서']['Row']
export type 매입계산서_업로드Row = Database['public']['Tables']['매입계산서_업로드']['Row']
```

`매입계산서_배정`·`매입거래처_규칙` 타입은 쓰는 곳이 생기는 PR-2에서 넣는다.

- [ ] **Step 2: `Sidebar.tsx` `adminNav`에서 공사단가 관리 다음 줄에 추가**

```ts
  { href: '/admin/purchases', label: '매입 계산서' },
```

- [ ] **Step 3: `OrderForm.tsx` `handleDelete`의 실패 문구 교체**

```ts
      showToast(false, '연결된 투입실적/공사이력/매입 계산서가 있어 삭제할 수 없습니다.')
```

### Task 6: 화면

**Files:** Create `src/app/(dashboard)/admin/purchases/page.tsx`, `src/app/(dashboard)/admin/purchases/_components/UploadPanel.tsx`, `src/app/(dashboard)/admin/purchases/_components/PurchasesClient.tsx`

- [ ] **Step 1: 조회 페이지** — `src/app/(dashboard)/admin/purchases/page.tsx` 전체:

```tsx
import { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/supabase/fetch-all'
import { partsKST } from '@/lib/kst'
import type { 매입계산서Row, 매입계산서_업로드Row } from '@/types/database'
import { PurchasesClient } from './_components/PurchasesClient'

export const metadata = { title: '매입 계산서 | 영전사 ERP' }

export default async function Page() {
  const supabase = await createClient()
  let 자료: { 계산서들: 매입계산서Row[]; 업로드들: 매입계산서_업로드Row[] } | null = null
  try {
    const [계산서들, 업로드들] = await Promise.all([
      fetchAllRows<매입계산서Row>('매입 계산서', (from, to) => supabase.from('매입계산서').select().order('id').range(from, to)),
      fetchAllRows<매입계산서_업로드Row>('업로드 기록', (from, to) => supabase.from('매입계산서_업로드').select().order('id').range(from, to)),
    ])
    자료 = { 계산서들, 업로드들 }
  } catch (e) {
    // 조회 실패를 빈 목록으로 바꾸지 않는다. '매입 0원'과 구분돼야 한다.
    console.error('[admin/purchases]', e)
  }
  const { year, month } = partsKST()

  return (
    <div className="p-4 md:p-6">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-gray-900">매입 계산서</h1>
        <p className="text-sm text-gray-400 mt-0.5">홈택스 매입 목록을 한 달에 한 번, 최근 3개월을 통째로 올립니다 · 관리자 전용</p>
      </div>
      {자료 ? (
        <PurchasesClient {...자료} 이번달={`${year}-${String(month).padStart(2, '0')}`} />
      ) : (
        <p className="max-w-xl rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          매입 계산서를 불러오지 못했습니다. 새로고침해 주세요. (계속되면 DB에 표가 만들어졌는지 확인)
        </p>
      )}
    </div>
  )
}
```

- [ ] **Step 2: 업로드** — `src/app/(dashboard)/admin/purchases/_components/UploadPanel.tsx` 전체:

```tsx
'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { 파싱결과 } from '@/lib/purchase-invoice/parse'
import { read매입파일 } from '@/lib/purchase-invoice/read-file'

const 원 = (n: number) => `${n.toLocaleString('ko-KR')}원`

export function UploadPanel({ 저장된승인번호 }: { 저장된승인번호: Set<string> }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [결과, set결과] = useState<파싱결과 | null>(null)
  const [시작, set시작] = useState('')
  const [끝, set끝] = useState('')
  const [saving, setSaving] = useState(false)
  const [알림, set알림] = useState<{ ok: boolean; msg: string } | null>(null)

  const handleFile = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    if (!file) return
    set알림(null)
    const r = await read매입파일(file)
    input.value = '' // 같은 파일을 고쳐서 다시 골라도 change가 나가게
    set결과(r)
    if (r.ok) { set시작(r.첫날); set끝(r.끝날) }
  }

  const 새것 = 결과?.ok ? 결과.계산서.filter((r) => !저장된승인번호.has(r.승인번호)) : []
  const 기간오류 = 결과?.ok && (!시작 || !끝 || 시작 > 결과.첫날 || 끝 < 결과.끝날)

  const handleSave = async () => {
    if (!결과?.ok) return
    setSaving(true)
    const { data, error } = await supabase.rpc('매입계산서_올리기', {
      p_계산서들: 결과.계산서, p_기간시작: 시작, p_기간끝: 끝,
    })
    setSaving(false)
    if (error) { set알림({ ok: false, msg: `저장하지 못했습니다. 아무것도 저장되지 않았습니다. (${error.message})` }); return }
    // 건수는 화면이 센 값이 아니라 DB가 실제로 넣은 값을 보여준다.
    const { 신규 } = data as { 신규: number }
    set알림({ ok: true, msg: `저장했습니다. 새 계산서 ${신규}건.` })
    set결과(null)
    router.refresh()
  }

  return (
    <section className="rounded-xl bg-white p-5 shadow-sm">
      <label htmlFor="hometax-file" className="block text-sm font-medium text-gray-700">홈택스 매입 전자세금계산서 목록 (엑셀)</label>
      <input
        id="hometax-file" type="file" accept=".xls,.xlsx" disabled={saving}
        onChange={(e) => handleFile(e.currentTarget)}
        className="mt-2 block text-sm text-gray-600 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-sm file:text-blue-700"
      />

      {결과 && !결과.ok && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          <p className="font-medium">이 파일은 저장할 수 없습니다.</p>
          <ul className="mt-1 list-disc pl-5">
            {결과.오류.slice(0, 5).map((m) => <li key={m}>{m}</li>)}
          </ul>
          {결과.오류.length > 5 && <p className="mt-1">외 {결과.오류.length - 5}건</p>}
        </div>
      )}

      {결과?.ok && (
        <div className="mt-4 space-y-3 text-sm">
          <p className="text-gray-700">
            전체 {결과.계산서.length}건 · {원(결과.공급가액합)} (공급가액) — 새 계산서{' '}
            <b>{새것.length}건 · {원(새것.reduce((s, r) => s + r.공급가액, 0))}</b>, 이미 있음 {결과.계산서.length - 새것.length}건
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-gray-600">홈택스에서 조회한 기간</span>
            <Input type="date" max="9999-12-31" aria-label="조회 시작일" className="h-9 w-40" value={시작} onChange={(e) => set시작(e.target.value)} />
            <span>~</span>
            <Input type="date" max="9999-12-31" aria-label="조회 종료일" className="h-9 w-40" value={끝} onChange={(e) => set끝(e.target.value)} />
            <Button size="sm" onClick={handleSave} disabled={saving || !!기간오류}>{saving ? '저장 중...' : '저장'}</Button>
          </div>
          <p className={기간오류 ? 'text-xs text-red-600' : 'text-xs text-gray-400'}>
            {기간오류
              ? `기간은 파일의 첫 계산서(${결과.첫날})부터 마지막 계산서(${결과.끝날})까지를 포함해야 합니다.`
              : '홈택스에서 고른 기간과 다르면 고쳐 주세요. 이 기간으로 달이 다 채워졌는지 판단합니다.'}
          </p>
        </div>
      )}

      {알림 && <p role="status" className={알림.ok ? 'mt-3 text-sm text-green-600' : 'mt-3 text-sm text-red-600'}>{알림.msg}</p>}
    </section>
  )
}
```

- [ ] **Step 3: 목록** — `src/app/(dashboard)/admin/purchases/_components/PurchasesClient.tsx` 전체:

```tsx
'use client'

import { useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import { 달상태판정, type 달상태 } from '@/lib/purchase-invoice/month-status'
import type { 매입계산서Row, 매입계산서_업로드Row } from '@/types/database'
import { UploadPanel } from './UploadPanel'

const 상태설명: Record<달상태, { 색: string; 글: string }> = {
  미반영: { 색: 'bg-red-50 text-red-700', 글: '이 달 자료를 올린 적이 없습니다. 비용이 0원이라는 뜻이 아닙니다.' },
  잠정: { 색: 'bg-amber-50 text-amber-700', 글: '계산서가 더 들어올 수 있습니다. 다음 달 11일 이후에 다시 올리면 확정됩니다.' },
  확정: { 색: 'bg-green-50 text-green-700', 글: '발급 기한이 지난 뒤 이 달 전체를 올렸습니다.' },
}

function 품목요약(품목: 매입계산서Row['품목']): string {
  const 목록 = (Array.isArray(품목) ? 품목 : []) as { 품목명?: string; 규격?: string }[]
  if (!목록.length) return ''
  const 첫째 = [목록[0].품목명, 목록[0].규격].filter(Boolean).join(' ')
  return 목록.length > 1 ? `${첫째} 외 ${목록.length - 1}건` : 첫째
}

interface Props {
  계산서들: 매입계산서Row[]
  업로드들: 매입계산서_업로드Row[]
  이번달: string
}

export function PurchasesClient({ 계산서들, 업로드들, 이번달 }: Props) {
  const [달, set달] = useState(이번달)
  const 저장된승인번호 = useMemo(() => new Set(계산서들.flatMap((r) => r.승인번호 ?? [])), [계산서들])
  // 큰 금액부터. 취소(음수) 계산서도 크기로 견준다.
  const 이달 = useMemo(
    () => 계산서들.filter((r) => r.작성일자.startsWith(달)).sort((a, b) => Math.abs(b.공급가액) - Math.abs(a.공급가액)),
    [계산서들, 달],
  )
  const 상태 = 달 ? 달상태판정(달, 업로드들) : null

  return (
    <div className="space-y-5">
      <UploadPanel 저장된승인번호={저장된승인번호} />

      <section className="rounded-xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="month" max="9999-12" aria-label="달 선택" value={달} onChange={(e) => set달(e.target.value)}
            className="h-9 rounded-md border border-gray-200 px-3 text-sm"
          />
          {상태 && <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium', 상태설명[상태].색)}>{상태}</span>}
          {상태 && 상태 !== '미반영' && (
            <span className="text-sm text-gray-700">
              {이달.length}건 · 공급가액 <b>{이달.reduce((s, r) => s + r.공급가액, 0).toLocaleString('ko-KR')}원</b>
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-gray-400">{상태 ? 상태설명[상태].글 : '달을 골라 주세요.'}</p>

        {이달.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-gray-500">
                  <th className="py-2 pr-3 font-medium">작성일자</th>
                  <th className="py-2 pr-3 font-medium">거래처</th>
                  <th className="py-2 pr-3 font-medium">품목</th>
                  <th className="py-2 pr-3 font-medium">비고</th>
                  <th className="py-2 text-right font-medium">공급가액</th>
                </tr>
              </thead>
              <tbody>
                {이달.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100 align-top">
                    <td className="whitespace-nowrap py-2 pr-3 text-gray-600">{r.작성일자}</td>
                    <td className="py-2 pr-3 text-gray-900">
                      {r.상호}
                      {r.종류.startsWith('수정') && <span className="ml-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">수정</span>}
                    </td>
                    <td className="py-2 pr-3 text-gray-600">{품목요약(r.품목)}</td>
                    <td className="py-2 pr-3 text-gray-500">{r.비고}</td>
                    <td className={cn('whitespace-nowrap py-2 text-right tabular-nums', r.공급가액 < 0 && 'text-red-600')}>
                      {r.공급가액.toLocaleString('ko-KR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
```

- [ ] **Step 4: 전체 검사** (서로 무관하므로 동시에 돌려도 된다. `build`는 따로)

Run: `npm test` / `npx tsc --noEmit` / `npm run lint`
Expected: 모두 오류 0. 기존 테스트도 전부 통과

Run: `npm run build`
Expected: 성공, 경로 목록에 `/admin/purchases`

### Task 7: 적용과 화면 확인

- [ ] **Step 1: 여기서 멈추고 사용자에게 요청** — 운영 Supabase SQL 편집기에서 `supabase/migrations/20261224090000_purchase_invoices.sql`를 통째로 1회 실행. 기존 표와 데이터는 바꾸지 않고 새 표만 만든다. 확인용 쿼리에서 네 표 모두 `rowsecurity = true`여야 한다.
- [ ] **Step 2: 실제 업로드도 사용자 승인 뒤에** — 로컬에서 올려도 운영 DB에 저장된다. 홈택스 원본은 화면에서 지울 수 없다.
- [ ] **Step 3: 관리자 계정으로 확인** (스크린샷을 PR에 붙이지 않는다)
  - 파일을 고르면 건수와 공급가액이 홈택스 화면의 총액과 같다.
  - 저장 뒤 같은 파일을 다시 고르면 "새 계산서 0건".
  - 기간 시작일을 파일의 첫 계산서보다 뒤로 바꾸면 저장 버튼이 막힌다.
  - 엑셀이 아닌 파일이나 매출 목록은 이유를 보여주고 거절한다.
  - 올린 적 없는 달은 `미반영`, 이번 달은 `잠정`.
  - 비고에 계좌·전화번호가 `#`으로 보인다.
- [ ] **Step 4: 관리자가 아닌 계정** — `/admin/purchases` 주소를 직접 쳐도 홈으로 돌아간다. 저장 함수 거절은 Task 1 테스트가 확인한다.

### Task 8: 리뷰와 커밋

- [ ] **Step 1: 리뷰** — Claude가 변경 전체를 검토하고 고친다. 사용자 판단이 필요한 것만 묻는다.
- [ ] **Step 2: 커밋 전 확인**

Run: `git status --short`
Expected: 이 계획의 파일, `.gitignore`, 설계·계획 문서만. `docs/공사이력카드 자동화/`는 이 작업과 무관하므로 넣지 않는다. 파일을 이름으로 골라 `git add` 한다.

- [ ] **Step 3: 커밋** — 메시지 초안을 사용자가 확인한 뒤 커밋 → 푸시 → PR → 머지. 무엇이 바뀌었고 문제가 나면 어디를 볼지 5줄 안으로 알린다.
- [ ] **Step 4:** 설계 문서의 상태 줄을 갱신하고 PR-1 결과(바뀐 것·확인한 것·PR 번호·남은 일, 실제 금액 제외)를 2~3줄 남긴 뒤 PR-2 기획 세션 프롬프트를 쓴다. 개발 보고서는 쓰지 않는다(PR-2가 끝난 뒤 한 번).

## 배포 순서
마이그레이션(Task 7) → 머지 → 운영 배포(사용자). 순서가 바뀌면 이 화면만 오류로 보이고 다른 화면에는 영향이 없다.
