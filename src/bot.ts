import { chromium } from "playwright";
import { CONFIG } from "./config";
import * as auctionService from "./services/auctionService";
import * as browserService from "./services/browserService";
import { parseSessionForPlaywright } from "./utils/sessionUtils";
import { supabase } from "./database";
import type { Profile } from "./types";

/** 프로필별 처리된 채팅 키 (중복 방지) */
const processedChatsByProfile = new Map<string, Set<string>>();

function getProcessedSet(profileId: string): Set<string> {
  let set = processedChatsByProfile.get(profileId);
  if (!set) {
    set = new Set();
    processedChatsByProfile.set(profileId, set);
  }
  return set;
}

/** 단일 프로필을 TIME_SLICE_MS 동안 감시 */
async function processProfile(
  profile: Profile,
  timeSliceMs: number,
): Promise<void> {
  const { id, instagram_id, instagram_session } = profile;

  if (!instagram_id) {
    console.log(`   ⏭️ [${instagram_id || id}] instagram_id 없음, 스킵`);
    return;
  }

  const sessionState = parseSessionForPlaywright(instagram_session);
  if (!sessionState || sessionState.cookies.length === 0) {
    console.log(
      `   ⏭️ [${instagram_id}] instagram_session 없음 또는 비어있음. 웹 대시보드에서 인스타 연동 후 재시도.`,
    );
    return;
  }

  const targetUrl = `https://www.instagram.com/${instagram_id}/live/`;
  console.log(`   📡 [${instagram_id}] 감시 시작 (${timeSliceMs / 1000}초)`);

  // Docker/Linux 최적화: /dev/shm 부족 방지, 메모리 절약, 좀비 프로세스 방지
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--disable-dev-shm-usage",  // Docker /dev/shm 64MB 부족 방지
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-gpu",
      "--disable-software-rasterizer",
      "--disable-extensions",
      "--no-first-run",
      "--no-zygote",
    ],
    timeout: 30000,
  });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    storageState: sessionState,
  });
  const page = await context.newPage();

  const processedSet = getProcessedSet(id);
  const startTime = Date.now();

  try {
    await page.goto(targetUrl, { timeout: 60000 });
    await page.waitForTimeout(5000);

    try {
      const playButton = page.getByRole("button", {
        name: /Play|Watch Live|방송 보기|Live/i,
      });
      if (await playButton.isVisible()) {
        await playButton.click({ timeout: 5000 });
        await page.waitForTimeout(3000);
      }
    } catch (e) {}

    let loopCount = 0;

    while (Date.now() - startTime < timeSliceMs) {
      try {
        const currentProfile = await auctionService.getProfileById(id);
        const botStatus = currentProfile?.bot_status || "STOPPED";

        let isLiveOnScreen = false;
        try {
          const chatInput = page.locator("textarea, form").first();
          const chatList = page.locator("div[role='log'], ul, span > span").first();
          if (
            (await chatInput.isVisible()) ||
            (await chatList.isVisible())
          ) {
            isLiveOnScreen = true;
          }
        } catch (e) {}

        if (!isLiveOnScreen) {
          if (botStatus === "RUNNING") {
            await supabase.from("profiles").update({ bot_status: "STOPPED" }).eq("id", id);
            console.log(`   🔴 [${instagram_id}] 라이브 종료 감지. 비활성화`);
          }
          if (loopCount % 10 === 0) {
            const currentUrl = page.url();
            if (!currentUrl.includes("/live/")) {
              await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
            } else if (loopCount % 60 === 0) {
              await page.reload();
            }
            try {
              const playButton = page.getByRole("button", {
                name: /Play|Watch Live|방송 보기/i,
              });
              if (await playButton.isVisible()) await playButton.click();
            } catch (e) {}
          }
          await page.waitForTimeout(1000);
          loopCount++;
          continue;
        }

        if (isLiveOnScreen && botStatus === "STOPPED") {
          await supabase
            .from("profiles")
            .update({ bot_status: "RUNNING" })
            .eq("id", id);
          console.log(`   🟢 [${instagram_id}] 라이브 감지! 자동 활성화`);
          await page.waitForTimeout(1000);
          continue;
        }

        if (botStatus !== "RUNNING") {
          await page.waitForTimeout(1000);
          continue;
        }

        const chatElements = await page.locator(
          "span > span, div[role='log'] span",
        ).all();

        const currentActiveSlots = await auctionService.getActiveSlots(id);
        const recentChats = chatElements.slice(-30);

        for (const el of recentChats) {
          const chatData = await browserService.parseChatElement(el);
          if (!chatData) continue;

          const { user, msg } = chatData;
          const uniqueKey = `${user}:${msg}`;

          if (!processedSet.has(uniqueKey)) {
            const timeStr = browserService.getKoreaTime();
            console.log(`[${timeStr}] [${instagram_id}] 👂 ${user}: ${msg}`);
            auctionService.saveChatLog(user, msg);

            if (
              msg.includes("1") ||
              msg.includes("2") ||
              msg.includes("저요") ||
              msg.includes("구매")
            ) {
              console.log(`   🔥 [주문 감지!] 처리 시작...`);
              const registeredSlotId = await auctionService.processCandidate(
                user,
                msg,
                currentActiveSlots,
              );

              if (registeredSlotId) {
                await page.waitForTimeout(500);
                const targetSlot = currentActiveSlots.find(
                  (s) => s.id === registeredSlotId,
                );
                if (targetSlot) {
                  await auctionService.processWinners([targetSlot], context);
                }
              }
            }
            processedSet.add(uniqueKey);
          }
        }

        if (processedSet.size > 2000) processedSet.clear();
        await page.waitForTimeout(100);
        loopCount++;
      } catch (e) {
        console.error(`   ⚠️ [${instagram_id}] 루프 에러:`, e);
        await page.waitForTimeout(3000);
      }
    }
  } catch (e) {
    console.error(`   ❌ [${instagram_id}] 초기 접속/처리 실패:`, e);
  } finally {
    try {
      await browser.close();
    } catch (e) {
      console.error(`   ⚠️ [${instagram_id}] 브라우저 종료 중 에러 (무시):`, e);
    }
    console.log(`   ✅ [${instagram_id}] 감시 종료`);
  }
}

/** 워커: 담당 프로필들을 순차적으로 감시 */
async function runWorker(
  workerId: number,
  profiles: Profile[],
  timeSliceMs: number,
): Promise<void> {
  if (profiles.length === 0) return;

  for (const profile of profiles) {
    await processProfile(profile, timeSliceMs);
  }
}

async function run() {
  console.log("🚀 Vintive 봇 (다중 유저 모드) 가동 시작!");

  const concurrency = CONFIG.BOT_CONCURRENCY;
  const timeSliceMs = CONFIG.PROFILE_TIME_SLICE_MS;

  console.log(
    `   설정: 동시 ${concurrency}워커, 프로필당 ${timeSliceMs / 1000}초`,
  );

  while (true) {
    const profiles = await auctionService.getMonitorableProfiles();

    if (profiles.length === 0) {
      console.log("💤 인스타 연동된 프로필 없음. 60초 후 재확인...");
      await new Promise((r) => setTimeout(r, 60000));
      continue;
    }

    console.log(`\n📋 ${profiles.length}명 감시 대상 (라이브 시 자동 활성화). 워커 배분 중...`);

    const workers: Profile[][] = Array.from(
      { length: concurrency },
      () => [],
    );
    profiles.forEach((p, i) => workers[i % concurrency].push(p));

    await Promise.all(
      workers.map((batch, i) =>
        batch.length > 0 ? runWorker(i, batch, timeSliceMs) : Promise.resolve(),
      ),
    );

    const gapMs = 5000;
    console.log(`\n⏳ ${gapMs / 1000}초 후 다음 사이클...\n`);
    await new Promise((r) => setTimeout(r, gapMs));
  }
}

// Docker/EC2: SIGTERM 시 정상 종료 (재시작 시 깔끔한 종료)
process.on("SIGTERM", () => {
  console.log("\n📴 SIGTERM 수신. 정상 종료합니다.");
  process.exit(0);
});
process.on("SIGINT", () => {
  console.log("\n📴 SIGINT 수신. 정상 종료합니다.");
  process.exit(0);
});

run();
