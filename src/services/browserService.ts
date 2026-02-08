import { Locator, BrowserContext } from "playwright";
import { ChatMessage } from "../types";

// 한국 시간(KST) 반환 함수
export function getKoreaTime(): string {
  // UTC+9 계산
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const kst = new Date(utc + 9 * 60 * 60 * 1000);
  return kst.toISOString().split("T")[1].split(".")[0];
}

// Playwright 요소에서 아이디와 메시지를 추출
// Return: { user, msg } or null
export async function parseChatElement(
  element: Locator,
): Promise<ChatMessage | null> {
  try {
    const user = (await element.innerText()).trim();
    if (!user) return null;

    // 부모 컨테이너에서 전체 텍스트 추출 (xpath 활용)
    const container = element.locator("xpath=../..");
    const fullText = (await container.innerText()).trim();

    // 필터링 (공지사항 등)
    if (fullText.includes("PINNED") || fullText.includes("고정됨")) return null;
    if (fullText.length > 100) return null;

    // 아이디 제거 후 메시지 추출
    const msg = fullText.replace(user, "").trim();
    if (!msg) return null;

    return { user, msg };
  } catch (e) {
    return null;
  }
}

// 👇 [추가됨] 인스타그램 DM 발송 함수
export async function sendInstagramDM(
  context: BrowserContext,
  username: string,
  message: string,
): Promise<boolean> {
  console.log(`   📨 [DM 시도] @${username} 님에게 메시지 전송 시작...`);
  const page = await context.newPage();

  try {
    // 1. DM 페이지 이동
    await page.goto("https://www.instagram.com/direct/new/", {
      timeout: 30000,
    });
    await page.waitForTimeout(3000);

    // 2. 팝업 닫기 (알림 설정 등)
    try {
      await page.getByText("Not Now").click({ timeout: 2000 });
    } catch (e) {}
    try {
      await page.getByText("나중에 하기").click({ timeout: 2000 });
    } catch (e) {}

    // 3. 받는 사람 검색
    try {
      // 'Search...' 또는 '검색...' 입력창 찾기
      const input = page.getByPlaceholder(/Search...|검색.../);
      await input.click();
      await input.fill(username);
      await page.waitForTimeout(3000); // 검색 결과 대기

      // 검색 결과에서 유저 선택 (Click)
      // role='button'이면서 텍스트에 유저네임이 포함된 요소 클릭
      await page
        .getByRole("button")
        .filter({ hasText: username })
        .first()
        .click({ timeout: 5000 });
      await page.waitForTimeout(1000);

      // 'Chat' 또는 '채팅' 버튼 클릭하여 대화방 진입
      try {
        await page
          .getByRole("button", { name: "Chat" })
          .click({ timeout: 3000 });
      } catch {
        await page
          .getByRole("button", { name: "채팅" })
          .click({ timeout: 3000 });
      }

      await page.waitForTimeout(3000); // 채팅방 로딩 대기
    } catch (e) {
      console.log(`   ⚠️ 유저 검색 실패: ${e}`);
      await page.close();
      return false;
    }

    // 4. 메시지 입력 및 전송
    try {
      const textbox = page.getByRole("textbox", {
        name: /Message...|메시지 입력.../,
      });
      await textbox.click();
      await textbox.fill(message);
      await page.waitForTimeout(1000);
      await textbox.press("Enter");

      console.log(`   ✅ [DM 전송 성공] @${username}: ${message}`);
      await page.waitForTimeout(2000);
      await page.close();
      return true;
    } catch (e) {
      console.log(`   ⚠️ 메시지 입력 실패: ${e}`);
      await page.close();
      return false;
    }
  } catch (e) {
    console.log(`   ❌ DM 발송 중 에러: ${e}`);
    await page.close();
    return false;
  }
}
