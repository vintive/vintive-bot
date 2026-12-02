import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { decryptToken, encryptToken, isEncryptedToken } from "../src/services/tokenCrypto.ts";

beforeEach(() => {
  process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

test("암호화한 토큰은 같은 계정 ID로 복호화되고 평문이 보이지 않는다", () => {
  const enc = encryptToken("EAAB-secret-token", "1784");
  assert.ok(isEncryptedToken(enc));
  assert.ok(!enc.includes("EAAB-secret-token"));
  assert.equal(decryptToken(enc, "1784"), "EAAB-secret-token");
});

test("같은 입력도 매번 다른 암호문이 나온다", () => {
  assert.notEqual(encryptToken("t", "a"), encryptToken("t", "a"));
});

test("다른 계정 ID(AAD)나 변조된 암호문은 복호화에 실패한다", () => {
  const enc = encryptToken("token", "1784");
  assert.throws(() => decryptToken(enc, "9999"));
  const parts = enc.split(":");
  const bytes = Buffer.from(parts[4], "base64");
  bytes[0] ^= 1;
  parts[4] = bytes.toString("base64");
  assert.throws(() => decryptToken(parts.join(":"), "1784"));
});

test("접두사가 없는 값은 평문으로 그대로 돌려준다(전환 기간)", () => {
  assert.equal(decryptToken("legacy-plain", "1784"), "legacy-plain");
});

test("키가 없거나 길이가 틀리면 오류를 낸다", () => {
  delete process.env.TOKEN_ENCRYPTION_KEY;
  assert.throws(() => encryptToken("t", "x"), /TOKEN_ENCRYPTION_KEY/);
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.from("short").toString("base64");
  assert.throws(() => encryptToken("t", "x"), /32바이트/);
});
