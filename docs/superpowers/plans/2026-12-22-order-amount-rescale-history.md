# 수주금액 변경 시 공사이력 비례 재조정 — 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 수주금액이 바뀌면 그 공사의 과거 공사이력을 비례로 재조정해 각 행의 %를 유지한다. #68의 '변경 안내'는 전부 걷어낸다.

**Architecture:** 재조정은 DB 트리거(`AFTER UPDATE OF 수주금액_공급가 ON 수주`)가 한다. 그래서 수주 화면이든 SQL 정정이든 어느 경로로 바뀌어도 같은 규칙이 적용된다. 화면 쪽에는 저장 전 확인 창 하나만 둔다. 이미 바뀐 두 공사(SY26-029, SY25-038)는 ~~일회성으로 정정한다~~ → PR-1 dry-run 뒤 **정정 없음**으로 바뀌었다(스펙 1-3, 남은 값이 이미 새 기준). 마이그레이션 실물이 정본이고 아래 Task 2·3 코드 블록은 기획 당시 초안이다.

**Tech Stack:** Supabase Postgres(plpgsql 트리거, SQL 편집기 수동 적용), Next.js 16 클라이언트 컴포넌트, vitest

**스펙:** `docs/superpowers/specs/2026-12-22-order-amount-rescale-history-design.md` (결정 근거·실측·위험은 여기 있다)

---

## 세션 규칙 (모든 세션이 먼저 읽는다)

- 이 작업은 **PR 2개, 세션 2개**로 나눈다. 기획은 이 문서로 끝났으므로 PR마다 따로 기획 세션을 두지 않는다.
  - PR-1: 마이그레이션 + dry-run SQL (DB 쪽)
  - PR-2: #68 코드 제거 + 수주 화면 확인 창 (앱 쪽)
- **게이트 4는 전체에서 한 번**, PR-2 세션 커밋 직전에 PR-1·PR-2 내용을 합쳐 진행한다. 질문은 1~2개다(지뢰: 트랜잭션·RLS·타임존 중에서 고른다).
- **세션 보고서는 전체 완료 뒤 한 번**, PR-2 세션 끝에 쓴다. 전역 CLAUDE.md §7 형식을 따르고 PR-1 내용까지 합친다.
- 게이트 3(리뷰)은 PR마다 한다.
- 커밋 메시지는 사용자가 쓴다. 커밋·푸시·PR·머지는 각 PR 세션에서 한다.
- 운영 배포와 마이그레이션 적용은 **사용자가 직접** 한다. 순서가 중요하다.
  1. PR-1 머지 후에도 마이그레이션은 **적용하지 않는다**. 이 마이그레이션은 `수주금액_변경시각` 칸을 지우는데, 운영 코드가 아직 그 칸을 select 하고 있다.
  2. PR-2 머지 → 운영 코드 배포 → **바로 이어서** 마이그레이션 적용
- 운영 DB가 유일한 DB다(`.env.local`도 운영을 가리킨다). 로컬 브라우저에서 저장하면 운영 데이터가 바뀐다. 브라우저 확인은 **취소 경로와 값 그대로 저장**만 한다.

## 파일 구조

| 파일 | PR | 책임 |
| --- | --- | --- |
| Create `supabase/migrations/20261222090000_order_amount_rescale_history.sql` | 1 | #68 철거 + 재조정 트리거 (일회성 정정은 dry-run 뒤 삭제) |
| Create `docs/superpowers/plans/2026-12-22-order-amount-rescale-history.dry-run-head.sql` | 1 | dry-run 앞부분: begin, 결과 임시표, 적용 전 스냅샷 |
| Create `docs/superpowers/plans/2026-12-22-order-amount-rescale-history.dry-run-tail.sql` | 1 | dry-run 뒷부분: 정정 후 스냅샷, 트리거 시험, 결과 select, rollback |
| Create `src/app/(dashboard)/orders/_lib/비례재조정.ts` | 2 | 확인 창을 띄울지 판정(순수 함수) |
| Create `src/app/(dashboard)/orders/_lib/비례재조정.test.ts` | 2 | 그 판정 테스트 |
| Modify `src/app/(dashboard)/orders/_components/OrderForm.tsx` | 2 | 이력 건수 세기 + 저장 전 확인 창 |
| Modify `src/app/(dashboard)/progress/_lib/percent.ts` | 2 | `has준공목표`·`calc입력기준금액` 주석에 SQL 사본 경고 |
| Delete `src/app/(dashboard)/progress/_lib/수주변경안내.ts`, `수주변경안내.test.ts` | 2 | #68 판정 제거 |
| Modify `src/app/(dashboard)/progress/_components/ProgressInputForm.tsx` | 2 | 안내 박스·import 제거 |
| Modify `src/app/(dashboard)/progress/page.tsx`, `progress/_types.ts`, `src/types/database.ts` | 2 | `수주금액_변경시각` 칸 제거 |

dry-run을 두 조각(head/tail)으로 나눈 이유: 마이그레이션 본문을 dry-run 파일에 복사하면 두 벌이 생겨 어긋날 수 있다. 실행할 때 `head + 마이그레이션 + tail`을 이어 붙여 한 파일로 만든다.

---

# PR-1: 마이그레이션 + dry-run

### Task 1: 브랜치

- [ ] **Step 1: main 최신화 후 브랜치 생성**

```bash
git checkout main && git pull
git checkout -b feat/order-amount-rescale-db
```

스펙·계획 문서(미커밋)는 작업 트리에 그대로 따라온다. 이 PR 커밋에 함께 넣는다.

### Task 2: 마이그레이션 파일

**Files:**
- Create: `supabase/migrations/20261222090000_order_amount_rescale_history.sql`

- [ ] **Step 1: 파일 작성** (전문)

```sql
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

-- ── 3. 일회성 정정: 트리거 이전에 금액이 바뀐 두 공사 ──────────
-- 실측(2026-12-22): 수주금액 변경 이력이 있는 143개 중 변경 전 이력이 있고 % 기준이 수주금액인 공사는 이 둘뿐.
-- 기대값(옛→새 금액)을 박아 두고 audit_log·현재값과 다르면 예외 → 파일 전체 롤백(2026-07-29 준공액 정정의 기존값 대조).
-- 변경일(KST) 이전 행: 트리거와 같은 누계 비례식. 이후 행: 누계를 그대로 둔다(이미 새 기준으로 입력된 값).
--   → SY26-029 는 총액 불변, 흡수돼 있던 차액만 과거 달로 옮겨간다.
-- 같은 날 행은 '이전'으로 본다(#68 판정과 같다). dry-run 에서 눈으로 확인한다.
-- 이 UPDATE 는 공사이력을 바꾸므로 위 트리거(수주에 걸림)가 다시 돌지 않는다.
do $$
declare
  t record;
  s record;
  변경시각 timestamptz;
  변경일 date;
  비율 numeric;
  rec record;
  옛누계 numeric;
  새누계 numeric;
  직전새누계 numeric;
  새값 numeric;
  n int;
begin
  for t in
    select * from (values
      ('SY26-029', 1258811::numeric, 15000000::numeric),
      ('SY25-038', 72619185::numeric, 19112000::numeric)
    ) v(지중no, 옛금액, 새금액)
  loop
    select id, 수주금액_공급가, 보험료율, 하도전용율, 준공여부, 준공일, 준공액_공급가
      into s
      from public.수주 where 지중no = t.지중no;
    if not found then
      raise exception '정정 중단: % 없음', t.지중no;
    end if;
    if s.수주금액_공급가 is distinct from t.새금액 then
      raise exception '정정 중단: % 현재 수주금액 % ≠ 기대 %', t.지중no, s.수주금액_공급가, t.새금액;
    end if;
    if s.보험료율 is null or s.하도전용율 is null
       or (s.준공여부 and s.준공일 is not null and s.준공액_공급가 is not null) then
      raise exception '정정 중단: % 의 %% 기준이 수주금액이 아님', t.지중no;
    end if;

    select a.changed_at into 변경시각
      from public.audit_log a
     where a.table_name = '수주' and a.operation = 'UPDATE' and a.row_id = s.id
       and (a.old_data ->> '수주금액_공급가')::numeric = t.옛금액
       and (a.new_data ->> '수주금액_공급가')::numeric = t.새금액
     order by a.changed_at desc
     limit 1;
    if 변경시각 is null then
      raise exception '정정 중단: % audit_log 에 % → % 변경 기록 없음', t.지중no, t.옛금액, t.새금액;
    end if;

    변경일 := (변경시각 at time zone 'Asia/Seoul')::date;
    비율 := t.새금액 / t.옛금액;
    옛누계 := 0; 새누계 := 0; 직전새누계 := 0;

    for rec in
      select id, 작업일자, 성과금액 from public.공사이력
       where 수주_id = s.id
       order by 작업일자, id
    loop
      옛누계 := 옛누계 + coalesce(rec.성과금액, 0);
      if rec.작업일자 <= 변경일 then
        새누계 := round(옛누계 * 비율);
      else
        새누계 := 옛누계;
      end if;
      if rec.성과금액 is not null then
        새값 := 새누계 - 직전새누계;
        if 새값 is distinct from rec.성과금액 then
          update public.공사이력 set 성과금액 = 새값 where id = rec.id;
          get diagnostics n = row_count;
          if n <> 1 then
            raise exception '정정 중단: 공사이력 id % 갱신 %행', rec.id, n;
          end if;
        end if;
      end if;
      직전새누계 := 새누계;
    end loop;
  end loop;
end;
$$;

-- 확인용: select s.지중no, h.작업일자, h.성과금액 from public.공사이력 h join public.수주 s on s.id = h.수주_id
--          where s.지중no in ('SY26-029','SY25-038') order by s.지중no, h.작업일자;
```

### Task 3: dry-run 앞·뒤 조각

**Files:**
- Create: `docs/superpowers/plans/2026-12-22-order-amount-rescale-history.dry-run-head.sql`
- Create: `docs/superpowers/plans/2026-12-22-order-amount-rescale-history.dry-run-tail.sql`

SQL 편집기는 마지막 select 결과만 보여 준다. 그래서 단계마다 임시표 `_결과`에 쌓고, 맨 끝에서 한 번 select 한다.

- [ ] **Step 1: head 작성**

```sql
-- dry-run 앞부분. 실행 파일 = head + 마이그레이션 + tail (끝에서 rollback — 운영 데이터는 바뀌지 않는다)
begin;

create temp table _결과 (
  단계 text, 지중no text, 작업일자 date, 성과금액 numeric
) on commit drop;

-- 정정 전 스냅샷
insert into _결과
select '0 정정 전', s.지중no, h.작업일자, h.성과금액
  from public.공사이력 h join public.수주 s on s.id = h.수주_id
 where s.지중no in ('SY26-029', 'SY25-038');
```

- [ ] **Step 2: tail 작성**

```sql
-- dry-run 뒷부분.
-- 정정 후 스냅샷
insert into _결과
select '1 정정 후', s.지중no, h.작업일자, h.성과금액
  from public.공사이력 h join public.수주 s on s.id = h.수주_id
 where s.지중no in ('SY26-029', 'SY25-038');

-- 트리거 시험 A: 증액 ×2 (SY25-038, 정정 후 기준 19,112,000 → 38,224,000) → 행이 2배
update public.수주 set 수주금액_공급가 = 38224000 where 지중no = 'SY25-038';
insert into _결과
select '2 ×2 증액', s.지중no, h.작업일자, h.성과금액
  from public.공사이력 h join public.수주 s on s.id = h.수주_id where s.지중no = 'SY25-038';

-- 시험 B: 같은 금액 다시 저장 + 다른 칸만 수정 → 변화 없음
update public.수주 set 수주금액_공급가 = 38224000, 참고사항 = 참고사항 where 지중no = 'SY25-038';
insert into _결과
select '3 같은 금액 저장', s.지중no, h.작업일자, h.성과금액
  from public.공사이력 h join public.수주 s on s.id = h.수주_id where s.지중no = 'SY25-038';

-- 시험 C: 감액 1/2 → 정정 후 값으로 돌아오는지(반올림 1원 차 허용)
update public.수주 set 수주금액_공급가 = 19112000 where 지중no = 'SY25-038';
insert into _결과
select '4 ÷2 감액', s.지중no, h.작업일자, h.성과금액
  from public.공사이력 h join public.수주 s on s.id = h.수주_id where s.지중no = 'SY25-038';

-- 시험 D: 준공 목표가 있는 공사(이력 있는 것 하나) +1원 → 합계 그대로
with 대상 as (
  select s.id, s.지중no from public.수주 s
   where s.준공여부 and s.준공일 is not null and s.준공액_공급가 is not null
     and s.수주금액_공급가 > 0
     and exists (select 1 from public.공사이력 h where h.수주_id = s.id)
   order by s.id limit 1
)
insert into _결과
select '5 준공공사 변경 전 합계', d.지중no, null, sum(h.성과금액)
  from 대상 d join public.공사이력 h on h.수주_id = d.id group by d.지중no;
update public.수주 set 수주금액_공급가 = 수주금액_공급가 + 1
 where 지중no = (select 지중no from _결과 where 단계 = '5 준공공사 변경 전 합계' limit 1);
insert into _결과
select '6 준공공사 변경 후 합계', s.지중no, null, sum(h.성과금액)
  from public.공사이력 h join public.수주 s on s.id = h.수주_id
 where s.지중no = (select 지중no from _결과 where 단계 = '5 준공공사 변경 전 합계' limit 1)
 group by s.지중no;

-- 철거 확인: 칸이 없어야 0
insert into _결과
select '7 변경시각 칸 수', null, null, count(*)
  from information_schema.columns
 where table_schema = 'public' and table_name = '수주' and column_name = '수주금액_변경시각';

select 단계, 지중no, 작업일자, 성과금액,
       sum(성과금액) over (partition by 단계, 지중no order by 작업일자) as 누계
  from _결과
 order by 단계, 지중no, 작업일자;

rollback;
```

- [ ] **Step 2b: 실행 파일 만들기** (스크래치패드에 이어 붙이기, 커밋하지 않음). `OUT`은 그 세션 환경 정보에 나오는 스크래치패드 절대 경로로 바꾼다(세션마다 다르다). 사용자에게는 완성된 파일의 절대 경로를 통째로 알려 준다.

```bash
cd "C:/Users/조성현/Documents/GitHub/yjs_erp"
P=docs/superpowers/plans/2026-12-22-order-amount-rescale-history
OUT="<이 세션의 스크래치패드 절대 경로>/dry-run.sql"
cat "$P.dry-run-head.sql" supabase/migrations/20261222090000_order_amount_rescale_history.sql "$P.dry-run-tail.sql" > "$OUT"
grep -c "rollback;" "$OUT"   # 1 이어야 한다(마이그레이션 본문에는 rollback 이 없다)
```

### Task 4: 사용자 dry-run → 결과 판정

- [ ] **Step 1: 사용자에게 요청**: "이 파일을 SQL 편집기에 통째로 붙여 실행하고 결과 표를 붙여 주세요. 끝에 rollback이라 운영 데이터는 바뀌지 않습니다."
  - 마이그레이션 본문 안의 `do $$ … $$`와 함수 본문이 편집기에서 한 덩어리로 실행되는지도 이 단계에서 확인된다.
- [x] **결과(2026-12-22)**: 1차 dry-run에서 SY26-029 10-19 행 −77,505,163 → audit_log 확인 결과 두 공사 모두 남은 값이 변경 뒤 입력 → 일회성 정정 삭제, 단계 8(옛 기준 잔존 행 = 0) 추가. 2차 dry-run 전 항목 통과(1=0, 2·3=10,023,766, 4=5,011,883, 5=6, 7=0, 8=0).
- [ ] **Step 2: 판정 기준(기획 당시)** (하나라도 어긋나면 원인을 찾아 마이그레이션을 고치고 dry-run을 다시 한다)
  - `1 정정 후` SY25-038: 변경일(2026-12-04) 이하 행의 누계가 `round(정정 전 누계 × 19112000/72619185)`
  - `1 정정 후` SY26-029: 2026-10-18 이하 행 누계 ×11.92, **마지막 누계는 정정 전과 같음**(총액 불변). 변경 후 행의 값이 음수가 되면 사용자에게 보여 주고 수용 여부를 묻는다(새 기준으로 과거를 키우면 흡수 행이 줄어드는 것은 설계대로다).
  - `2 ×2 증액`: 각 누계가 `1 정정 후`의 정확히 2배
  - `3 같은 금액 저장` = `2 ×2 증액`
  - `4 ÷2 감액` = `1 정정 후` (반올림으로 행마다 ±1원은 허용, 마지막 누계는 같아야 함)
  - `5` 합계 = `6` 합계
  - `7` = 0
  - 같은 날 경계: 두 공사에 변경일과 같은 작업일자 행이 있는지 보고 사용자에게 알린다.

### Task 5: 게이트 3 리뷰 → 커밋·PR·머지

- [ ] **Step 1: 게이트 3** — 마이그레이션을 PR 리뷰어로 검토한다. 사용자는 항목마다 수용·반박한다. 볼 것:
  - 트리거 안의 `for … loop` 가 RLS로 행을 못 보면 0회 돌고 조용히 끝난다. row_count 검사는 update만 지킨다 → 수용할지
  - `round()`(Postgres numeric: 0.5는 0에서 먼 쪽) vs JS `Math.round`(+∞ 쪽) — 음수 누계에서만 갈림
  - 수주 행 하나를 여러 번 update하는 스크립트에서 매번 연쇄 재조정
  - 같은 저장에서 요율이 바뀌는 경우(범위 밖으로 명시됨)
- [ ] **Step 2: 커밋** — 사용자가 메시지를 쓴다. 넣을 파일: 마이그레이션, dry-run head/tail, 스펙, 이 계획 문서
- [ ] **Step 3: 푸시 → PR → 머지**. PR 본문에 "⚠️ 마이그레이션은 PR-2 배포 뒤에 적용" 을 맨 위에 쓴다.
- [ ] **Step 4: 이 문서의 진행 상태 표에 PR-1 완료를 적는다**(다음 세션이 읽는다).

---

# PR-2: #68 코드 제거 + 수주 화면 확인 창

### Task 6: 브랜치

- [ ] **Step 1**

```bash
git checkout main && git pull
git checkout -b feat/order-amount-rescale-ui
```

### Task 7: 확인 창 판정 함수 (TDD)

**Files:**
- Create: `src/app/(dashboard)/orders/_lib/비례재조정.test.ts`
- Create: `src/app/(dashboard)/orders/_lib/비례재조정.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
import { describe, it, expect } from 'vitest'
import { 비례재조정확인필요 } from './비례재조정'

const 기본 = {
  수주금액_공급가: 10_000_000,
  보험료율: 0.03,
  하도전용율: 0.85,
  준공여부: false,
  준공일: null,
  준공액_공급가: null,
}

describe('비례재조정확인필요', () => {
  it('증액이고 이력이 있으면 확인한다', () => {
    expect(비례재조정확인필요(기본, 12_000_000, 3)).toBe(true)
  })
  it('감액도 확인한다', () => {
    expect(비례재조정확인필요(기본, 8_000_000, 3)).toBe(true)
  })
  it('금액이 같으면 확인하지 않는다', () => {
    expect(비례재조정확인필요(기본, 10_000_000, 3)).toBe(false)
  })
  it('이력이 0건이면 확인하지 않는다', () => {
    expect(비례재조정확인필요(기본, 12_000_000, 0)).toBe(false)
  })
  it('이력 건수를 아직 모르면(null) 확인한다 — 트리거는 어차피 돈다', () => {
    expect(비례재조정확인필요(기본, 12_000_000, null)).toBe(true)
  })
  it('옛 금액이 null 이면 확인하지 않는다(트리거도 건너뜀)', () => {
    expect(비례재조정확인필요({ ...기본, 수주금액_공급가: null }, 12_000_000, 3)).toBe(false)
  })
  it('옛 금액이 0 이면 확인하지 않는다', () => {
    expect(비례재조정확인필요({ ...기본, 수주금액_공급가: 0 }, 12_000_000, 3)).toBe(false)
  })
  it('새 금액이 null 이면 확인하지 않는다', () => {
    expect(비례재조정확인필요(기본, null, 3)).toBe(false)
  })
  it('요율이 하나라도 null 이면 확인하지 않는다(원 모드 이력)', () => {
    expect(비례재조정확인필요({ ...기본, 보험료율: null }, 12_000_000, 3)).toBe(false)
    expect(비례재조정확인필요({ ...기본, 하도전용율: null }, 12_000_000, 3)).toBe(false)
  })
  it('준공 목표가 있으면 확인하지 않는다(% 기준이 준공액)', () => {
    const 준공 = { ...기본, 준공여부: true, 준공일: '2026-11-30', 준공액_공급가: 9_000_000 }
    expect(비례재조정확인필요(준공, 12_000_000, 3)).toBe(false)
  })
})
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run "src/app/(dashboard)/orders/_lib/비례재조정.test.ts"`
Expected: FAIL (모듈 `./비례재조정` 없음)

- [ ] **Step 3: 구현**

```ts
import { has준공목표 } from '@/app/(dashboard)/progress/_lib/percent'

type 옛수주 = {
  수주금액_공급가: number | null
  보험료율: number | null
  하도전용율: number | null
  준공여부: boolean
  준공일: string | null
  준공액_공급가: number | null
}

/**
 * 수주 저장 전에 "공사이력이 비례 재조정됩니다" 확인 창을 띄울지 — 2026-12-22.
 *
 * 재조정 자체는 DB 트리거 public.공사이력_비례재조정(20261222090000 마이그레이션)이 한다.
 * 이 함수는 그 트리거가 실제로 이력을 바꿀 때만 사람에게 묻도록 같은 건너뛰기 조건을 따른다.
 * ⚠️ 조건을 바꾸면 트리거 함수도 같이 바꿔야 한다(두 벌 — 테스트가 둘을 대조하지 못한다).
 *
 * 역할: 금액 오타를 고칠 때 원 모드로 넣은 이력까지 비율만큼 바뀌는 사고를 막는 사람 쪽 마지막 관문.
 * 이력 건수를 아직 모르면(null, 조회 중) 묻는다 — 모른다고 안 물으면 트리거는 확인 없이 돈다.
 */
export function 비례재조정확인필요(
  옛: 옛수주,
  새금액: number | null,
  이력건수: number | null,
): boolean {
  if (옛.수주금액_공급가 == null || 옛.수주금액_공급가 <= 0) return false
  if (새금액 == null || 새금액 === 옛.수주금액_공급가) return false
  if (옛.보험료율 == null || 옛.하도전용율 == null) return false
  if (has준공목표(옛)) return false
  return 이력건수 !== 0
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run "src/app/(dashboard)/orders/_lib/비례재조정.test.ts"`
Expected: PASS 10 tests

### Task 8: OrderForm 확인 창

**Files:**
- Modify: `src/app/(dashboard)/orders/_components/OrderForm.tsx` (import 블록 ~28줄, 공정누계 effect ~245-260줄, `onSubmit` ~320줄)

- [ ] **Step 1: import 추가** (`import { 담당자선택지, … } from '../../_lib/퇴사'` 아래)

```ts
import { 비례재조정확인필요 } from '../_lib/비례재조정'
```

- [ ] **Step 2: 이력 건수 state 추가 + effect에서 함께 세기**

`const [공정누계, set공정누계] = useState<number>(0)` 아래에 추가한다.

```ts
  // 확인 창용 이력 건수. null = 아직 모름(조회 전·실패) → 확인 창은 '모름'을 '있음'으로 친다(_lib/비례재조정.ts)
  const [이력건수, set이력건수] = useState<number | null>(null)
```

effect의 `.then` 안을 다음으로 바꾼다.

```ts
      .then(({ data, error }) => {
        // 한국어 컬럼 select 문자열은 postgrest-js 타입 파서가 못 읽어 unknown 경유 캐스트
        const rows = (data ?? []) as unknown as { 성과금액: number | null }[]
        const sum = rows.reduce((s, r) => s + (r.성과금액 ?? 0), 0)
        set공정누계(sum)
        // 실패면 null 로 둔다 — 0으로 두면 확인 창 없이 트리거가 이력을 바꾼다
        set이력건수(error ? null : rows.length)
      })
```

- [ ] **Step 3: `onSubmit` 맨 앞(= `setSaving(true)` 앞)에 확인 창**

```ts
    // 금액이 바뀌면 DB 트리거가 이 공사의 공사이력을 비례 재조정한다(되돌리기 어렵다) → 저장 전에 한 번 묻는다
    if (mode === 'edit' && row && 비례재조정확인필요(row, values.수주금액_공급가 ?? null, 이력건수)) {
      const 건수문구 = 이력건수 != null ? ` ${이력건수}건` : ''
      const ok = window.confirm(
        `수주금액이 ${formatKRW(row.수주금액_공급가 ?? 0)} → ${formatKRW(values.수주금액_공급가 ?? 0)}로 바뀝니다.\n\n` +
        `기존 공사이력${건수문구}이 새 금액 기준으로 비례 재조정됩니다.\n` +
        `각 행의 %는 유지되고, 지난 달 매출이 바뀝니다.\n\n` +
        `단순 오타 수정이라면, 원 금액으로 입력한 이력도 같이 바뀌니 주의하세요.\n\n저장할까요?`
      )
      if (!ok) return
    }
```

`row`는 DB에서 읽은 옛 값이다(`row.보험료율`은 소수 0.03, 폼 값은 %라서 폼 값이 아니라 `row`를 넘겨야 트리거의 OLD와 같다).

- [ ] **Step 4: 타입 확인**

Run: `npx tsc --noEmit`
Expected: 에러 0 (아직 #68 제거 전이라 기존 코드도 그대로 통과)

### Task 9: #68 제거

**Files:**
- Delete: `src/app/(dashboard)/progress/_lib/수주변경안내.ts`, `src/app/(dashboard)/progress/_lib/수주변경안내.test.ts`
- Modify: `src/app/(dashboard)/progress/_components/ProgressInputForm.tsx:18,221-224,394-399`
- Modify: `src/app/(dashboard)/progress/page.tsx:42,51`
- Modify: `src/app/(dashboard)/progress/_types.ts:5`
- Modify: `src/types/database.ts:134,171,208`

- [ ] **Step 1: 파일 삭제**

```bash
git rm "src/app/(dashboard)/progress/_lib/수주변경안내.ts" "src/app/(dashboard)/progress/_lib/수주변경안내.test.ts"
```

- [ ] **Step 2: ProgressInputForm**
  - 18줄 `import { 수주변경안내 } from '../_lib/수주변경안내'` 삭제
  - 221~224줄의 주석 두 줄과 `const 변경안내 = …` 삭제
  - 394~399줄 `{변경안내 && ( … )}` 블록 전체 삭제
  - `최근작업일자`·`누계성과금액`이 다른 곳에서 안 쓰이게 되면 lint가 알려 준다. 그때만 지운다.

- [ ] **Step 3: page.tsx**
  - 42줄 select 문자열 끝의 `, 수주금액_변경시각` 삭제
  - 51줄 `//    수주금액_변경시각이 빠지면 …` 주석 줄 삭제

- [ ] **Step 4: _types.ts 5줄** Pick에서 `| '수주금액_변경시각'` 삭제

- [ ] **Step 5: database.ts** 수주 Row/Insert/Update의 `수주금액_변경시각` 3줄 삭제

- [ ] **Step 6: 남은 참조 0 확인**

Run: `grep -rn "수주금액_변경시각\|수주변경안내" src`
Expected: 출력 없음

### Task 10: percent.ts 주석 (두 벌 경고)

**Files:**
- Modify: `src/app/(dashboard)/progress/_lib/percent.ts` (`has준공목표` JSDoc, `calc입력기준금액` JSDoc 끝)

- [ ] **Step 1**: `has준공목표` JSDoc의 `준공액 0도 목표로 본다…` 줄 아래에 추가

```ts
 * ⚠️ DB 트리거 public.공사이력_비례재조정(20261222090000)과 orders/_lib/비례재조정.ts 가 이 정의를 SQL·TS로 한 벌씩 더 갖는다.
 *    바꾸면 셋을 같이 바꾼다.
```

- [ ] **Step 2**: `calc입력기준금액` JSDoc 마지막 줄(`대가: …`) 아래에 추가

```ts
 * ⚠️ '요율 null이면 % 꺼짐'은 DB 트리거 public.공사이력_비례재조정 이 '원 모드 이력이라 재조정 안 함'의 근거로 쓴다.
```

### Task 11: 전체 확인

- [ ] **Step 1**: `npm test` → 전부 PASS(수주변경안내 테스트는 사라지고 비례재조정 10개가 추가됨)
- [ ] **Step 2**: `npx tsc --noEmit` → 에러 0
- [ ] **Step 3**: `npm run lint` → 새 경고 0
- [ ] **Step 4: 브라우저**(`npm run dev`, 운영 DB라 **취소·같은 값 저장만**)
  - 수주대장 → 준공 목표가 없고 이력이 있는 공사 편집 → 수주금액 변경 → 저장 → 확인 창 문구·건수 확인 → **취소** → 토스트 없음, 목록 금액 그대로
  - 같은 공사에서 금액은 그대로 두고 저장 → 확인 창 없음
  - 준공 목표가 있는 공사에서 금액 변경 → 확인 창 없음 → **저장하지 말고 닫기**
  - 공사이력 입력 탭에서 공사를 골랐을 때 파란 안내 박스가 없음, 콘솔 에러 없음
  - ⚠️ 이 시점의 운영 DB에는 아직 `수주금액_변경시각` 칸이 있다. 칸을 select 하지 않는 코드는 문제없이 돈다.

### Task 12: 게이트 3 → 게이트 4(전체 1회) → 커밋·PR·머지 → 세션 보고서

- [ ] **Step 1: 게이트 3** — PR-2 diff 리뷰. 볼 것: 이력건수 조회 실패 시 null 처리, 확인 창 문구의 금액 단위(공급가), `row` 대신 폼 값을 넘기는 실수 가능성, 새 수주(`mode==='new'`)에선 안 뜨는지
- [ ] **Step 2: 게이트 4 (PR-1 + PR-2 합쳐 한 번, 면접 모드 1~2문항)**. 후보(보강 로그 재확인 항목 기준):
  - 트랜잭션: "트리거 안 update가 30번째 행에서 실패하면 수주금액과 공사이력은 각각 어떤 상태로 남나, 누가 그 묶음을 열었나"
  - RLS: "화이트리스트 밖 유효 세션이 수주금액을 바꾸면 응답(상태코드+본문)과 공사이력은?"
  - 조용한 실패: "확인 창 effect가 이력 건수 조회 실패를 0으로 두었다면 화면에 무엇이 보이고 무엇이 바뀌나"
- [ ] **Step 3: 커밋** — 사용자 메시지. **Step 4: 푸시 → PR → 머지**
- [ ] **Step 5: 사용자 운영 작업 안내** (순서 강조)
  1. ERP 운영 배포(PR-2 포함)
  2. 바로 이어서 SQL 편집기에 `20261222090000_order_amount_rescale_history.sql` 통째로 1회 실행
  3. 확인 SQL: 두 공사 공사이력이 적용 전과 같아야 함(정정 없음) + 트리거·함수 존재, `수주금액_변경시각` 칸 없음
  4. 공사이력 입력 탭 정상 로드 확인
  5. 차장님께 공유: 두 공사는 이미 새 기준으로 다시 입력돼 있어 정정 없음, 앞으로 금액 변경 시 자동 재조정
- [ ] **Step 6: 세션 보고서**(전역 §7 형식, PR-1·PR-2 합침, 전체에서 이 한 번)
- [ ] **Step 7: 메모리 갱신** — `order-amount-change-notice-status.md`를 이 작업의 상태로 갱신(머지 커밋·적용 여부), 보강 로그는 전역 CLAUDE.md에 게이트 4 결과로 갱신

---

## 진행 상태

| PR | 브랜치 | 상태 |
| --- | --- | --- |
| PR-1 DB | `feat/order-amount-rescale-db` | 완료 — PR #74 머지 `0b990c8`(2026-12-22). 일회성 정정 없음으로 변경. 운영 미적용 |
| PR-2 UI | `feat/order-amount-rescale-ui` | 완료 — PR #75 머지 `09c9449`(2026-12-22). 게이트 3: 저장된 준공 state·트리거 실패 문구 반영, 0행 저장은 백로그. 게이트 4·세션 보고서 완료 |
| 운영 적용 | — | 완료(2026-12-22) — 배포 후 마이그레이션 적용. 확인 SQL: 두 공사 행수·합계 적용 전후 동일(SY25-038 1행 5,011,883 / SY26-029 6행 8,204,288), 수주 트리거 = audit_수주·공사이력_비례재조정, 변경시각 칸 0 |

---

## 백로그

- **열어 둔 입력 화면의 옛 수주금액**(PR-1 게이트 3 ⑤): 입력 탭은 열 때 읽은 수주금액으로 %→원을 계산한다. 열어 둔 사이 금액이 바뀌면(트리거가 과거 행은 재조정) 새로고침 없이 저장한 행은 옛 기준 원으로 남고 트리거도 다시 안 돈다. #68 때부터 있던 문제, DB로는 못 막음. 처방 후보: 저장 직전 수주금액 재조회 후 다르면 막기.

- **수주 저장 0행 침묵**(PR-2 게이트 3 ④): `OrderForm` 의 수주 update 에 `.select('id')` 가 없어, RLS로 0행이 돼도 `204` + 본문 없음 → "수정되었습니다" 토스트. 처방: `.select('id')` 붙이고 0행이면 실패 토스트(2026-12-15 공무담당자 삭제와 같은 수리). 기존 버그, 이번 작업 범위 밖.

## 세션 프롬프트

### PR-1 세션 (복사해서 새 세션에 붙여 넣기)

```
수주금액 변경 시 공사이력 비례 재조정 — PR-1(DB) 구현 세션.

먼저 읽기:
1. docs/superpowers/plans/2026-12-22-order-amount-rescale-history.md 의 "세션 규칙" 블록
2. 같은 문서의 PR-1(Task 1~5)
3. 스펙 docs/superpowers/specs/2026-12-22-order-amount-rescale-history-design.md

현재 상태: main, 스펙·계획 문서는 미커밋(작업 트리에 있음). 기획(게이트 1)은 끝났다 — 트리거 A안, 증액·감액 모두, SY26-029·SY25-038 일회성 정정, #68 전부 제거.

할 일: Task 1~5. 마이그레이션 작성 → dry-run 실행 파일을 스크래치패드에 만들어 나에게 주고, 내가 SQL 편집기에서 돌린 결과를 Task 4 기준으로 판정 → 게이트 3 → 커밋(메시지는 내가 씀) → 푸시 → PR → 머지.

멈출 곳: dry-run 결과를 내가 붙여 넣기 전에는 커밋하지 않는다. 판정 기준이 하나라도 어긋나면 고치고 dry-run 재실행.
하지 않을 것: 게이트 4, 세션 보고서(PR-2 세션에서 전체 1회). 마이그레이션 운영 적용(PR-2 배포 뒤 내가 직접).
세션 끝: 계획 문서 진행 상태 표 갱신(PR-1 완료, 머지 커밋), 메모리 order-amount-change-notice-status.md 갱신, 그리고 아래 PR-2 세션 프롬프트를 그대로 다시 보여 주기.
```

### PR-2 세션 (복사해서 새 세션에 붙여 넣기)

```
수주금액 변경 시 공사이력 비례 재조정 — PR-2(UI) 구현 세션. 이 작업의 마지막 세션.

먼저 읽기:
1. docs/superpowers/plans/2026-12-22-order-amount-rescale-history.md 의 "세션 규칙" 블록과 "진행 상태" 표(PR-1이 머지됐는지 확인)
2. 같은 문서의 PR-2(Task 6~12)
3. 스펙 docs/superpowers/specs/2026-12-22-order-amount-rescale-history-design.md

현재 상태: PR-1(마이그레이션) main 머지됨, 운영 미적용. 일회성 정정은 dry-run 뒤 삭제됨(스펙 1-3). 운영 DB에는 아직 수주금액_변경시각 칸과 #68 트리거가 있다.

할 일: Task 6~12. 확인 창 판정 함수 TDD → OrderForm 확인 창 → #68 코드 제거 → percent.ts 경고 주석 → 테스트·tsc·lint·브라우저(운영 DB라 취소·같은 값 저장만) → 게이트 3 → 게이트 4(PR-1+PR-2 합쳐 한 번, 면접 모드 1~2문항) → 커밋(메시지는 내가 씀) → 푸시 → PR → 머지 → 운영 적용 순서 안내 → 세션 보고서(전체 1회, PR-1 내용 포함).

멈출 곳: 게이트 4를 통과하기 전에는 커밋하지 않는다.
세션 끝: 진행 상태 표 갱신, 메모리 갱신, 전역 CLAUDE.md 보강 로그에 게이트 4 결과 기록. 운영 배포·마이그레이션 적용 후 확인할 것(정정 결과 select, 입력 탭 정상 로드)을 나에게 체크리스트로 남기기.
```
