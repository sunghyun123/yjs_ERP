-- 수주.수용가·수용가_연락처 추가 — 2026-12-23 (공사이력카드 12.21 피드백 ①)
--
-- 왜: 사장님 요청으로 카드 '담당자 연락처'를 '감독자, 관리자' → '감독자, 수용가'로 바꾼다.
--     기존 관리자 칸을 이름만 바꾸지 않는 이유: 운영 실측에서 관리자 값 16건이 대부분 시공업체(광성이엔지·타우이엔지 등)라
--     이름을 바꾸면 그 16건이 '수용가'로 잘못 찍힌다. 그래서 새 칸을 만들고, 관리자 칸은 DB에 그대로 둔다(카드 표시·편집에서만 뺀다).
--
-- RLS: 정책은 테이블(수주)에 붙고 판정은 행 단위라 새 칸도 기존 수주 정책(is_whitelisted)을 그대로 따른다. 정책 추가 없음.
-- audit: audit_trigger는 to_jsonb(old/new)로 행 전체를 적으므로 새 칸도 자동으로 기록된다. 트리거 변경 없음.
--
-- 적용: 운영 Supabase SQL 편집기에서 이 파일 통째로 1회 실행. 멱등(if not exists).
--       ⚠️ 앱 배포보다 먼저. 카드가 select에 이 두 칸을 적으므로, 칸이 없으면 PostgREST가 400을 돌려
--          카드가 '카드를 불러오지 못했습니다'로 뜬다.
--
-- 롤백: alter table public.수주 drop column if exists 수용가, drop column if exists 수용가_연락처;
--       (그 전에 앱을 이전 판으로 되돌려야 카드가 400으로 죽지 않는다)

alter table public.수주
  add column if not exists 수용가 text,
  add column if not exists 수용가_연락처 text;

comment on column public.수주.수용가 is '수용가(전기를 받는 고객) 이름·담당자. 공사이력카드에서 입력. 시공업체 연락처였던 관리자 칸과 별개.';
comment on column public.수주.수용가_연락처 is '수용가 연락처. 공사이력카드에서 입력.';
