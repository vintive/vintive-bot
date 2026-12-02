import { test } from "node:test";
import assert from "node:assert/strict";
import { selectNewComments, pickLiveMedia, needsNextPage, chunk } from "../src/services/liveComments.ts";

const c = (id: string, text: string, username = "buyer") => ({ id, text, username });

test("새 댓글만, 오래된 순서로 반환한다", () => {
  const seen = new Set(["2"]);
  const out = selectNewComments([c("3", "4번"), c("2", "3번"), c("1", "1번")], seen);
  assert.deepEqual(out.map((x) => x.id), ["1", "3"]);
});

test("셀러 본인 댓글과 숫자 없는 댓글은 제외한다", () => {
  const out = selectNewComments(
    [c("1", "4번 소개합니다", "seller"), c("2", "안녕하세요"), c("3", "2번요")],
    new Set(),
    "seller",
  );
  assert.deepEqual(out.map((x) => x.id), ["3"]);
});

test("text나 username이 없는 항목은 무시한다", () => {
  const out = selectNewComments([{ id: "1" }, { id: "2", text: "1번" }], new Set());
  assert.equal(out.length, 0);
});

test("가장 최근의 방송 후보를 고르고 오래된 항목은 버린다", () => {
  const now = Date.parse("2026-12-02T00:00:00Z");
  const items = [
    { id: "old", timestamp: "2026-12-01T10:00:00+0000" },
    { id: "a", timestamp: "2026-12-01T23:00:00+0000" },
    { id: "b", timestamp: "2026-12-01T23:30:00+0000" },
  ];
  assert.equal(pickLiveMedia(items, now, 6 * 3600_000), "b");
  assert.equal(pickLiveMedia([items[0]], now, 6 * 3600_000), null);
});

test("페이지가 전부 새 댓글이면 다음 페이지를 읽는다", () => {
  assert.equal(needsNextPage([c("3", "1번"), c("2", "2번")], new Set()), true);
});

test("이미 본 댓글이 섞여 있거나 비어 있으면 더 읽지 않는다", () => {
  assert.equal(needsNextPage([c("3", "1번"), c("2", "2번")], new Set(["2"])), false);
  assert.equal(needsNextPage([], new Set()), false);
});

test("chunk는 순서를 유지하며 나눈다", () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 3), []);
});
