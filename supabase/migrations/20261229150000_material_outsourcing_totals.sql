-- 자재·외주 금액 합계 함수 — 2026-12-29 (매입 계산서 2단계 PR-2)
--
-- 왜: 투입에 공사 지정 계산서를 더해야 하는데 계산서 표는 관리자만 읽는다. 직원이 읽으면 오류 없이 0행이라
--     투입이 조용히 작아진다. 표 권한은 그대로 두고 합계만 돌려주는 함수를 연다.
-- 고르기: 공사마다 기준일 이후 '지정한 계산서 합계'와 '손으로 적은 외주1·외주2·기타재료비 합계' 중 큰 쪽 하나만 쓴다
--     (같은 비용이 두 번 잡히는 것을 막는다). 같으면 계산서. 손 입력이 없으면 합계가 음수라도 계산서.
--     한 달만 보는 화면도 같은 쪽을 고르도록 공사 전체 합계로 여기서 정한다.
-- 돌려주는 것: {"행":[{수주_id, 날짜, 금액, 출처}], "업로드":[{기간시작, 기간끝, 생성일}]}
--     거래처·품목·비고·승인번호는 내보내지 않는다. jsonb 한 개라 PostgREST 1000행 캡에 걸리지 않고, 한 시점의 값이다.
-- 문지기: 화이트리스트 사용자와 service_role만. 아니면 0행이 아니라 오류(42501).
--
-- 선행: 20260622090000(is_whitelisted), 20260805090000(기타재료비), 20261224090000(매입계산서)
-- 적용: 운영 Supabase SQL 편집기에서 이 파일 통째로 1회 실행. 앱 배포보다 먼저. 멱등. 자료는 바꾸지 않는다.
-- 롤백: drop function if exists public.자재외주_집계(date);  (앱을 먼저 되돌린 뒤)

create or replace function public.자재외주_집계(p_기준일 date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_결과 jsonb;
begin
  -- 'role' 설정은 PostgREST가 요청마다 정한다. security definer 안에서도 호출한 쪽의 값이 남는다.
  if not (public.is_whitelisted() or coalesce(current_setting('role', true), '') = 'service_role') then
    raise exception '자재·외주 금액을 볼 권한이 없습니다.' using errcode = '42501';
  end if;
  if p_기준일 is null then
    raise exception '기준일이 없습니다.';
  end if;

  with 모음 as (
    select b.수주_id, m.작성일자 as 날짜, sum(b.금액)::numeric as 금액, '계산서'::text as 출처
    from public.매입계산서_배정 b
    join public.매입계산서 m on m.id = b.계산서_id
    where b.분류 = '공사' and m.작성일자 >= p_기준일
    group by b.수주_id, m.작성일자
    union all
    select t.수주_id, t.투입일, sum(coalesce(t.외주1, 0) + coalesce(t.외주2, 0) + coalesce(t.기타재료비, 0))::numeric, '손입력'
    from public.투입실적 t
    where t.투입일 >= p_기준일
    group by t.수주_id, t.투입일
    having sum(coalesce(t.외주1, 0) + coalesce(t.외주2, 0) + coalesce(t.기타재료비, 0)) <> 0
  ), 고름 as (
    select 수주_id,
      case when coalesce(sum(금액) filter (where 출처 = '손입력'), 0) > 0
            and sum(금액) filter (where 출처 = '손입력') > coalesce(sum(금액) filter (where 출처 = '계산서'), 0)
           then '손입력' else '계산서' end as 출처
    from 모음 group by 수주_id
  )
  select jsonb_build_object(
    '행', coalesce((
      select jsonb_agg(jsonb_build_object('수주_id', 모음.수주_id, '날짜', 모음.날짜, '금액', 모음.금액, '출처', 모음.출처)
                       order by 모음.수주_id, 모음.날짜)
      from 모음 join 고름 using (수주_id, 출처)), '[]'::jsonb),
    '업로드', coalesce((
      select jsonb_agg(jsonb_build_object('기간시작', u.기간시작, '기간끝', u.기간끝, '생성일', u.생성일) order by u.id)
      from public.매입계산서_업로드 u), '[]'::jsonb)
  ) into v_결과;
  return v_결과;
end;
$$;

revoke all on function public.자재외주_집계(date) from public, anon;
grant execute on function public.자재외주_집계(date) to authenticated, service_role;

comment on function public.자재외주_집계(date) is
  '기준일 이후 공사별 자재·외주 금액(계산서와 손 입력 중 큰 쪽)과 계산서 업로드 기간. 거래처·품목은 내보내지 않는다.';
