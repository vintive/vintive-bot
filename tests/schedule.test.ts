import { test } from "node:test";
import assert from "node:assert/strict";
import { isWithinSchedule, parseSchedule } from "../src/services/schedule.ts";

// 한국 시간으로 날짜를 만들어 UTC ms로 변환 (월=2026-12-07)
const kst = (iso: string) => Date.parse(`${iso}+09:00`);

const weekdayEvening = [{ days: [1, 2, 3, 4, 5], start: "20:00", end: "24:00" }];

test("요일과 시간이 맞으면 시간대 안", () => {
  assert.equal(isWithinSchedule(weekdayEvening, kst("2026-12-07T21:00:00")), true); // 월 21:00
  assert.equal(isWithinSchedule(weekdayEvening, kst("2026-12-07T19:59:00")), false); // 시작 전
  assert.equal(isWithinSchedule(weekdayEvening, kst("2026-12-06T21:00:00")), false); // 일요일
});

test("24:00은 하루 끝까지 포함한다", () => {
  assert.equal(isWithinSchedule(weekdayEvening, kst("2026-12-07T23:59:00")), true);
});

test("자정을 넘기는 시간대는 다음 날 새벽까지 이어진다", () => {
  const night = [{ days: [5], start: "22:00", end: "02:00" }]; // 금 22:00 ~ 토 02:00
  assert.equal(isWithinSchedule(night, kst("2026-12-11T23:00:00")), true); // 금 23:00
  assert.equal(isWithinSchedule(night, kst("2026-12-12T01:00:00")), true); // 토 01:00
  assert.equal(isWithinSchedule(night, kst("2026-12-12T02:00:00")), false); // 토 02:00 종료
  assert.equal(isWithinSchedule(night, kst("2026-12-13T01:00:00")), false); // 일 01:00 (토는 대상 아님)
});

test("한국 시간 기준으로 요일을 계산한다 (UTC로는 전날)", () => {
  const monMorning = [{ days: [1], start: "00:00", end: "06:00" }];
  // 월요일 03:00 KST = 일요일 18:00 UTC
  assert.equal(isWithinSchedule(monMorning, kst("2026-12-07T03:00:00")), true);
});

test("잘못된 값은 걸러낸다", () => {
  assert.deepEqual(parseSchedule(null), []);
  assert.deepEqual(parseSchedule("x"), []);
  assert.deepEqual(
    parseSchedule([
      { days: [1], start: "20:00", end: "23:00" },
      { days: [9], start: "20:00", end: "23:00" },
      { days: [1], start: "8pm", end: "23:00" },
    ]),
    [{ days: [1], start: "20:00", end: "23:00" }],
  );
});
