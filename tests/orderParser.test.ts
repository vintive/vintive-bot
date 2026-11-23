import { test } from "node:test";
import assert from "node:assert/strict";
import { findOrderedSlot } from "../src/services/orderParser.ts";

const slots = [1, 2, 3, 10].map((n) => ({ id: n * 100, slot_number: n }));
const pick = (msg: string) => findOrderedSlot(msg, slots)?.slot_number ?? null;

test("기본 주문은 해당 슬롯으로 매칭된다", () => {
  assert.equal(pick("1번 저요"), 1);
  assert.equal(pick("저요 2"), 2);
});

test("[오탐] '10번'은 1번이 아니라 10번으로 매칭된다", () => {
  assert.equal(pick("10번 주세요"), 10);
});

test("[오탐] 없는 번호 '21'은 1번·2번으로 잘못 잡히지 않는다", () => {
  assert.equal(pick("21번이요"), null);
});

test("[오탐] 가격 표기 '저요1.0'은 슬롯 번호로 보지 않는다", () => {
  assert.equal(pick("저요1.0"), null);
});

test("[누락] 3번 이상 슬롯도 감지된다", () => {
  assert.equal(pick("3번"), 3);
});

test("숫자가 없거나 슬롯이 없으면 null", () => {
  assert.equal(pick("너무 예뻐요"), null);
  assert.equal(findOrderedSlot("1번", []), null);
});

test("여러 번호가 있으면 먼저 나온 번호를 따른다", () => {
  assert.equal(pick("2번이랑 3번 중에 2번요"), 2);
});
