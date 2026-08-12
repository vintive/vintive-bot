/**
 * 라이브 감지 진단 (일회성)
 * 유효 세션으로 /{id}/live/ 접속 후 페이지 구조를 덤프
 * 실행: node scripts/diag-live.js id:ce32e45d
 */
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const { chromium } = require("playwright");
const path = require("path");

const ARG = process.argv[2] || "id:ce32e45d";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function normalize(raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  const cookies = (parsed.cookies || []).map((c) => ({
    name: String(c.name ?? ""),
    value: String(c.value ?? ""),
    domain: c.domain ?? "",
    path: c.path ?? "/",
    expires: typeof c.expires === "number" ? c.expires : -1,
    httpOnly: Boolean(c.httpOnly),
    secure: Boolean(c.secure),
    sameSite: ["Strict", "Lax", "None"].includes(c.sameSite) ? c.sameSite : "Lax",
  }));
  return { cookies, origins: parsed.origins || [] };
}

(async () => {
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
  const { data } = await sb.from("profiles").select("id, instagram_id, instagram_session");
  const pref = ARG.startsWith("id:") ? ARG.slice(3) : null;
  const profile = data.find((p) =>
    p.instagram_session?.cookies?.length &&
    (pref ? String(p.id).startsWith(pref) : p.instagram_id === ARG),
  );
  if (!profile) { console.error("프로필 못 찾음"); process.exit(1); }

  const igId = profile.instagram_id;
  console.log(`진단 대상: @${igId} (${String(profile.id).slice(0, 8)})`);

  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    userAgent: UA,
    storageState: normalize(profile.instagram_session),
  });
  const page = await context.newPage();

  const url = `https://www.instagram.com/${igId}/live/`;
  console.log(`접속: ${url}`);
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(7000);

  console.log("현재 URL:", page.url());

  async function count(sel) { try { return await page.locator(sel).count(); } catch { return -1; } }
  console.log("\n[요소 카운트]");
  console.log("  textarea:", await count("textarea"));
  console.log("  [contenteditable=true]:", await count('[contenteditable="true"]'));
  console.log("  video:", await count("video"));
  console.log("  div[role=log]:", await count("div[role='log']"));
  console.log("  form:", await count("form"));
  console.log("  span>span:", await count("span > span"));

  // 버튼 텍스트 수집
  const btnTexts = await page.locator('div[role="button"], button').allInnerTexts().catch(() => []);
  const interesting = btnTexts.filter((t) => /live|라이브|watch|방송|play|join|시청|보기/i.test(t)).slice(0, 10);
  console.log("\n[관련 버튼 텍스트]", JSON.stringify(interesting));

  // 페이지에 라이브/방송 관련 텍스트 존재?
  const bodyText = (await page.locator("body").innerText().catch(() => "")).slice(0, 0);
  const hasLiveBadge = await count("text=/LIVE/i");
  console.log("LIVE 배지 텍스트 매칭:", hasLiveBadge);

  const shot = path.join(__dirname, "diag-live.png");
  await page.screenshot({ path: shot, fullPage: false });
  console.log("\n📸 스크린샷:", shot);

  await browser.close();
  console.log("\n진단 종료");
})();
