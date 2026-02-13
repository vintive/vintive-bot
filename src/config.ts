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

  /** 프로필당 감시 시간(ms) - 한 번에 너무 길면 다른 유저 대기 증가 */
  PROFILE_TIME_SLICE_MS: Math.max(
    30000,
    parseInt(process.env.PROFILE_TIME_SLICE_MS || "90000", 10),
  ),
};
