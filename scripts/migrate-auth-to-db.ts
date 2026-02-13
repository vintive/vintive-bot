/**
 * 기존 auth.json 파일을 DB profiles.instagram_session으로 마이그레이션하는 스크립트
 * 사용법: npx ts-node scripts/migrate-auth-to-db.ts <profile_id>
 * 예: npx ts-node scripts/migrate-auth-to-db.ts 550e8400-e29b-41d4-a716-446655440000
 */
import * as fs from "fs";
import * as path from "path";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

dotenv.config();

const profileId = process.argv[2];
if (!profileId) {
  console.error("사용법: npx ts-node scripts/migrate-auth-to-db.ts <profile_id>");
  console.error("profile_id는 Supabase profiles 테이블의 id (uuid)");
  process.exit(1);
}

const authPath = path.join(process.cwd(), "auth.json");
if (!fs.existsSync(authPath)) {
  console.error("auth.json 파일이 없습니다. 프로젝트 루트에 auth.json을 두고 다시 실행하세요.");
  process.exit(1);
}

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_KEY;
if (!url || !key) {
  console.error("SUPABASE_URL, SUPABASE_KEY 환경변수가 필요합니다.");
  process.exit(1);
}

async function run() {
  const supabase = createClient(url as string, key as string);
  const raw = JSON.parse(fs.readFileSync(authPath, "utf-8"));

  const { error } = await supabase
    .from("profiles")
    .update({ instagram_session: raw })
    .eq("id", profileId);

  if (error) {
    console.error("DB 업데이트 실패:", error.message);
    process.exit(1);
  }

  console.log(`✅ profile ${profileId}의 instagram_session 업데이트 완료.`);
  console.log("이제 auth.json 없이 봇이 동작합니다.");
}

run();
