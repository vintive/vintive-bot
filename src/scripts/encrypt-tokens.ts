/**
 * 암호화 도입 전에 저장된 평문 인스타 토큰을 암호화한다. (멱등: 이미 암호화된 행은 건너뜀)
 * 실행: docker compose exec poller node dist/scripts/encrypt-tokens.js
 * 토큰 값은 출력하지 않고 건수만 출력한다.
 */
import { supabase } from "../database";
import { encryptToken, isEncryptedToken } from "../services/tokenCrypto";

async function main() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, instagram_user_id, instagram_access_token")
    .not("instagram_access_token", "is", null);
  if (error) {
    console.error("조회 실패:", error.message);
    process.exit(1);
  }

  let done = 0;
  let skipped = 0;
  let failed = 0;
  for (const p of data ?? []) {
    if (isEncryptedToken(p.instagram_access_token)) {
      skipped++;
      continue;
    }
    if (!p.instagram_user_id) {
      failed++;
      continue;
    }
    const { error: upErr } = await supabase
      .from("profiles")
      .update({
        instagram_access_token: encryptToken(p.instagram_access_token, p.instagram_user_id),
      })
      // 읽은 평문 값과 같을 때만 바꿔서, 그 사이 새로 연동된 토큰을 덮어쓰지 않는다.
      .eq("id", p.id)
      .eq("instagram_access_token", p.instagram_access_token);
    if (upErr) failed++;
    else done++;
  }
  console.log(`토큰 암호화: 변환 ${done}건, 이미 암호화됨 ${skipped}건, 실패 ${failed}건`);
  process.exit(failed ? 1 : 0);
}

main();
