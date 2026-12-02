export type LiveComment = {
  id: string;
  text?: string;
  username?: string;
};

/**
 * 조회한 라이브 댓글 중 주문 처리 대상만 고른다.
 * - 이미 처리한 댓글(seen), 셀러 본인 댓글, 숫자가 없는 댓글은 제외
 * - 오래된 댓글부터 처리하도록 입력 순서(API는 최신순)를 뒤집어 반환
 */
export function selectNewComments(
  comments: LiveComment[],
  seen: Set<string>,
  sellerUsername?: string,
): Required<LiveComment>[] {
  return comments
    .filter(
      (c): c is Required<LiveComment> =>
        !!c.id &&
        typeof c.text === "string" &&
        !!c.username &&
        !seen.has(c.id) &&
        c.username !== sellerUsername &&
        /\d/.test(c.text),
    )
    .reverse();
}

/** 방송 시작 후 maxAgeMs 이내인 항목 중 가장 최근 것을 라이브 후보로 고른다. */
export function pickLiveMedia(
  items: Array<{ id: string; timestamp: string }>,
  now: number,
  maxAgeMs: number,
): string | null {
  let best: { id: string; t: number } | null = null;
  for (const it of items) {
    const t = Date.parse(it.timestamp);
    if (Number.isNaN(t) || now - t > maxAgeMs) continue;
    if (!best || t > best.t) best = { id: it.id, t };
  }
  return best?.id ?? null;
}
