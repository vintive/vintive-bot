import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALERT_AFTER_MS,
  BACKOFF_MAX_MS,
  LOG_REPEAT_MS,
  backoffDelayMs,
  shouldLogFailure,
  shouldSendAlert,
} from "../src/services/failureTracker.ts";

test("재시도 간격은 15초부터 두 배씩 늘고 30분에서 멈춘다", () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(backoffDelayMs),
    [15_000, 30_000, 60_000, 120_000, 240_000],
  );
  assert.equal(backoffDelayMs(50), BACKOFF_MAX_MS);
  assert.equal(backoffDelayMs(0), 15_000);
});

test("첫 실패는 로그를 남기고, 같은 에러 반복은 1시간 전까지 조용하다", () => {
  const t = 1_000_000;
  assert.equal(shouldLogFailure(1, "blocked", "", 0, t), true);
  assert.equal(shouldLogFailure(2, "blocked", "blocked", t, t + 15_000), false);
  assert.equal(shouldLogFailure(9, "blocked", "blocked", t, t + LOG_REPEAT_MS - 1), false);
  assert.equal(shouldLogFailure(9, "blocked", "blocked", t, t + LOG_REPEAT_MS), true);
});

test("에러 내용이 바뀌면 바로 로그를 남긴다", () => {
  assert.equal(shouldLogFailure(5, "timeout", "blocked", 1_000, 2_000), true);
});

test("알림은 30분 이상 실패가 이어졌을 때 한 번만 보낸다", () => {
  const since = 1_000_000;
  assert.equal(shouldSendAlert(since, false, since + ALERT_AFTER_MS - 1), false);
  assert.equal(shouldSendAlert(since, false, since + ALERT_AFTER_MS), true);
  assert.equal(shouldSendAlert(since, true, since + ALERT_AFTER_MS * 5), false);
});

test("실패 중이 아니면(failSince=0) 알림을 보내지 않는다", () => {
  assert.equal(shouldSendAlert(0, false, 99_999_999_999), false);
});
