// src/lib/construction-card/text.ts
// 카드 글 칸의 모양과 정리 규칙. 별칭(@/…) import가 없어 scripts/(ts-node)에서도 그대로 쓴다.

export const 카드글칸 = ['시공통보_접수일', '공사개요', '추가연락처', '진행사항', '향후계획'] as const
export type 카드글 = Record<(typeof 카드글칸)[number], string | null>

/** 빈 글은 null로 저장한다 — 빈 문자열과 null이 섞이면 '비었나?' 판정이 갈린다. 줄바꿈은 살린다. */
export function 정리(v: string | null | undefined): string | null {
  if (v == null) return null
  const t = v.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim()
  return t === '' ? null : t
}
