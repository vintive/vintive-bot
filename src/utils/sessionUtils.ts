/**
 * 인스타그램 세션(쿠키) 읽기/쓰기 유틸리티
 * - DB instagram_session (JSONB) ↔ Playwright storageState 형식 변환
 * - 추후 암호화 로직 추가 시 이 레이어에서만 수정하면 됨
 */

import type { InstagramSession } from "../types";

/** Playwright newContext({ storageState })에 넣을 정확한 형식 */
export type PlaywrightStorageState = {
  cookies: Array<{
    name: string;
    value: string;
    domain: string;
    path: string;
    expires: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite: "Strict" | "Lax" | "None";
  }>;
  origins: Array<{
    origin: string;
    localStorage: Array<{ name: string; value: string }>;
  }>;
};

/**
 * DB에서 읽은 instagram_session을 Playwright newContext({ storageState })에 넣을 형식으로 변환
 * @param raw - profiles.instagram_session (JSONB, null 가능)
 * @returns Playwright에 주입 가능한 객체 또는 null (세션 없음/유효하지 않음)
 */
export function parseSessionForPlaywright(raw: unknown): PlaywrightStorageState | null {
  if (raw == null) return null;

  try {
    // [추후] 암호화된 경우: const decrypted = decrypt(raw); raw = JSON.parse(decrypted);
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;

    if (!parsed || typeof parsed !== "object") return null;

    const cookies = Array.isArray(parsed.cookies) ? parsed.cookies : [];
    const origins = Array.isArray(parsed.origins) ? parsed.origins : [];

    if (cookies.length === 0 && origins.length === 0) return null;

    return {
      cookies: cookies.map((c: any) => ({
        name: String(c.name ?? ""),
        value: String(c.value ?? ""),
        domain: c.domain ?? "",
        path: c.path ?? "/",
        expires: typeof c.expires === "number" ? c.expires : -1,
        httpOnly: Boolean(c.httpOnly),
        secure: Boolean(c.secure),
        sameSite: (c.sameSite === "Strict" || c.sameSite === "Lax" || c.sameSite === "None")
          ? c.sameSite
          : "Lax",
      })),
      origins: origins.map((o: any) => ({
        origin: String(o.origin ?? ""),
        localStorage: Array.isArray(o.localStorage)
          ? o.localStorage.map((e: any) => ({
              name: String(e.name ?? ""),
              value: String(e.value ?? ""),
            }))
          : [],
      })),
    };
  } catch {
    return null;
  }
}

/**
 * Playwright context.storageState() 결과를 DB에 저장할 형식으로 직렬화
 * (웹 대시보드에서 인스타 연동 시 사용 - 봇은 읽기만 함)
 * @param state - Playwright storageState 객체
 * @returns DB 저장용 JSON (추후 encrypt() 래핑 가능)
 */
export function serializeSessionForDb(state: PlaywrightStorageState): InstagramSession {
  return {
    cookies: state.cookies.map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path,
      expires: c.expires,
      httpOnly: c.httpOnly,
      secure: c.secure,
      sameSite: c.sameSite,
    })),
    origins: state.origins.map((o) => ({
      origin: o.origin,
      localStorage: o.localStorage.map((e) => ({
        name: e.name,
        value: e.value,
      })),
    })),
  };
}
