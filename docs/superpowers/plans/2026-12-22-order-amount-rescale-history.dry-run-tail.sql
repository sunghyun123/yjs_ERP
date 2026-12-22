-- dry-run 뒷부분.
-- 마이그레이션 직후 스냅샷 — 일회성 정정이 없으므로 '0 정정 전'과 같아야 한다
insert into _결과
select '1 정정 후', s.지중no, h.작업일자, h.성과금액
  from public.공사이력 h join public.수주 s on s.id = h.수주_id
 where s.지중no in ('SY26-029', 'SY25-038');

-- (시험 A~D 전에 센다 — 시험이 만든 audit 기록에 기대지 않게)
-- 일회성 정정이 정말 0건인지: 금액이 바뀐 공사 중 % 기준이 수주금액인 공사에서
-- '마지막 금액 변경 시각보다 먼저 마지막으로 쓰인' 이력 행 수(= 옛 금액 기준으로 남은 값). 0 이어야 한다.
-- audit 기록이 없는 행(2026-06-24 이전 적재)은 변경보다 먼저 쓰인 것으로 센다.
insert into _결과
select '8 옛 기준 잔존 행', null, null, count(*)
  from public.공사이력 h
  join public.수주 s on s.id = h.수주_id
  join (select row_id, max(changed_at) as 변경시각
          from public.audit_log
         where table_name = '수주' and operation = 'UPDATE'
           and (old_data ->> '수주금액_공급가') is not null
           and (old_data ->> '수주금액_공급가')::numeric is distinct from (new_data ->> '수주금액_공급가')::numeric
         group by row_id) c on c.row_id = s.id
 where s.보험료율 is not null and s.하도전용율 is not null
   and not (s.준공여부 and s.준공일 is not null and s.준공액_공급가 is not null)
   and coalesce((select max(a.changed_at) from public.audit_log a
                  where a.table_name = '공사이력' and a.row_id = h.id
                    and a.operation in ('INSERT', 'UPDATE')), '-infinity'::timestamptz) < c.변경시각;

-- 트리거 시험 A: 증액 ×2 (SY25-038, 현재 19,112,000 → 38,224,000) → 행이 2배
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
