import dotenv from "dotenv";
dotenv.config();

// [수정됨] TARGET_URL 제거 (DB에서 가져오므로 환경변수 체크에서 뺌)
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_KEY) {
  console.error(
    "❌ [설정 오류] .env 파일에 필수 정보(SUPABASE_URL, SUPABASE_KEY)가 누락되었습니다.",
  );
  process.exit(1);
}

export const CONFIG = {
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_KEY: process.env.SUPABASE_KEY,
  // TARGET_URL: process.env.TARGET_URL, // [삭제됨] 이제 안 씁니다.
};
