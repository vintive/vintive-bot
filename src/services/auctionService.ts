import { supabase } from "../database";
import { ProductSlot, Candidate, WinningBid } from "../types";
import { BrowserContext } from "playwright";
import * as browserService from "./browserService";

// [추가됨] 가게 설정(프로필)에서 인스타그램 아이디 가져오기
export async function getShopProfile() {
  // profiles 테이블에서 첫 번째 행을 가져옵니다.
  // (현재는 1인 사장님 체제이므로 가장 최근 수정된 1개를 가져오거나 특정 로직 적용)
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .limit(1)
    .single();

  if (error || !data) {
    console.error(
      "❌ 가게 설정을 찾을 수 없습니다. 관리자 페이지에서 '가게 설정'을 먼저 저장해주세요.",
    );
    return null;
  }
  return data;
}

// 활성 슬롯 조회
export async function getActiveSlots(): Promise<ProductSlot[]> {
  // [수정됨] payment_key(보안 링크용 UUID)도 같이 조회하도록 수정
  const { data, error } = await supabase
    .from("product_slots")
    .select("*, payment_key")
    .eq("status", "active");

  if (error || !data) return [];
  return data as ProductSlot[]; // 타입 단언 (PaymentKey 포함된 것으로 간주)
}

// 후보자 등록 (줄 서기) - 기존 로직 유지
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

// 채팅 로그 저장 - 기존 로직 유지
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
          // 💌 [수정됨] DM 발송 로직 활성화 & 보안 링크 적용
          // -------------------------------------------------------------

          // 1. 보안 키(payment_key) 확인 (없으면 에러 방지를 위해 id 사용하되 경고)
          const key = (slot as any).payment_key || slot.id;

          // 2. 링크 생성 (vintive-adminweb.vercel.app 으로 변경)
          const payLink = `https://vintive-adminweb.vercel.app/pay/${key}`;

          const dmMsg = `축하합니다! ${slot.slot_number}번 상품(${slot.name})에 당첨되셨습니다.\n가격: ${slot.price.toLocaleString()}원\n\n🔻 아래 링크에서 결제를 진행해주세요.\n${payLink}`;

          // 3. 실제 전송 시도 (주석 해제됨)
          const isSent = await browserService.sendInstagramDM(
            context,
            cand.username,
            dmMsg,
          );

          if (isSent) {
            // 전송 성공 시 DB 업데이트
            await supabase
              .from("winning_bids")
              .update({ dm_sent: true })
              .eq("id", newWinner.id);
            console.log(
              `   ✅ [DM 전송 완료] @${cand.username}에게 링크 전송함.`,
            );
          } else {
            console.log(`   ❌ [DM 전송 실패] @${cand.username}`);
          }
          // -------------------------------------------------------------

          remaining -= 1;
        }
      }
    } catch (e) {
      console.error(`Error processing slot ${slot.slot_number}:`, e);
    }
  }
}
