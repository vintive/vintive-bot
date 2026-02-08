import { supabase } from "../database";
import { ProductSlot, Candidate, WinningBid } from "../types";
import { BrowserContext } from "playwright";
import * as browserService from "./browserService"; // DM 발송을 위해 import

// 활성 슬롯 조회
export async function getActiveSlots(): Promise<ProductSlot[]> {
  const { data, error } = await supabase
    .from("product_slots")
    .select("*")
    .eq("status", "active");

  if (error || !data) return [];
  return data as ProductSlot[];
}

// 후보자 등록 (줄 서기)
export async function processCandidate(
  username: string,
  message: string,
  activeSlots: ProductSlot[],
) {
  if (!activeSlots.length) return;

  for (const slot of activeSlots) {
    const targetNum = String(slot.slot_number);

    if (message.includes(targetNum)) {
      try {
        await supabase.from("candidates").insert({
          slot_id: slot.id,
          username: username,
          message: message,
          is_valid: true,
        });
        console.log(`   🙋 [후보] ${username} -> ${targetNum}번 줄 서기 완료!`);
      } catch (e) {
        // 중복 에러 무시
      }
    }
  }
}

// 채팅 로그 저장
export async function saveChatLog(username: string, message: string) {
  try {
    await supabase.from("raw_chat_logs").insert({ username, message });
  } catch (e) {}
}

// 낙찰자 선정 및 재고 차감 (핵심 로직)
export async function processWinners(
  activeSlots: ProductSlot[],
  context: BrowserContext,
) {
  for (const slot of activeSlots) {
    try {
      // 1. 현재 낙찰자 수 조회
      const { data: winners } = await supabase
        .from("winning_bids")
        .select("*")
        .eq("slot_id", slot.id);

      const winnerList = (winners as WinningBid[]) || [];
      let remaining = slot.stock_qty - winnerList.length;

      // 품절 처리
      if (remaining <= 0) {
        if (slot.status !== "sold_out") {
          await supabase
            .from("product_slots")
            .update({ status: "sold_out" })
            .eq("id", slot.id);
          console.log(`   🚫 [품절] ${slot.slot_number}번 상품 마감!`);
        }
        continue;
      }

      // 2. 후보자 가져오기 (시간순 정렬)
      const { data: candidates } = await supabase
        .from("candidates")
        .select("*")
        .eq("slot_id", slot.id)
        .eq("is_valid", true)
        .order("detected_at", { ascending: true });

      if (!candidates) continue;

      for (const cand of candidates) {
        if (remaining <= 0) break;

        // 이미 당첨된 사람 제외
        const isAlreadyWon = winnerList.some(
          (w) => w.username === cand.username,
        );

        if (!isAlreadyWon) {
          // 낙찰 처리 (DB Insert)
          const { data: newWinner } = await supabase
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

          console.log(
            `   🏆 [낙찰!] @${cand.username} 님이 ${slot.slot_number}번 주인 확정!`,
          );

          // -------------------------------------------------------------
          // 💌 [DM 발송 로직] - 현재는 주석 처리되어 작동하지 않음
          // -------------------------------------------------------------
          /*
          const dmMsg = `축하합니다! ${slot.slot_number}번 상품(${slot.price}원)에 당첨되셨습니다. 결제 링크: vintive.co.kr/pay/${newWinner.id}`;
          
          // 실제 전송 시도
          const isSent = await browserService.sendInstagramDM(context, cand.username, dmMsg);

          if (isSent) {
            // 전송 성공 시 DB 업데이트
            await supabase.from('winning_bids').update({ dm_sent: true }).eq('id', newWinner.id);
          }
          */
          console.log(
            `   🙊 [안전 모드] DM 발송 코드는 주석 처리되어 있습니다.`,
          );
          // -------------------------------------------------------------

          remaining -= 1;
        }
      }
    } catch (e) {
      console.error(`Error processing slot ${slot.slot_number}:`, e);
    }
  }
}
