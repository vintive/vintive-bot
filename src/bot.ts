import { chromium } from "playwright";
import { CONFIG } from "./config";
import * as auctionService from "./services/auctionService";
import * as browserService from "./services/browserService";
import { supabase } from "./database"; 

const processedChats = new Set<string>();

async function run() {
  console.log("🚀 Vintive 봇 (강력 모드) 가동 시작!");

  // 1. .env에 설정된 사장님 정보를 가져옵니다.
  const shopProfile = await auctionService.getShopProfile();
  
  if (!shopProfile || !shopProfile.instagram_id) {
    console.error("❌ 오류: 가게 정보를 가져오지 못했습니다. .env와 DB를 확인해주세요.");
    process.exit(1);
  }

  const targetUrl = `https://www.instagram.com/${shopProfile.instagram_id}/live/`;
  console.log(`📡 타겟 방송 주소: ${targetUrl}`);

  // 2. 브라우저 실행 (auth.json 필수!)
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    storageState: "auth.json", 
  });
  const page = await context.newPage();

  // 3. 방송 입장 및 버튼 클릭 시도 (여기가 핵심!)
  try {
    console.log("👆 페이지 접속 중...");
    await page.goto(targetUrl, { timeout: 60000 });
    await page.waitForTimeout(5000); // 로딩 대기

    // 🔥 [핵심] "방송 보기" 버튼이 있으면 냅다 누릅니다.
    // (Play, Watch Live, 방송 보기 등 다양한 언어 대응)
    try {
      const playButton = page.getByRole("button", { name: /Play|Watch Live|방송 보기|Live/i });
      if (await playButton.isVisible()) {
        console.log("👆 '방송 보기' 버튼 발견! 클릭합니다.");
        await playButton.click({ timeout: 5000 });
        await page.waitForTimeout(3000); // 클릭 후 대기
      } else {
        console.log("   👉 버튼이 안 보입니다. 이미 방송 중이거나 로딩됨.");
      }
    } catch (e) {
      console.log("   👉 버튼 클릭 시도 중 에러 (무시하고 진행)");
    }
    
  } catch (e) {
    console.error(`❌ 초기 접속 실패:`, e);
    await browser.close();
    return;
  }

  // 4. 감시 루프 시작
  let loopCount = 0;
  while (true) {
    try {
      // DB 상태 확인 (멈춤/가동)
      const currentProfile = await auctionService.getShopProfile();
      const botStatus = currentProfile?.bot_status || "STOPPED";

      // 화면에 방송이 켜져 있는지 체크
      let isLiveOnScreen = false;
      try {
        // 채팅창(textarea)이나 채팅리스트(ul, div)가 보이면 방송 중으로 판단
        const chatInput = page.locator("textarea, form").first();
        const chatList = page.locator("div[role='log'], ul, span > span").first();
        
        if ((await chatInput.isVisible()) || (await chatList.isVisible())) {
          isLiveOnScreen = true;
        }
      } catch (e) {}

// 🛑 [CASE 1] 방송이 안 보일 때 (수정된 버전)
      if (!isLiveOnScreen) {
        if (loopCount % 10 === 0) {
          const currentUrl = page.url();
          console.log(`💤 [대기] 방송 찾는 중... (현재주소: ${currentUrl})`);

          // 1. 주소가 '/live/'가 아니라면? (프로필로 튕겨난 상태) -> 다시 라이브 주소로 이동!
          if (!currentUrl.includes("/live/")) {
            console.log("🚀 [재진입] 라이브 주소로 다시 이동합니다!");
            await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
          } 
          // 2. 주소는 맞는데 화면이 안 뜬다면? -> 새로고침
          else if (loopCount % 60 === 0) {
             console.log("🔄 [새로고침] 화면을 갱신합니다.");
             await page.reload();
          }
          
          // (선택사항) 버튼 클릭 시도는 그대로 유지
          try {
             const playButton = page.getByRole("button", { name: /Play|Watch Live|방송 보기/i });
             if (await playButton.isVisible()) await playButton.click();
          } catch(e) {}
        }
        
        await page.waitForTimeout(1000);
        loopCount++;
        continue;
      }

      // 🚦 [CASE 2] 방송 발견! (자동 시작 로직)
      if (isLiveOnScreen && botStatus === "STOPPED") {
        console.log("✨ [자동감지] 방송이 확인되었습니다! 봇 상태를 RUNNING으로 변경합니다.");
        await supabase.from("profiles").update({ bot_status: "RUNNING" }).eq("instagram_id", shopProfile.instagram_id);
        await page.waitForTimeout(1000);
        continue;
      }

      // 봇이 꺼져있으면 대기
      if (botStatus !== "RUNNING") {
        await page.waitForTimeout(1000);
        continue;
      }

      // 🏃‍♂️ [CASE 3] 채팅 수집 (원래 잘 되던 그 로직)
      const chatElements = await page.locator("span > span, div[role='log'] span").all();

// 🔥 [추가] 채팅을 못 찾으면 사진을 찍어서 보고해라!
      if (chatElements.length === 0 && loopCount % 50 === 0) {
         console.log("📸 채팅을 못 찾는 중... 화면을 찍습니다. (debug_live.png)");
         await page.screenshot({ path: 'debug_live.png' });
      }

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

          if (msg.includes("1") || msg.includes("2") || msg.includes("저요") || msg.includes("구매")) {
            console.log(`   🔥 [주문 감지!] 처리 시작...`);
            const registeredSlotId = await auctionService.processCandidate(user, msg, currentActiveSlots);

            if (registeredSlotId) {
              await page.waitForTimeout(500);
              const targetSlot = currentActiveSlots.find((s) => s.id === registeredSlotId);
              if (targetSlot) {
                await auctionService.processWinners([targetSlot], context);
              }
            }
          }
          processedChats.add(uniqueKey);
        }
      }

      if (processedChats.size > 2000) processedChats.clear();
      await page.waitForTimeout(100);
      loopCount++;

    } catch (e) {
      console.error("⚠️ 루프 에러 (잠시 대기 후 재시도):", e);
      await page.waitForTimeout(3000);
    }
  }
}

run();
