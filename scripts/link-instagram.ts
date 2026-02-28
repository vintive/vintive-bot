/**
 * 인스타그램 연동 스크립트
 * 사용법: npx ts-node scripts/link-instagram.ts --token=<JWT> --api-url=<adminweb URL>
 *
 * 1. 브라우저가 열리면 인스타그램에 로그인하세요.
 * 2. 로그인 완료 후 자동으로 세션이 추출되어 DB에 저장됩니다.
 */

import { chromium } from "playwright";
import { serializeSessionForDb } from "../src/utils/sessionUtils";

function parseArgs(): { token: string; apiUrl: string } {
  const args = process.argv.slice(2);
  let token = "";
  let apiUrl = "http://localhost:3000";

  for (const arg of args) {
    if (arg.startsWith("--token=")) token = arg.slice(8);
    if (arg.startsWith("--api-url=")) apiUrl = arg.slice(10).replace(/\/$/, "");
  }

  if (!token) {
    console.error("사용법: npx ts-node scripts/link-instagram.ts --token=<JWT> --api-url=<URL>");
    console.error("토큰은 관리자 웹의 '가게 설정 > 인스타그램 연동 > 연동하기'에서 발급받으세요.");
    process.exit(1);
  }

  return { token, apiUrl };
}

async function main() {
  const { token, apiUrl } = parseArgs();

  console.log("🌐 브라우저를 엽니다. 인스타그램에 로그인해주세요...\n");

  const browser = await chromium.launch({
    headless: false,
    args: ["--no-sandbox"],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  });

  const page = await context.newPage();

  try {
    await page.goto("https://www.instagram.com/accounts/login/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });

    // 로그인 완료 감지: URL이 /accounts/login/ 에서 벗어나면 성공
    console.log("⏳ 인스타그램 로그인을 완료해주세요... (최대 5분 대기)\n");

    await page.waitForFunction(
      () => !window.location.href.includes("/accounts/login"),
      { timeout: 300000 },
    );

    // 로그인 성공 여부: 쿠키에 sessionid 등이 있는지 확인
    const state = await context.storageState();
    const hasSession = state.cookies.some(
      (c) => c.name === "sessionid" || c.name === "ds_user_id",
    );

    if (!hasSession) {
      console.error("❌ 로그인 세션을 찾을 수 없습니다. 로그인 후 다시 시도해주세요.");
      await browser.close();
      process.exit(1);
    }

    const sessionForDb = serializeSessionForDb(state);
    const saveUrl = `${apiUrl}/api/instagram/save-session`;

    console.log("\n📤 세션을 서버에 전송 중...");

    const res = await fetch(saveUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, session: sessionForDb }),
    });

    const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };

    if (!res.ok) {
      console.error("❌ 저장 실패:", data.error || res.statusText);
      await browser.close();
      process.exit(1);
    }

    console.log("\n✅ 인스타그램 연동이 완료되었습니다!");
    console.log("   관리자 웹에서 확인해주세요.\n");
  } catch (e: any) {
    if (e.message?.includes("Timeout")) {
      console.error("\n❌ 시간 초과. 5분 내에 로그인을 완료해주세요.");
    } else {
      console.error("\n❌ 오류:", e.message || e);
    }
    process.exit(1);
  } finally {
    await browser.close();
  }
}

main();
