-- 손익비교_자료 — 2026-12-30 (매출손익 비교표 PR-1: 손으로 넣는 월별 합계)
--
-- 왜: ERP 손익이 경리 집계표, 실제 계산서와 얼마나 다른지 매출손익 화면에서 나란히 보려고 달마다 한 줄 적는다.
-- 매입 계산서는 이미 올린 자료에서 더하므로 여기 없다. 매출 계산서는 월 합계만 적는다(거래처 정보를 들이지 않는다).
-- 단위는 모두 원이다. 빈칸(null)은 '아직 모름', 0은 '그 달에 0원'이다.
-- 문지기: 읽기·쓰기 전부 is_admin(). 변경 기록(audit_log)에도 금액이 남지만 그 표도 관리자만 읽는다.
-- 수정일: 앱이 안 보내도 트리거가 찍는다.
--
-- 선행: 20260622090300(is_admin), 20260624120000(audit_trigger)
-- 적용: 운영 Supabase SQL 편집기에서 이 파일 통째로 1회 실행. 앱 배포보다 먼저. 멱등.
-- 롤백: drop table if exists public.손익비교_자료; drop function if exists public.손익비교_자료_수정찍기();

create table if not exists public.손익비교_자료 (
  id            bigint generated always as identity primary key,
  달            date not null unique check (extract(day from 달) = 1),
  집계표_매출   bigint,
  집계표_비용   bigint,
  계산서_매출   bigint,   -- 공급가액. 수정 계산서 때문에 음수일 수 있다
  계산서_기준일 date,     -- 홈택스에서 조회한 끝날
  생성일        timestamptz not null default now(),
  수정일        timestamptz not null default now(),
  constraint 손익비교_집계표_짝   check ((집계표_매출 is null) = (집계표_비용 is null)),
  constraint 손익비교_계산서_짝   check ((계산서_매출 is null) = (계산서_기준일 is null)),
  constraint 손익비교_빈줄_금지   check (집계표_매출 is not null or 계산서_매출 is not null),
  constraint 손익비교_기준일_범위 check (계산서_기준일 >= 달)
);

create or replace function public.손익비교_자료_수정찍기()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.수정일 := now();
  return new;
end;
$$;

drop trigger if exists 손익비교_자료_수정찍기 on public.손익비교_자료;
create trigger 손익비교_자료_수정찍기 before update on public.손익비교_자료
  for each row execute function public.손익비교_자료_수정찍기();

alter table public.손익비교_자료 enable row level security;
drop policy if exists 손익비교_자료_all_admin on public.손익비교_자료;
create policy 손익비교_자료_all_admin on public.손익비교_자료 for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop trigger if exists audit_손익비교_자료 on public.손익비교_자료;
create trigger audit_손익비교_자료 after insert or update or delete on public.손익비교_자료
  for each row execute function public.audit_trigger();

comment on table public.손익비교_자료 is '월별 투입비 집계표 합계와 매출 계산서 합계(원 단위, 관리자 전용). 매출손익 비교표에 쓴다.';

-- 확인용: rowsecurity = true, 정책 1개
-- select tablename, rowsecurity from pg_tables where schemaname='public' and tablename='손익비교_자료';
-- select policyname, cmd, qual from pg_policies where tablename='손익비교_자료';
