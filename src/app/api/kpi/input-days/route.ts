/**
 * 대시보드(yjs_Dashboard) 월간 계획표가 읽는 투입일 목록 (2026-12-11 기획 §3 PR-1).
 * service_role 로 RLS 를 우회하므로 아래 Bearer 비교가 유일한 문지기다(monthly-performance 와 같은 키).
 *
 * GET /api/kpi/input-days?from=YYYY-MM-DD&to=YYYY-MM-DD
 *   200 { from, to, items: [{ 지중no, 공사명, 날짜 }] }
 *   400 형식 오류 · from > to · 62일 초과 (DB 를 읽기 전에 끝낸다)
 *   401 키 틀림 · 500 키 미설정 / 읽기 실패 / 1000행 도달
 */
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { build투입일목록, parse기간, type 투입실적행 } from '@/app/(dashboard)/_lib/투입일'

/** PostgREST 요청당 최대 행 수 — 여기 닿으면 잘렸을 수 있다 */
const 행상한 = 1000

export async function GET(req: NextRequest) {
  const apiKey = process.env.DASHBOARD_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: 'Server misconfiguration' }, { status: 500 })
  }
  const auth = req.headers.get('authorization') ?? ''
  if (auth !== `Bearer ${apiKey}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const 기간 = parse기간(req.nextUrl.searchParams.get('from'), req.nextUrl.searchParams.get('to'))
  if (!기간.ok) {
    return NextResponse.json({ error: 기간.error }, { status: 400 })
  }
  const { from, to } = 기간.value

  try {
    const supabase = createAdminClient()
    // '*' — 숫자 칸이 추가돼도 build투입일목록의 '전부 0' 판정에 자동으로 들어가게 한다.
    // !inner — 수주가 없는 행은 열쇠(지중no)가 없어 어차피 못 쓴다
    const { data, error } = await supabase
      .from('투입실적')
      .select('*, 수주!inner(지중no, 공사명)')
      .gte('투입일', from)
      .lte('투입일', to)
      .order('id')
    if (error) throw new Error(`투입실적 조회 실패: ${error.message}`)
    const rows = (data ?? []) as unknown as 투입실적행[]
    // PostgREST 는 1000행에서 에러 없이 자른다 — 잘린 목록은 대시보드에서 '안 나감'으로 조용히 그려지므로
    // 시끄럽게 실패시킨다. 한 달 실측 약 60행이라 정상 운영에선 닿지 않는다(1차 방어는 62일 상한)
    if (rows.length >= 행상한) {
      throw new Error(`투입실적이 ${행상한}행 상한에 도달 — 목록이 잘렸을 수 있어 중단 (${from}~${to})`)
    }
    return NextResponse.json({ from, to, items: build투입일목록(rows) })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load input days'
    console.error('[kpi/input-days]', message)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
