/**
 * 세션 유효성 테스트 (일회성)
 * - DB에서 연동된 인스타 세션을 읽어 Playwright에 주입
 * - instagram.com 접속 시 "로그인된 상태"가 유지되는지 확인
 * - 로그인 페이지로 튕기면 세션 무효, 아니면 세션 유효
 *
 * 실행:  node scripts/test-session.js [instagram_id]
 *   instagram_id 생략 시 세션이 있는 첫 프로필 사용
 */
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const { chromium } = require("playwright");
const path = require("path");

const TARGET_ID = process.argv[2] || null;

// 봇과 동일한 UA
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function normalize(raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  const cookies = Array.isArray(parsed.cookies) ? parsed.cookies : [];
  const origins = Array.isArray(parsed.origins) ? parsed.origins : [];
  return {
    cookies: cookies.map((c) => ({
      name: String(c.name ?? ""),
      value: String(c.value ?? ""),
      domain: c.domain ?? "",
      path: c.path ?? "/",
      expires: typeof c.expires === "number" ? c.expires : -1,
      httpOnly: Boolean(c.httpOnly),
      secure: Boolean(c.secure),
      sameSite: ["Strict", "Lax", "None"].includes(c.sameSite) ? c.sameSite : "Lax",
    })),
    origins: origins.map((o) => ({
      origin: String(o.origin ?? ""),
      localStorage: Array.isArray(o.localStorage) ? o.localStorage : [],
    })),
  };
}

(async () => {
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
  const { data: profiles, error } = await sb
    .from("profiles")
    .select("id, instagram_id, instagram_session");
  if (error) {
    console.error("❌ DB 조회 실패:", error.message);
    process.exit(1);
  }

  // TARGET_ID가 "id:xxxx" 형태면 프로필 id 접두사로, 아니면 instagram_id로 매칭
  let profile;
  if (TARGET_ID && TARGET_ID.startsWith("id:")) {
    const pref = TARGET_ID.slice(3);
    profile = profiles.find(
      (p) => p.instagram_session?.cookies?.length && String(p.id).startsWith(pref),
    );
  } else {
    profile = profiles.find(
      (p) =>
        p.instagram_session?.cookies?.length &&
        (TARGET_ID ? p.instagram_id === TARGET_ID : true),
    );
  }
  if (!profile) {
    console.error("❌ 테스트할 세션이 있는 프로필을 찾지 못했습니다.");
    process.exit(1);
  }

  const igId = profile.instagram_id;
  console.log(`\n🧪 테스트 대상: @${igId} (profile ${String(profile.id).slice(0, 8)})`);
  console.log(`   쿠키 ${profile.instagram_session.cookies.length}개\n`);

  const storageState = normalize(profile.instagram_session);

  // Playwright 번들 Chromium 다운로드가 막혀 있어, 시스템에 설치된 Chrome 사용
  let browser;
  try {
    browser = await chromium.launch({ headless: true, channel: "chrome" });
  } catch (e) {
    console.log("   (system Chrome 실행 실패, 번들 chromium 시도)");
    browser = await chromium.launch({ headless: true });
  }
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    userAgent: UA,
    storageState,
  });
  const page = await context.newPage();

  // 1) 로그인 유지 확인
  console.log("1️⃣  instagram.com 접속 중...");
  await page.goto("https://www.instagram.com/", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(4000);

  const url1 = page.url();
  const shot1 = path.join(__dirname, "test-home.png");
  await page.screenshot({ path: shot1, fullPage: false });

  const loginForm = await page
    .locator('input[name="username"]')
    .count()
    .catch(() => 0);
  const redirectedToLogin = url1.includes("/accounts/login");

  const loggedIn = !redirectedToLogin && loginForm === 0;
  console.log(`   현재 URL: ${url1}`);
  console.log(`   로그인 폼 감지: ${loginForm > 0 ? "있음(=비로그인)" : "없음"}`);
  console.log(`   로그인 페이지로 리다이렉트: ${redirectedToLogin ? "예" : "아니오"}`);
  console.log(`   → 세션 상태: ${loggedIn ? "✅ 로그인 유지됨 (세션 유효)" : "❌ 로그인 안 됨 (세션 무효/만료)"}`);
  console.log(`   📸 스크린샷: ${shot1}\n`);

  // 2) 라이브 페이지 접근 확인 (봇이 실제로 가는 주소)
  if (loggedIn && igId) {
    console.log(`2️⃣  라이브 페이지 접속 중: /${igId}/live/`);
    const liveUrl = `https://www.instagram.com/${igId}/live/`;
    await page.goto(liveUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(4000);
    const url2 = page.url();
    const shot2 = path.join(__dirname, "test-live.png");
    await page.screenshot({ path: shot2, fullPage: false });
    console.log(`   현재 URL: ${url2}`);
    console.log(`   📸 스크린샷: ${shot2}`);
    console.log(
      `   ℹ️  라이브 중이 아니면 프로필/홈으로 이동될 수 있습니다 (정상). 세션이 유효하면 로그인 페이지로는 안 갑니다.\n`,
    );
  }

  await browser.close();
  console.log("테스트 종료.");
})();
