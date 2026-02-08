import dotenv from "dotenv";
dotenv.config();

if (
  !process.env.SUPABASE_URL ||
  !process.env.SUPABASE_KEY ||
  !process.env.TARGET_URL
) {
  console.error("❌ [설정 오류] .env 파일에 필수 정보가 누락되었습니다.");
  process.exit(1);
}

export const CONFIG = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_KEY: process.env.SUPABASE_KEY,
  TARGET_URL: process.env.TARGET_URL,
};
