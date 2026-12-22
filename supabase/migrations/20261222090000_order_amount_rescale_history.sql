-- 수주금액 변경 시 공사이력 비례 재조정 (2026-12-22, 김도윤 차장님 재요청 · 사장님 승인)
-- #68(20261203090000)의 "과거 이력은 재조정하지 않는다"를 뒤집는다.
-- 규칙: 수주금액이 바뀌면 그 공사의 공사이력 각 행의 %를 유지한다(원 = 옛 원 × 새금액/옛금액, 누계로 반올림).
--
-- ⚠️⚠️ SQL 편집기에서 수주금액 하나만 고쳐도 그 공사의 공사이력 전체가 함께 바뀐다(트리거). 오타 정정도 마찬가지다.
--       원 모드로 넣은 실제 금액도 비율만큼 바뀐다 — 이력에는 입력 모드가 남지 않는다.
--       되돌리기: audit_log (table_name='공사이력', operation='UPDATE') 의 old_data.성과금액.
--
-- 왜 트리거인가(게이트 1, A안): 경로 상관없이 과거 %가 유지된다(사용자). RPC(B안)는 SQL 경로를 놓치고,
--   화면에서 update N번(C안)은 중간에 끊기면 반쪽 재조정이 남는다.
-- 원자성: 트리거는 수주 UPDATE 문과 같은 트랜잭션이다. 재조정이 실패하면 raise exception 으로 수주 저장까지 롤백된다.
-- ⚠️ 적용 순서: ERP 코드(PR-2) 배포 **뒤에** 적용한다. 이 파일이 수주.수주금액_변경시각 을 지우는데
--    배포 전 코드는 그 칸을 select 하므로, 먼저 적용하면 공사이력 입력 화면의 수주 조회가 실패한다.
-- 운영 적용: dry-run(계획 문서) 확인 후 SQL 편집기에 이 파일 통째로 1회 실행(한 번 실행 = 한 트랜잭션).

-- ── 1. #68 철거 ─────────────────────────────────────────────
drop trigger if exists 수주금액_변경시각 on public.수주;
drop function if exists public.수주금액_변경시각_찍기();
alter table public.수주 drop column if exists 수주금액_변경시각;

-- ── 2. 재조정 트리거 ────────────────────────────────────────
-- AFTER: 다른 테이블(공사이력)을 고치므로 수주 행이 확정된 뒤에 돈다.
-- security invoker(기본): 수주를 고칠 수 있는 화이트리스트 사용자는 공사이력 update 정책도 통과한다.
--   혹시 막혀 0행이 되면 조용히 넘어가지 않게 행마다 row_count 를 확인하고 예외를 던진다(RLS 실패는 에러가 아니라 0행이다).
--   읽기(for 루프)가 RLS로 0행이면 조용히 끝나지만, 그 사람은 수주 update 도 같은 is_whitelisted() 정책에서 0행이라
--   트리거가 발동하지 않는다. ⚠️ 이 근거는 수주·공사이력 정책이 같은 판정일 때만 성립한다.
-- 판정은 OLD 행 기준 — 기존 이력은 옛 상태(옛 요율·옛 준공 여부)에서 입력됐기 때문이다.
-- ⚠️ 아래 '요율 null' · '준공 목표 있음' 판정은 TS progress/_lib/percent.ts 의 calc입력기준금액 · has준공목표 와
--    같은 정의의 두 번째 사본이다. 한쪽을 바꾸면 다른 쪽도 바꿔야 한다(테스트가 둘을 대조하지 못한다).
create or replace function public.공사이력_비례재조정()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  비율 numeric;
  rec record;
  옛누계 numeric := 0;
  새누계 numeric := 0;
  직전새누계 numeric := 0;
  새값 numeric;
  n int;
begin
  -- 비율을 정의할 수 없음
  if old.수주금액_공급가 is null or old.수주금액_공급가 <= 0 or new.수주금액_공급가 is null then
    return new;
  end if;
  if new.수주금액_공급가 = old.수주금액_공급가 then
    return new;
  end if;
  -- 요율이 없으면 당시 % 입력이 꺼져 있었다 → 이력은 원 모드 값이라 비율로 바꾸면 안 된다
  if old.보험료율 is null or old.하도전용율 is null then
    return new;
  end if;
  -- 준공 목표가 있으면 % 기준이 준공액이었다 → 수주금액이 바뀌어도 % 의미가 그대로다
  if old.준공여부 and old.준공일 is not null and old.준공액_공급가 is not null then
    return new;
  end if;

  비율 := new.수주금액_공급가::numeric / old.수주금액_공급가::numeric;

  -- 행마다 반올림하면 오차가 쌓이므로 누계를 반올림하고 그 차이를 행 값으로 쓴다.
  -- 합계 = round(옛 합계 × 비율). 날짜당 1행(unique)이지만 id 로 순서를 한 번 더 못 박는다.
  for rec in
    select id, 성과금액 from public.공사이력
     where 수주_id = new.id
     order by 작업일자, id
  loop
    옛누계 := 옛누계 + coalesce(rec.성과금액, 0);
    새누계 := round(옛누계 * 비율);
    if rec.성과금액 is not null then
      새값 := 새누계 - 직전새누계;
      if 새값 is distinct from rec.성과금액 then
        update public.공사이력 set 성과금액 = 새값 where id = rec.id;
        get diagnostics n = row_count;
        if n <> 1 then
          raise exception '공사이력_비례재조정: 공사이력 id % 갱신 %행(1행이어야 함) — 권한(RLS) 확인', rec.id, n;
        end if;
      end if;
    end if;
    직전새누계 := 새누계;
  end loop;

  return new;
end;
$$;

drop trigger if exists 공사이력_비례재조정 on public.수주;
-- UPDATE OF 는 SET 목록에 칸이 있기만 해도 발동한다(OrderForm 은 저장 때마다 보낸다) → WHEN 으로 실제 변경만 거른다.
create trigger 공사이력_비례재조정
  after update of 수주금액_공급가 on public.수주
  for each row
  when (old.수주금액_공급가 is distinct from new.수주금액_공급가)
  execute function public.공사이력_비례재조정();

-- ── 3. 일회성 정정: 없음 ─────────────────────────────────────
-- 기획 때 SY26-029·SY25-038 을 '변경 전 이력이 있는 공사'로 보고 정정하려 했으나, dry-run 뒤 audit_log 로
-- 입력 순서를 확인하니(2026-12-22) 두 공사 모두 지금 남은 값이 **금액 변경 뒤에 쓰였다**:
--   SY25-038: 수주 변경 12-04 17:27 → 12-04자 이력은 12-07 08:45 에 입력(이미 새 금액 기준, 26.2%)
--   SY26-029: 수주 변경 10-18 08:59 → 09:00~09:01 에 10-01·02·06·08·16 행을 손으로 다시 입력, 10-19 행은 10-20 입력
-- 분류 기준이 '작업일자 < 변경일'이었던 것이 틀렸다. 옛 금액 기준으로 남은 값은 '변경 시각 전에 마지막으로 쓰인 행'이고
-- 그런 행은 0개다. 정정하면 오히려 새 기준 값을 한 번 더 늘리거나 줄인다(dry-run: SY26-029 10-19 행 −77,505,163).
-- 그래서 이 파일은 기존 데이터를 고치지 않는다. 재조정은 적용 뒤 금액이 바뀌는 공사부터 트리거가 한다.
