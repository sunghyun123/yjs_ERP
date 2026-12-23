// src/lib/construction-card/gem.ts
// 카드 'Gem 열기' 버튼 주소 검사. 이 값은 <a href>에 그대로 들어가므로
// 'javascript:' 같은 주소가 통과하면 누르는 순간 우리 페이지에서 스크립트가 돈다.
// 최종 문지기는 DB check(gem_링크 ~ '^https://')이고, 이 함수는 저장 전에 사람이 읽을 이유를 주는 첫 검사다.

export type Gem링크검사 =
  | { ok: true; 값: string | null }   // null = 링크 지움
  | { ok: false; 이유: string }

/** 앞뒤 공백 제거 → 빈 값이면 null(지움) → https:// 로 시작해야 통과. 도메인은 제한하지 않는다. */
export function gem링크검사(입력: string | null | undefined): Gem링크검사 {
  const t = (입력 ?? '').trim()
  if (t === '') return { ok: true, 값: null }
  // DB check와 같은 규칙(대소문자 구분). 'HTTPS://'는 DB가 거절하므로 여기서도 거절해 메시지를 맞춘다.
  if (!t.startsWith('https://')) return { ok: false, 이유: '링크는 https:// 로 시작해야 합니다.' }
  if (/\s/.test(t)) return { ok: false, 이유: '링크 안에 공백이 있습니다.' }
  return { ok: true, 값: t }
}

/** 카드가 버튼을 그릴지 정한다. DB에서 온 값도 한 번 더 거른다(check가 빠진 판의 DB여도 href에 위험한 주소가 안 들어가게). */
export function 보여줄Gem링크(값: string | null | undefined): string | null {
  const r = gem링크검사(값)
  return r.ok ? r.값 : null
}
