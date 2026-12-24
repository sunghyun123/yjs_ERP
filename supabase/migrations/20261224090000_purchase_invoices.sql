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
