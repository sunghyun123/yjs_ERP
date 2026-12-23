-- 공사이력카드 설정 (Gem 링크) — 2026-12-23 (공사이력카드 12.21 피드백 ③)
--
-- 왜: '시공통보서로 채우기'(OpenAI 추출)를 지우고, 씽크와이즈에서 쓰던 제미나이 Gem 링크를 카드에 건다.
--     링크는 전 카드 공통 1개이고 관리자 페이지(/admin/card-settings)에서 바꾼다.
--
-- 한 행 표: id는 1만 허용(check). 행은 이 파일이 만든다 → insert·delete 정책을 만들지 않는다.
--   RLS가 켜진 테이블에 정책이 없는 동작은 아무도 못 한다(이력카드_머리글자와 같은 방식).
--   링크 지우기 = update로 gem_링크를 null.
-- https 검사: 폼도 검사하지만 최종 문지기는 이 check다. 카드가 이 값을 <a href>에 그대로 넣으므로
--   'javascript:' 같은 주소가 저장되면 누르는 순간 우리 페이지에서 스크립트가 돈다.
-- 수정일: 앱이 안 보내도 트리거가 찍는다(앱이 빼먹어도 틀린 시각이 남지 않게).
--
-- 선행: 20260622090000(is_whitelisted), 20260622090300(is_admin), 20260624120000(audit_trigger)
-- 적용: 운영 Supabase SQL 편집기에서 이 파일 통째로 1회 실행. 멱등. 앱 배포보다 먼저
--       (먼저 배포해도 카드는 링크 조회 실패 = 버튼 숨김으로 동작하지만, 관리자 페이지 저장이 실패한다).
-- 롤백: drop table if exists public.공사이력카드_설정; drop function if exists public.공사이력카드_설정_수정찍기();

create table if not exists public.공사이력카드_설정 (
  id       int primary key default 1 check (id = 1),
  gem_링크 text check (gem_링크 is null or gem_링크 ~ '^https://'),
  수정일   timestamptz not null default now()
);

insert into public.공사이력카드_설정 (id) values (1) on conflict (id) do nothing;

create or replace function public.공사이력카드_설정_수정찍기()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.수정일 := now();
  return new;
end;
$$;

drop trigger if exists 공사이력카드_설정_수정찍기 on public.공사이력카드_설정;
create trigger 공사이력카드_설정_수정찍기
  before update on public.공사이력카드_설정
  for each row execute function public.공사이력카드_설정_수정찍기();

alter table public.공사이력카드_설정 enable row level security;

drop policy if exists 공사이력카드_설정_select_whitelisted on public.공사이력카드_설정;
drop policy if exists 공사이력카드_설정_update_admin on public.공사이력카드_설정;
create policy 공사이력카드_설정_select_whitelisted on public.공사이력카드_설정
  for select to authenticated using ((select public.is_whitelisted()));
create policy 공사이력카드_설정_update_admin on public.공사이력카드_설정
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop trigger if exists audit_공사이력카드_설정 on public.공사이력카드_설정;
create trigger audit_공사이력카드_설정
  after insert or update or delete on public.공사이력카드_설정
  for each row execute function public.audit_trigger();

comment on table public.공사이력카드_설정 is '공사이력카드 공통 설정(한 행). gem_링크 = 카드의 ''Gem 열기'' 버튼 주소.';

-- 확인용: 1행, gem_링크 null
-- select * from public.공사이력카드_설정;
