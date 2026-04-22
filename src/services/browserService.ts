import { Locator, BrowserContext } from "playwright";
import { ChatMessage } from "../types";

export function getKoreaTime(): string {
  return new Date().toLocaleTimeString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** 채팅이 아닌 UI 텍스트 패턴 (스토리, close friends 등) */
const NON_CHAT_PATTERNS = [
  /close friends/i,
  /see everyday moments/i,
  /viewer|시청자/i,
  /pinned|고정됨/i,
  /live|라이브/i,
  /add a comment|댓글 달기/i,
  /message|메시지/i,
];

/** 인스타그램 username 형식: 영문, 숫자, 밑줄, 점 */
const USERNAME_REGEX = /^[a-zA-Z0-9._]{1,30}$/;

export async function parseChatElement(
  element: Locator,
): Promise<ChatMessage | null> {
  try {
    const user = (await element.innerText()).trim();
    if (!user || !USERNAME_REGEX.test(user)) return null;

    const container = element.locator("xpath=../..");
    const fullText = (await container.innerText()).trim();
    if (fullText.length > 150) return null;

    for (const pat of NON_CHAT_PATTERNS) {
      if (pat.test(fullText)) return null;
    }

    const msg = fullText.replace(user, "").trim();
    if (!msg || msg.length > 120) return null;

    return { user, msg };
  } catch (e) {
    return null;
  }
}

// 🔥 [최종 최적화] 로그 다이어트 & 안정성 강화 버전
export async function sendInstagramDM(
  context: BrowserContext,
  username: string,
  message: string,
): Promise<boolean> {
  // 1. 시작 로그 (필수)
  console.log(`   📨 [DM] @${username} 전송 시작...`);

  const page = await context.newPage();

  try {
    // 페이지 이동
    await page.goto("https://www.instagram.com/direct/new/", {
      timeout: 30000,
    });
    await page.waitForTimeout(3000);

    // 팝업 제거 (조용히 처리)
    try {
      const notNow = page.getByRole("button", {
        name: /Not Now|나중에 하기|Cancel|취소/i,
      });
      if (await notNow.isVisible()) await notNow.click();
    } catch (e) {}

    // 받는 사람 검색 (조용히 처리)
    try {
      const searchInput = page.locator('input[name="queryBox"]');
      if (await searchInput.isVisible()) {
        await searchInput.click();
        await searchInput.fill(username);
      } else {
        // 없으면 범용 input (로그 없이 바로 실행)
        const fallbackInput = page
          .locator(
            'input[placeholder*="Search"], input[placeholder*="검색"], input[placeholder*="받는 사람"]',
          )
          .first();
        await fallbackInput.fill(username);
      }
    } catch (e) {
      // 검색창 찾기 실패 시 에러 던짐
      throw new Error("검색창을 찾을 수 없습니다.");
    }

    await page.waitForTimeout(3000);

    // 검색 결과 클릭
    try {
      const userRow = page
        .locator(`div[role="button"]:has-text("${username}")`)
        .first();
      await userRow.click({ timeout: 5000 });
    } catch (e) {
      // 클릭 실패 시 탭 키 (로그 없이 실행)
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
    }

    // [Next] 버튼 클릭
    try {
      const nextBtn = page
        .locator(
          'div[role="button"]:has-text("Next"), div[role="button"]:has-text("다음"), div[role="button"]:has-text("Chat")',
        )
        .first();
      await nextBtn.click({ timeout: 3000 });
    } catch (e) {
      await page.keyboard.press("Enter");
    }

    await page.waitForTimeout(4000);

    // 메시지 입력 및 전송
    const messageBox = page
      .locator('div[contenteditable="true"][role="textbox"]')
      .first();

    if (await messageBox.isVisible()) {
      await messageBox.click();
      await page.waitForTimeout(500);
      await messageBox.fill(message);
      await page.waitForTimeout(500);
      await messageBox.press("Enter");

      // 2. 성공 로그 (깔끔하게 한 줄)
      console.log(`      ✅ 전송 완료`);
      await page.waitForTimeout(2000);
      await page.close();
      return true;
    } else {
      // 최후의 수단: 키보드 타이핑
      await page.keyboard.type(message);
      await page.keyboard.press("Enter");
      console.log(`      ✅ 전송 완료 (키보드)`);
      await page.waitForTimeout(2000);
      await page.close();
      return true;
    }
  } catch (e) {
    // 3. 실패 로그 (에러 내용은 봐야 하므로 남김)
    console.error(`      ❌ 실패: ${e}`);
    await page.close();
    return false;
  }
}
