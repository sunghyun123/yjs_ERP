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
