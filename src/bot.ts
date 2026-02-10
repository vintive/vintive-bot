import { chromium } from "playwright";
import { CONFIG } from "./config";
import * as auctionService from "./services/auctionService";
import * as browserService from "./services/browserService";

const processedChats = new Set<string>();

async function run() {
  console.log("🚀 Vintive TypeScript 봇 가동!");

  // [수정됨] DB에서 가게 설정(인스타 아이디) 가져오기
  const shopProfile = await auctionService.getShopProfile();
  if (!shopProfile || !shopProfile.instagram_id) {
    console.error(
      "❌ 오류: 관리자 페이지 '가게 설정'에 인스타그램 ID가 등록되지 않았습니다.",
    );
    process.exit(1);
  }

  // [수정됨] 가져온 아이디로 타겟 URL 생성
  const targetUrl = `https://www.instagram.com/${shopProfile.instagram_id}/`;
  console.log(`📡 타겟 방송(@${shopProfile.instagram_id}): ${targetUrl}`);

  const browser = await chromium.launch({ headless: true }); // 서버 배포 시 true

  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    storageState: "auth.json",
  });

  const page = await context.newPage();

  try {
    // [수정됨] CONFIG.TARGET_URL 대신 위에서 만든 동적 targetUrl 사용
    await page.goto(targetUrl, { timeout: 60000 });
    await page.waitForTimeout(5000);

    // 재생 버튼 클릭 시도
    try {
      await page.getByRole("button", { name: "Play" }).click({ timeout: 3000 });
    } catch (e) {}

    await page.waitForTimeout(5000);
    console.log("📡 실시간 채팅 감시 시작...\n");
  } catch (e) {
    console.error(`❌ 접속 실패:`, e);
    await browser.close();
    return;
  }

  // 무한 루프
  while (true) {
    try {
      const chatElements = await page.locator("span > span").all();
      const currentActiveSlots = await auctionService.getActiveSlots();

      // 최신 30개 파싱
      const recentChats = chatElements.slice(-30);

      for (const el of recentChats) {
        const chatData = await browserService.parseChatElement(el);
        if (!chatData) continue;

        const { user, msg } = chatData;
        const uniqueKey = `${user}:${msg}`;

        if (!processedChats.has(uniqueKey)) {
          const timeStr = browserService.getKoreaTime();
          console.log(`[${timeStr}] 👂 ${user}: ${msg}`);

          auctionService.saveChatLog(user, msg); // 비동기 실행 (await 안함)

          if (
            msg.includes("1") ||
            msg.includes("저요") ||
            msg.includes("구매")
          ) {
            console.log(`   🔥 [주문 감지!] 처리 시작...`);
            await auctionService.processCandidate(
              user,
              msg,
              currentActiveSlots,
            );
          }

          processedChats.add(uniqueKey);
        }
      }

      if (currentActiveSlots.length > 0) {
        await auctionService.processWinners(currentActiveSlots, context);
      }

      if (processedChats.size > 2000) processedChats.clear();
      await page.waitForTimeout(500);
    } catch (e) {
      console.error(`Loop Error:`, e);
      await page.waitForTimeout(1000);
    }
  }
}

run();
