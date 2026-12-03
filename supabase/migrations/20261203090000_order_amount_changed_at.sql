-- 수주금액 변경 시각 (2026-12-03, 김도윤 차장님 요청)
-- 설계변경으로 수주금액이 바뀌면 공사이력 입력 화면에 "수주금액이 변경되었습니다 (MM-DD)" 안내를 띄운다.
-- 과거 이력은 재조정하지 않는다 — % 입력(누적목표를증분으로)이 다음 입력에서 차액을 흡수한다.
--
-- 왜 DB 트리거인가(게이트 1, A안): 수주 화면 저장·SQL 정정·스크립트 등 어느 경로로 바꿔도 DB가 판단한다.
-- 왜 timestamptz(순간)인가: 날짜는 읽을 때 KST로 자른다(formatKST). 여기서 current_date 를 쓰면
--   DB 시계가 UTC라 KST 00~09시에 바꾼 변경이 전날로 찍힌다.
-- RLS: 정책은 테이블(수주)에 붙어 있으므로 이 칸도 기존 화이트리스트 정책으로 보호된다.
-- ⚠️ ERP 코드 배포 전에 먼저 적용할 것 — 코드가 이 칸을 select 하므로 없으면 입력 화면 수주 조회가 실패한다.
-- 운영 적용: SQL 편집기에 이 파일 통째로 1회 실행(편집기는 한 번 실행을 한 트랜잭션으로 묶는다).

alter table public.수주
  add column if not exists 수주금액_변경시각 timestamptz;

comment on column public.수주.수주금액_변경시각 is
  '수주금액_공급가가 마지막으로 바뀐 순간. 트리거 수주금액_변경시각_찍기가 채운다(첫 입력 null→값은 변경 아님).';

-- BEFORE UPDATE: new 행에 값을 직접 넣어야 하므로 BEFORE. (기존 audit_수주 는 AFTER라 우리가 넣은 값도 audit에 같이 남는다)
-- INSERT 에는 걸지 않는다 — 새 공사는 '변경'이 없다.
create or replace function public.수주금액_변경시각_찍기()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- 처음 금액을 채우는 경우(null → 값)는 변경이 아니다. 값 → null 은 변경으로 본다(is distinct from).
  if old.수주금액_공급가 is not null
     and new.수주금액_공급가 is distinct from old.수주금액_공급가 then
    new.수주금액_변경시각 := now();
  end if;
  return new;
end;
$$;

drop trigger if exists 수주금액_변경시각 on public.수주;
create trigger 수주금액_변경시각
  before update on public.수주
  for each row execute function public.수주금액_변경시각_찍기();

-- 백필(일회성): audit_log 에서 트리거와 같은 규칙으로 공사별 마지막 변경 시각을 채운다.
-- 이 UPDATE는 수주금액을 바꾸지 않으므로 위 트리거가 다시 찍지 않는다. audit 에는 백필 행 수만큼 기록이 남는다(허용).
-- 새 칸이라 덮어쓸 기존 값이 없다(is null 조건). 되돌리려면: update public.수주 set 수주금액_변경시각 = null;
-- jsonb ->> 는 숫자를 글자로 꺼내므로 numeric 으로 바꿔 비교한다('1000' vs '1000.0' 같은 표기 차이를 변경으로 오인하지 않게).
update public.수주 s
   set 수주금액_변경시각 = b.변경시각
  from (
    select a.row_id, max(a.changed_at) as 변경시각
      from public.audit_log a
     where a.table_name = '수주'
       and a.operation = 'UPDATE'
       and (a.old_data ->> '수주금액_공급가') is not null
       and (a.new_data ->> '수주금액_공급가')::numeric is distinct from (a.old_data ->> '수주금액_공급가')::numeric
     group by a.row_id
  ) b
 where s.id = b.row_id
   and s.수주금액_변경시각 is null;

-- 확인용(dry-run과 같은 대상): select 지중no, 수주금액_변경시각 from public.수주 where 수주금액_변경시각 is not null order by 수주금액_변경시각;
