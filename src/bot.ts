import { chromium } from "playwright";
import { CONFIG } from "./config";
import * as auctionService from "./services/auctionService";
import * as browserService from "./services/browserService";

const processedChats = new Set<string>();

async function run() {
  console.log("🚀 Vintive 봇 (고속 모드) 가동!");

  const shopProfile = await auctionService.getShopProfile();
  if (!shopProfile || !shopProfile.instagram_id) {
    console.error("❌ 오류: 관리자 페이지 설정을 확인해주세요.");
    process.exit(1);
  }

  const targetUrl = `https://www.instagram.com/${shopProfile.instagram_id}/live/`;
  console.log(`📡 타겟 방송: ${targetUrl}`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    storageState: "auth.json",
  });
  const page = await context.newPage();

  try {
    await page.goto(targetUrl, { timeout: 60000 });
    await page.waitForTimeout(3000);

    console.log("👆 라이브 진입 시도...");
    try {
      await page
        .getByRole("button", { name: /Play|Watch Live|방송 보기/i })
        .click({ timeout: 3000 });
    } catch (e) {
      console.log("   👉 (재생 버튼 없음/이미 재생 중)");
    }
    console.log("📡 실시간 채팅 감시 시작...\n");
  } catch (e) {
    console.error(`❌ 접속 실패:`, e);
    await browser.close();
    return;
  }

  while (true) {
    try {
      const chatElements = await page.locator("span > span").all();
      const currentActiveSlots = await auctionService.getActiveSlots();
      const recentChats = chatElements.slice(-30);

      for (const el of recentChats) {
        const chatData = await browserService.parseChatElement(el);
        if (!chatData) continue;

        const { user, msg } = chatData;
        const uniqueKey = `${user}:${msg}`;

        if (!processedChats.has(uniqueKey)) {
          const timeStr = browserService.getKoreaTime();
          console.log(`[${timeStr}] 👂 ${user}: ${msg}`);
          auctionService.saveChatLog(user, msg);

          if (
            msg.includes("1") ||
            msg.includes("2") ||
            msg.includes("저요") ||
            msg.includes("구매")
          ) {
            console.log(`   🔥 [주문 감지!] 처리 시작...`);

            // 1. 후보 등록
            const registeredSlotId = await auctionService.processCandidate(
              user,
              msg,
              currentActiveSlots,
            );

            // 2. 심사 및 DM
            if (registeredSlotId) {
              // 저장 대기 시간을 2초 -> 0.5초로 줄임 (SQL에서 RLS를 풀었으므로 더 빨라질 것임)
              await page.waitForTimeout(500);

              const targetSlot = currentActiveSlots.find(
                (s) => s.id === registeredSlotId,
              );
              if (targetSlot) {
                await auctionService.processWinners([targetSlot], context);
              }
            }
          }
          processedChats.add(uniqueKey);
        }
      }

      if (processedChats.size > 2000) processedChats.clear();

      // 👇 [속도 개선] 대기 시간을 100ms로 줄여서 거의 실시간으로 읽게 함
      await page.waitForTimeout(100);
    } catch (e) {
      await page.waitForTimeout(500);
    }
  }
}

run();
