-- 월급여 — 2026-12-29 (매입 계산서 2단계 PR-1: 공사별 이익 계산의 재료)
--
-- 왜: 고정단가 인건비가 실제와 어긋난다. 그 달 급여 총액을 상용직 인일로 공사에 나누려고 달마다 한 줄 적는다.
-- 근무월 기준이다(지급은 한 달 뒤). 1일로만 저장해 같은 달이 두 줄 생기지 않게 한다(unique + check).
-- 개인별 급여는 저장하지 않는다. 총액과 인원만 적는다.
-- 문지기: 읽기·쓰기 전부 is_admin(). 변경 기록(audit_log)에도 금액이 남지만 그 표도 관리자만 읽는다.
-- 수정일: 앱이 안 보내도 트리거가 찍는다.
--
-- 선행: 20260622090300(is_admin), 20260624120000(audit_trigger)
-- 적용: 운영 Supabase SQL 편집기에서 이 파일 통째로 1회 실행. 앱 배포보다 먼저. 멱등.
-- 롤백: drop table if exists public.월급여; drop function if exists public.월급여_수정찍기();

create table if not exists public.월급여 (
  id       bigint generated always as identity primary key,
  근무월   date not null unique check (extract(day from 근무월) = 1),
  급여총액 bigint not null check (급여총액 > 0),
  급여인원 int not null check (급여인원 > 0),
  메모     text not null default '',
  생성일   timestamptz not null default now(),
  수정일   timestamptz not null default now()
);

create or replace function public.월급여_수정찍기()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.수정일 := now();
  return new;
end;
$$;

drop trigger if exists 월급여_수정찍기 on public.월급여;
create trigger 월급여_수정찍기 before update on public.월급여
  for each row execute function public.월급여_수정찍기();

alter table public.월급여 enable row level security;
drop policy if exists 월급여_all_admin on public.월급여;
create policy 월급여_all_admin on public.월급여 for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop trigger if exists audit_월급여 on public.월급여;
create trigger audit_월급여 after insert or update or delete on public.월급여
  for each row execute function public.audit_trigger();

comment on table public.월급여 is '근무월별 급여 총액과 인원(관리자 전용). 공사별 이익 계산에 쓴다.';

-- 확인용: rowsecurity = true, 정책 1개
-- select tablename, rowsecurity from pg_tables where schemaname='public' and tablename='월급여';
-- select policyname, cmd, qual from pg_policies where tablename='월급여';
