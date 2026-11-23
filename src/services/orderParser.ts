/**
 * 라이브 댓글에서 주문한 슬롯을 찾는다.
 *
 * 숫자를 "부분 문자열"이 아니라 "토큰" 단위로 비교한다.
 * - "10번" → 10 (1번 슬롯과 매칭되지 않음)
 * - "21"   → 21 (1번·2번 슬롯과 매칭되지 않음)
 * - "저요1.0" → 소수점 숫자는 가격 표기로 보고 슬롯 번호로 쓰지 않음
 * 여러 슬롯 번호가 있으면 댓글에 먼저 나온 번호를 따른다.
 */
export function findOrderedSlot<T extends { slot_number: number }>(
  message: string,
  slots: T[],
): T | null {
  const tokens = message.match(/\d+(?:\.\d+)?/g) ?? [];

  for (const token of tokens) {
    if (token.includes(".")) continue;
    const num = Number(token);
    const slot = slots.find((s) => s.slot_number === num);
    if (slot) return slot;
  }
  return null;
}
