/**
 * 씽크와이즈 공사이력카드 → ERP 공사이력카드 일괄 이관 (일회성, 2026-12-21)
 *
 * 규칙은 src/lib/construction-card/이관.ts 에 있고 vitest로 검증돼 있다. 이 파일은 읽기·쓰기만 한다.
 *
 * 준비: thinkwise-ops 에서 카드를 내보낸다(조회 전용)
 *   ssh tw-prod 'python3 -' < scripts/web/export_history_cards.py > history_cards.json
 *
 * 실행:
 *   npx ts-node --project scripts/tsconfig.json scripts/import-공사이력카드.ts <history_cards.json>
 *       ← dry-run: 조회만. backups/private/카드이관-미리보기-<시각>.json + .md(사람이 읽는 보고서)를 만든다
 *   npx ts-node --project scripts/tsconfig.json scripts/import-공사이력카드.ts <history_cards.json> --apply backups/private/카드이관-미리보기-<시각>.json
 *       ← 실제 쓰기: 다시 계산한 결과가 미리보기와 **한 칸도 다르지 않은 건만** 쓴다(그 사이 누가 카드를 만들었으면 건너뜀)
 *
 * 쓰는 것: '새카드' 상태만 — 공사이력카드 insert(수주_id unique라 두 번 돌려도 중복 안 생김) + 빈 공사이력.작업내용 채우기.
 * 쓰지 않는 것: ERP에 이미 있는 카드(덮지 않음), 수주 없는 카드, 중복 카드, 새 공사이력 행(성과금액에 섞이므로).
 * 수정자: service_role 쓰기라 트리거가 null로 둔다(= 이관 표시). 화면에서 한 번 고치면 그 사람 이름이 찍힌다.
 *
 * 되돌리기: 적용 후 생기는 backups/private/카드이관-적용-<시각>.json —
 *   '카드' id 를 delete, '작업내용' id 의 작업내용을 null 로 update(채우기 전엔 비어 있던 칸만 채웠으므로).
 */
import dotenv from 'dotenv'
import path from 'path'
import fs from 'fs'
import { createClient } from '@supabase/supabase-js'
import { build이관계획, type 내보낸카드, type 이관계획, type 이관수주, type 이관이력 } from '../src/lib/construction-card/이관'

dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') })

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!URL || !KEY) {
  console.error('❌ NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 .env.local 에 필요합니다.')
  process.exit(1)
}
// service_role 키는 RLS를 우회한다 — 잘못된 쓰기를 막는 건 '미리보기와 대조' 한 단계뿐이다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = createClient(URL, KEY) as any

const 입력경로 = process.argv[2]
if (!입력경로 || 입력경로.startsWith('--')) {
  console.error('❌ 첫 인자로 export_history_cards.py 가 만든 JSON 경로가 필요합니다.')
  process.exit(1)
}
const applyIdx = process.argv.indexOf('--apply')
const 미리보기경로 = applyIdx >= 0 ? process.argv[applyIdx + 1] : null
if (applyIdx >= 0 && !미리보기경로) {
  console.error('❌ --apply 뒤에 승인한 미리보기 JSON 경로가 필요합니다.')
  process.exit(1)
}

const backupDir = path.resolve(__dirname, '..', 'backups', 'private')
const stamp = new Date().toISOString().replace(/[:.]/g, '-')

async function fetchAll<T>(table: string, cols: string): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select(cols).order('id').range(from, from + 999)
    if (error) throw new Error(`${table} 조회 실패: ${error.message}`)
    out.push(...(data as T[]))
    if (!data || data.length < 1000) return out
  }
}

function 보고서(계획: 이관계획[]): string {
  const 셈 = (s: 이관계획['상태']) => 계획.filter((p) => p.상태 === s).length
  const lines = [
    `# 공사이력카드 이관 미리보기 (${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })})`,
    '',
    `| 상태 | 건수 |`, `|---|---|`,
    `| 새카드 (옮김) | ${셈('새카드')} |`,
    `| ERP에 이미 있음 (건너뜀) | ${셈('ERP에_이미있음')} |`,
    `| 수주 없음 (건너뜀) | ${셈('수주없음')} |`,
    `| 중복 (건너뜀) | ${셈('중복_건너뜀')} |`,
    `| 번호 없음 (건너뜀) | ${셈('번호없음')} |`,
    '',
    `공사이력 작업내용 채움: ${계획.reduce((s, p) => s + (p.상태 === '새카드' ? p.작업내용.length : 0), 0)}건`,
    '',
    '## 경고가 있는 카드 (검토)',
    '',
  ]
  for (const p of 계획.filter((x) => x.경고.length > 0)) {
    lines.push(`- **${p.지중no ?? '(번호 없음)'}** [${p.상태}] ${p.출처}`, ...p.경고.map((w) => `  - ${w}`))
  }
  lines.push('', '## 옮길 카드 내용', '')
  for (const p of 계획.filter((x) => x.상태 === '새카드')) {
    lines.push(`### ${p.지중no} — ${p.출처}`, '```')
    for (const [k, v] of Object.entries(p.카드)) if (v) lines.push(`[${k}]`, v)
    for (const w of p.작업내용) lines.push(`[공사이력 ${w.작업일자}] ${w.작업내용}`)
    lines.push('```', '')
  }
  return lines.join('\n')
}

async function main() {
  const raw = JSON.parse(fs.readFileSync(입력경로, 'utf8')) as { cards?: 내보낸카드[]; error?: string }
  if (raw.error) throw new Error(`내보내기 실패: ${raw.error}`)
  const 카드들 = raw.cards ?? []
  console.log(`씽크와이즈 카드 ${카드들.length}개`)

  const [수주, 이력, 기존] = await Promise.all([
    fetchAll<이관수주>('수주', 'id, 지중no, 수주금액_공급가'),
    fetchAll<이관이력>('공사이력', 'id, 수주_id, 작업일자, 작업내용'),
    fetchAll<{ id: number; 수주_id: number }>('공사이력카드', 'id, 수주_id'),
  ])
  // RLS·키 문제면 에러 없이 빈 배열이 온다. 수주 0건인 ERP는 없으니 실패로 본다.
  if (수주.length === 0) throw new Error('수주가 0건입니다 — 키를 확인하세요')
  const 계획 = build이관계획(카드들, 수주, 이력, new Set(기존.map((c) => c.수주_id)))

  fs.mkdirSync(backupDir, { recursive: true })
  if (!미리보기경로) {
    const out = path.join(backupDir, `카드이관-미리보기-${stamp}.json`)
    fs.writeFileSync(out, JSON.stringify(계획, null, 2))
    fs.writeFileSync(out.replace(/\.json$/, '.md'), 보고서(계획))
    console.log(`미리보기: ${out}\n보고서: ${out.replace(/\.json$/, '.md')}`)
    console.log('검토 후 --apply 로 다시 실행하세요.')
    return
  }

  // --apply: 미리보기와 한 칸도 다르지 않은 '새카드'만
  const 승인 = JSON.parse(fs.readFileSync(미리보기경로, 'utf8')) as 이관계획[]
  const 승인맵 = new Map(승인.filter((p) => p.상태 === '새카드').map((p) => [p.수주_id, JSON.stringify(p)]))
  const 적용 = { 카드: [] as number[], 작업내용: [] as number[], 건너뜀: [] as string[] }
  for (const p of 계획.filter((x) => x.상태 === '새카드')) {
    if (승인맵.get(p.수주_id) !== JSON.stringify(p)) { 적용.건너뜀.push(`${p.지중no}: 미리보기와 다름`); continue }
    const { data, error } = await sb.from('공사이력카드').insert({ 수주_id: p.수주_id, ...p.카드 }).select('id').single()
    if (error) { 적용.건너뜀.push(`${p.지중no}: 카드 실패 ${error.code ?? error.message}`); continue }
    적용.카드.push(data.id)
    for (const w of p.작업내용) {
      // 비어 있을 때만 — 그 사이 누가 적었으면 덮지 않는다
      const r = await sb.from('공사이력').update({ 작업내용: w.작업내용 }).eq('id', w.id).eq('수주_id', p.수주_id).is('작업내용', null).select('id')
      if (r.error) 적용.건너뜀.push(`${p.지중no} 이력 ${w.id}: ${r.error.message}`)
      else if (r.data?.length === 1) 적용.작업내용.push(w.id)
    }
  }
  const out = path.join(backupDir, `카드이관-적용-${stamp}.json`)
  fs.writeFileSync(out, JSON.stringify(적용, null, 2))
  console.log(`카드 ${적용.카드.length}장, 작업내용 ${적용.작업내용.length}건, 건너뜀 ${적용.건너뜀.length}건 → ${out}`)
  for (const s of 적용.건너뜀) console.log(`  - ${s}`)
}

main().catch((e) => { console.error('❌', e.message ?? e); process.exit(1) })
