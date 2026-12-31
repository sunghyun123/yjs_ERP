-- 안 쓰는 표 두 개 삭제 (2026-12-31)
--   이력카드_머리글자: 공사이력카드 AI 생성(PR #50)용. 기능은 Gemini Gem으로 대체됐고 코드는 이미 없다.
--   계획금액: 어느 화면도 읽거나 쓰지 않는다. 0행.
-- 적용: Supabase SQL 편집기에 이 파일을 통째로 1회 실행. 코드 배포와 순서 상관없음.
-- 되돌리기: 머리글자는 20261105090000_history_card_prefixes.sql 을 다시 실행. 둘 다 일일 DB 백업에도 있다.
-- cascade를 쓰지 않는다: 이 표를 가리키는 것이 남아 있으면 지우지 않고 오류로 멈춘다.
-- do 블록 하나라서 중간에 멈추면 둘 다 지워지지 않는다.
do $$
declare 행수 bigint;
begin
  if to_regclass('public."계획금액"') is not null then
    execute 'select count(*) from public."계획금액"' into 행수;
    if 행수 > 0 then
      raise exception '계획금액에 %행이 있어 멈춤. 누가 쓰는지 먼저 확인할 것', 행수;
    end if;
    drop table public."계획금액";
  end if;
  drop table if exists public."이력카드_머리글자";
end $$;
