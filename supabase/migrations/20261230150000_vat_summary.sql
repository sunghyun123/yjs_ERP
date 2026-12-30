-- 부가세_자료 — 2026-12-30 (매출손익 비교표: 계산서 대신 홈택스 부가세 신고자료 합계)
--
-- 왜: 매입 세금계산서만 더하면 면세 계산서·카드·현금영수증이 빠져 비용이 작아 보인다.
-- 홈택스 '부가가치세 신고자료 통합조회'(예정+확정)의 합계를 기마다 한 줄 적는다. 갱신할 때 그 줄을 고친다.
-- 단위는 모두 원, 부가세를 뺀 공급가액이다. 조회일이 화면에 보일 '마지막 갱신일'이다.
-- 손익비교_자료의 계산서_매출·계산서_기준일은 이제 쓰지 않는다. 이미 운영에 있어 지우지 않고 남겨 둔다.
-- 문지기: 읽기·쓰기 전부 is_admin().
--
-- 선행: 20260622090300(is_admin), 20260624120000(audit_trigger), 20261230090000(손익비교_자료_수정찍기)
-- 적용: 운영 Supabase SQL 편집기에서 이 파일 통째로 1회 실행. 앱 배포보다 먼저. 멱등.
-- 롤백: drop table if exists public.부가세_자료;

create table if not exists public.부가세_자료 (
  id              bigint generated always as identity primary key,
  연도            integer not null check (연도 between 2026 and 2100),
  기              smallint not null check (기 in (1, 2)),   -- 1기 = 1~6월, 2기 = 7~12월
  매출            bigint not null,   -- 수정 계산서 때문에 모든 금액이 음수일 수 있다
  매입_세금계산서 bigint not null,
  매입_계산서     bigint not null,   -- 면세
  매입_카드       bigint not null,
  매입_현금영수증 bigint not null,
  조회일          date not null,
  생성일          timestamptz not null default now(),
  수정일          timestamptz not null default now(),
  constraint 부가세_자료_연도_기 unique (연도, 기),
  constraint 부가세_자료_조회일_범위 check (조회일 >= make_date(연도, case 기 when 1 then 1 else 7 end, 1))
);

drop trigger if exists 부가세_자료_수정찍기 on public.부가세_자료;
create trigger 부가세_자료_수정찍기 before update on public.부가세_자료
  for each row execute function public.손익비교_자료_수정찍기();

alter table public.부가세_자료 enable row level security;
drop policy if exists 부가세_자료_all_admin on public.부가세_자료;
create policy 부가세_자료_all_admin on public.부가세_자료 for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop trigger if exists audit_부가세_자료 on public.부가세_자료;
create trigger audit_부가세_자료 after insert or update or delete on public.부가세_자료
  for each row execute function public.audit_trigger();

comment on table public.부가세_자료 is '홈택스 부가세 신고자료의 기별 합계(원, 공급가액, 관리자 전용). 매출손익 비교표에 쓴다.';

-- 확인용: rowsecurity = true, 정책 1개
-- select tablename, rowsecurity from pg_tables where schemaname='public' and tablename='부가세_자료';
-- select policyname, cmd, qual from pg_policies where tablename='부가세_자료';
