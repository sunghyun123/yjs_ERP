// src/lib/purchase-invoice/read-file.ts
// 엑셀 파일은 브라우저에서만 연다. 원본(이메일·계좌·주소 포함)은 서버로 보내지 않는다.
import { parse매입목록, type 시트, type 파싱결과 } from './parse'

export async function read매입파일(file: File): Promise<파싱결과> {
  try {
    const XLSX = await import('xlsx')
    const book = XLSX.read(await file.arrayBuffer())
    const 시트들: Record<string, 시트> = {}
    for (const 이름 of book.SheetNames) {
      시트들[이름] = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[이름], { header: 1, defval: '', blankrows: true })
    }
    return parse매입목록(시트들)
  } catch {
    return { ok: false, 오류: ['엑셀 파일을 열지 못했습니다. 홈택스에서 받은 파일인지 확인해 주세요.'] }
  }
}
