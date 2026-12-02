import { supabase } from "../database";
import { ProductSlot, Candidate, WinningBid, Profile } from "../types";
import { BrowserContext } from "playwright";
import * as browserService from "./browserService";
import { CONFIG } from "../config";
import { findOrderedSlot } from "./orderParser";

/** bot_status=RUNNING이고 instagram_id가 있는 모든 프로필 조회 (instagram_session 포함) */
export async function getRunningProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("bot_status", "RUNNING")
    .not("instagram_id", "is", null);

  if (error) {
    console.error("[DB] RUNNING 프로필 조회 실패:", error.message);
    return [];
  }

  return (data || []) as Profile[];
}

/**
 * 인스타 연동된 모든 프로필 조회 (자동 감지용)
 * instagram_id + instagram_session 있으면 주기적으로 라이브 여부 확인
 * 라이브 감지 시 bot_status를 RUNNING으로 전환
 */
export async function getMonitorableProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .not("instagram_id", "is", null)
    .not("instagram_session", "is", null)
    // OAuth 연동 셀러는 공식 API 폴러(poller.ts)가 처리하므로 봇 감시에서 제외
    .is("instagram_access_token", null);

  if (error) {
    console.error("[DB] 감시 대상 프로필 조회 실패:", error.message);
    return [];
  }

  const profiles = (data || []) as Profile[];
  return profiles.filter(
    (p) => p.instagram_session && Array.isArray((p.instagram_session as any)?.cookies) && (p.instagram_session as any).cookies.length > 0,
  );
}

/** 단일 프로필 조회 (상태 갱신용) */
export async function getProfileById(profileId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", profileId)
    .single();

  if (error || !data) return null;
  return data as Profile;
}

/** owner_id 기준 active 슬롯만 조회 (다중 유저 버그 방지) */
export async function getActiveSlots(ownerId: string): Promise<ProductSlot[]> {
  const { data, error } = await supabase
    .from("product_slots")
    .select("*, payment_key")
    .eq("owner_id", ownerId)
    .eq("status", "active");

  if (error || !data) return [];

  const uniqueSlots = new Map();
  data.forEach((slot: any) => {
    uniqueSlots.set(slot.slot_number, slot);
  });
  return Array.from(uniqueSlots.values()) as ProductSlot[];
}

// 후보자 등록
export async function processCandidate(
  username: string,
  message: string,
  activeSlots: ProductSlot[],
): Promise<number | null> {
  if (!activeSlots.length) return null;

  const slot = findOrderedSlot(message, activeSlots);
  if (!slot) return null;
  const targetNum = String(slot.slot_number);

  try {
    const { error } = await supabase.from("candidates").insert({
      slot_id: slot.id,
      username: username,
      message: message,
      is_valid: true,
    });

    if (error) {
      console.log(`   ❌ [DEBUG] 후보 INSERT 실패: ${error.message}`);
      return null;
    }

    console.log(
      `   🙋 [후보 등록 완료] ${username} -> ${targetNum}번 줄 서기 성공!`,
    );
    return slot.id;
  } catch (e) {
    console.log(`   ❌ [DEBUG] 예외 발생:`, e);
    return null;
  }
}

export async function saveChatLog(username: string, message: string) {
  try {
    await supabase.from("raw_chat_logs").insert({ username, message });
  } catch (e) {}
}

// 🔥 [핵심] 심사 및 낙찰 (created_at으로 통일됨)
export async function processWinners(
  activeSlots: ProductSlot[],
  context: BrowserContext,
) {
  const baseUrl = CONFIG.ADMINWEB_BASE_URL;

  for (const slot of activeSlots) {
    console.log(
      `   🔍 [DEBUG] 심사 시작: ${slot.slot_number}번 상품 (ID: ${slot.id})`,
    );

    try {
      // 1. 후보자 조회
      const { data: candidatesRaw, error: candError } = await supabase
        .from("candidates")
        .select("*")
        .eq("slot_id", slot.id)
        .eq("is_valid", true)
        .order("created_at", { ascending: true });

      if (candError) {
        console.error(`      ❌ [DEBUG] 후보 조회 에러:`, candError.message);
        continue;
      }

      const candidates = candidatesRaw || [];
      console.log(`      🧐 [DEBUG] 조회된 후보자 수: ${candidates.length}명`);

      if (candidates.length === 0) {
        console.log(`      ⚠️ [DEBUG] 후보자가 없어서 심사 종료.`);
        continue;
      }

      // 2. 당첨자 조회
      const { data: existingWinners } = await supabase
        .from("winning_bids")
        .select("username")
        .eq("slot_id", slot.id);

      const winnerNames = existingWinners?.map((w) => w.username) || [];
      const currentStock = slot.stock_qty - winnerNames.length;

      console.log(
        `      📊 [DEBUG] 재고: ${slot.stock_qty} | 기당첨: ${winnerNames.length} | 남은재고: ${currentStock}`,
      );

      if (currentStock <= 0) {
        console.log(`      🚫 [DEBUG] 재고 부족으로 패스.`);
        continue;
      }

      // 3. 심사 루프
      for (const cand of candidates) {
        console.log(`      👀 [DEBUG] 심사 중: @${cand.username}`);

        if (winnerNames.includes(cand.username)) {
          console.log(`         -> 이미 당첨된 유저입니다.`);
          continue;
        }

        console.log(`      🚨 [당첨 감지!] 조건 만족! 낙찰 진행합니다.`);

        const { data: newWinner, error } = await supabase
          .from("winning_bids")
          .insert({
            slot_id: slot.id,
            username: cand.username,
            final_price: slot.price,
            payment_status: "pending",
            dm_sent: false,
          })
          .select()
          .single();

        if (error) {
          console.error(`         ❌ [DEBUG] 낙찰 DB 에러:`, error.message);
          continue;
        }

        console.log(`      🏆 [최종 확정] DB 저장 완료! DM 발송 시작...`);

        const key = (slot as any).payment_key || slot.id;
        const payLink = `${baseUrl}/pay/${key}`;
        const dmMsg = `구매 감사합니다.
         
- 상품명: ${slot.slot_number}번 상품(${slot.name}) 구매하신 상품이 맞는지 다시 한번 확인해주세요!
- 가격: ${slot.price.toLocaleString()}원
        
⚠️ [필독] 
15분 내에 입금하지 않으시면 자동으로 취소되고 다음 대기자에게 넘어갑니다.

🔻 아래 링크를 눌러 결제해주세요!
${payLink}`;

        const isSent = await browserService.sendInstagramDM(
          context,
          cand.username,
          dmMsg,
        );

        if (isSent) {
          await supabase
            .from("winning_bids")
            .update({ dm_sent: true })
            .eq("id", newWinner.id);
          console.log(`      ✅ [DM 전송 완료] 성공!`);
        } else {
          console.log(`      ❌ [DM 전송 실패]`);
        }

        break;
      }
    } catch (e) {
      console.error(`Error in slot ${slot.slot_number}:`, e);
    }
  }
}
