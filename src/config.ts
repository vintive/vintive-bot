import dotenv from "dotenv";
dotenv.config();

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_KEY) {
  console.error(
    "❌ [설정 오류] .env 파일에 필수 정보(SUPABASE_URL, SUPABASE_KEY)가 누락되었습니다.",
  );
  process.exit(1);
}

export const CONFIG = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_KEY: process.env.SUPABASE_KEY,

  /** 결제 링크 베이스 URL (adminweb) */
  ADMINWEB_BASE_URL:
    process.env.ADMINWEB_BASE_URL || "https://vintive-adminweb.vercel.app",

  /** 동시에 감시할 프로필 수 (EC2 리소스 고려) */
  BOT_CONCURRENCY: Math.max(1, parseInt(process.env.BOT_CONCURRENCY || "3", 10)),

  /** 프로필당 감시 시간(ms) - 레거시 90초 회전 모드용 (하이브리드 미사용 시) */
  PROFILE_TIME_SLICE_MS: Math.max(
    30000,
    parseInt(process.env.PROFILE_TIME_SLICE_MS || "90000", 10),
  ),

  /** 하이브리드 모드: 스카웃(라이브 여부 체크) 간격 ms */
  SCOUT_INTERVAL_MS: Math.max(
    10000,
    parseInt(process.env.SCOUT_INTERVAL_MS || "15000", 10),
  ),

  /** 하이브리드 모드: 동시 스카웃 수 (많을수록 지연 감소, 리소스 증가) */
  SCOUT_CONCURRENCY: Math.max(
    2,
    parseInt(process.env.SCOUT_CONCURRENCY || "5", 10),
  ),

  /** 하이브리드 모드 사용 여부 */
  HYBRID_MODE: process.env.HYBRID_MODE !== "false",

  /**
   * Playwright 브라우저 채널 (예: "chrome", "msedge")
   * - 비워두면 Playwright 번들 Chromium 사용 (프로덕션/EC2 기본값)
   * - 로컬에서 번들 다운로드가 막힐 때 "chrome"으로 설정하면 시스템 Chrome 사용
   */
  BROWSER_CHANNEL: process.env.BROWSER_CHANNEL || undefined,
};
