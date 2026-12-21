// src/app/api/construction-card/extract/route.ts
// 시공통보서 PDF → 공사이력카드 접수 칸 초안 (2026-12-21, 옛 '이력 카드 생성' 화면을 카드에 흡수)
// 저장하지 않는다. 초안을 돌려주면 카드 화면이 칸에 채우고, 사람이 보고 저장한다.
import { NextResponse, type NextRequest } from 'next/server'
import { getDashboardAccess } from '@/lib/auth/dashboard-access'
import { createClient } from '@/lib/supabase/server'
import { 추출WireSchema, toKorean, 읽지못함 } from '@/lib/construction-card/extract'
import { isPdf, 첫쪽만, PdfError, PDF_최대바이트 } from '@/lib/construction-card/pdf'
import { 통보서읽기, UpstreamError } from '@/lib/construction-card/openai'
import { 통보서초안 } from '@/lib/construction-card/card'

export const runtime = 'nodejs' // pdf-lib·Buffer

type 조회결과<T> = { data: T | null; error: { code?: string; message: string } | null }

const 실패 = (status: number, message: string) => NextResponse.json({ error: message }, { status })

export async function POST(req: NextRequest) {
  // ① 문지기: 이 라우트는 OpenAI 요금을 쓴다. 로그인 + 화이트리스트만 부른다.
  const access = await getDashboardAccess()
  if (!access.authenticated) return 실패(401, '로그인이 필요합니다.')
  if (!access.entry) return 실패(403, '허용된 사용자가 아닙니다.')

  const apiKey = process.env.OPENAI_API_KEY
  const model = process.env.OPENAI_MODEL
  if (!apiKey || !model) {
    console.error('[construction-card] env_missing')
    return 실패(500, '서버 설정이 빠졌습니다. 관리자에게 알려 주세요.')
  }

  // ② 입력 검사 (400 = 요청한 쪽이 고칠 수 있는 것)
  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return 실패(400, '요청 형식이 잘못됐습니다.')
  }
  const 수주Id = Number(form.get('수주_id'))
  const file = form.get('file')
  if (!Number.isInteger(수주Id) || 수주Id <= 0) return 실패(400, '공사를 먼저 고르세요.')
  if (!(file instanceof File)) return 실패(400, 'PDF 파일을 올려 주세요.')
  if (file.size > PDF_최대바이트) return 실패(400, 'PDF가 9MB를 넘습니다.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!isPdf(bytes)) return 실패(400, 'PDF 파일이 아닙니다.')

  // ③ 1쪽만 — 밖으로 나가는 것을 서버가 정한다
  let 첫쪽: Uint8Array
  try {
    첫쪽 = await 첫쪽만(bytes)
  } catch (e) {
    if (e instanceof PdfError) return 실패(400, e.message)
    throw e
  }

  // ④ AI 요금의 진짜 문지기: 세션+RLS로 그 수주를 읽는다(AI 호출 '전에').
  //    getDashboardAccess()의 403은 JWT user_metadata(사용자가 고칠 수 있는 칸)에서 나오므로 1차 거름일 뿐이다.
  //    화이트리스트 밖이면 RLS가 0행을 주고 여기서 멈춘다.
  const supabase = await createClient()
  const { data: 수주, error: 수주Err } = (await supabase
    .from('수주')
    .select('id, 공사명')
    .eq('id', 수주Id)
    .maybeSingle()) as unknown as 조회결과<{ id: number; 공사명: string }>
  if (수주Err) {
    console.error('[construction-card] order_query', 수주Err.code)
    return 실패(500, '공사를 읽지 못했습니다.')
  }
  if (!수주) return 실패(404, '공사를 찾을 수 없습니다.')

  // ⑤ AI (502 = 우리 서버는 멀쩡하고 상류가 실패)
  let raw: unknown
  try {
    raw = await 통보서읽기(첫쪽, { apiKey, model })
  } catch (e) {
    if (e instanceof UpstreamError) {
      console.error('[construction-card]', e.단계) // 단계명만. 응답 원문·PDF 내용은 찍지 않는다
      return 실패(502, 'AI가 통보서를 읽지 못했습니다. 잠시 뒤 다시 시도하세요.')
    }
    throw e
  }
  const parsed = 추출WireSchema.safeParse(raw)
  if (!parsed.success) {
    console.error('[construction-card] openai_schema')
    return 실패(502, 'AI 응답 형식이 올바르지 않습니다.')
  }
  const 추출 = toKorean(parsed.data)
  if (읽지못함(추출)) return 실패(422, '통보서에서 값을 읽지 못했습니다. 시공통보서가 맞는지 확인하세요.')

  // ⑥ 초안 + 대조용 값(다른 공사의 통보서를 올렸는지 사람이 볼 수 있게 공사명·공사번호를 같이 준다)
  return NextResponse.json({
    ...통보서초안(추출),
    통보서_공사명: 추출.공사명,
    통보서_공사번호: 추출.공사번호,
    통보서_공급가액: 추출.공급가액,
  })
}
