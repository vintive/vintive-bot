import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

/**
 * 인스타그램 액세스 토큰 암호화 (vintive-web의 src/lib/token-crypto.ts와 같은 형식).
 * 저장 형식: enc:v1:<iv>:<인증 태그>:<암호문>  (각 부분 base64), aad = 인스타 계정 ID.
 * 접두사가 없는 값은 암호화 도입 전의 평문으로 보고 그대로 돌려준다.
 */
const PREFIX = "enc:v1:";

function getKey(): Buffer {
  const raw = process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw) throw new Error("TOKEN_ENCRYPTION_KEY가 설정되지 않았습니다.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY는 base64로 인코딩한 32바이트여야 합니다.");
  }
  return key;
}

export function isEncryptedToken(stored: string): boolean {
  return stored.startsWith(PREFIX);
}

export function encryptToken(plain: string, aad: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + [iv, tag, data].map((b) => b.toString("base64")).join(":");
}

export function decryptToken(stored: string, aad: string): string {
  if (!isEncryptedToken(stored)) return stored;
  const [iv, tag, data] = stored
    .slice(PREFIX.length)
    .split(":")
    .map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", getKey(), iv);
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
