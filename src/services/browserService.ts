import { Locator, Page } from "playwright";
import { ChatMessage } from "../types";

// 한국 시간 구하기
export function getKoreaTime(): string {
  // UTC+9 계산
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const kst = new Date(utc + 9 * 60 * 60 * 1000);
  return kst.toISOString().split("T")[1].split(".")[0];
}

// 채팅 파싱 로직
export async function parseChatElement(
  element: Locator,
): Promise<ChatMessage | null> {
  try {
    const user = (await element.innerText()).trim();
    if (!user) return null;

    // 부모 요소 찾기 (XPath 활용)
    const container = element.locator("xpath=../..");
    const fullText = (await container.innerText()).trim();

    // 필터링
    if (fullText.includes("PINNED") || fullText.includes("고정됨")) return null;
    if (fullText.length > 100) return null;

    const msg = fullText.replace(user, "").trim();
    if (!msg) return null;

    return { user, msg };
  } catch (e) {
    return null;
  }
}
