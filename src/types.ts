// DB 테이블 구조를 미리 정의합니다.

/** profiles 테이블 (다중 유저) */
export interface Profile {
  id: string;
  email?: string;
  shop_name?: string;
  instagram_id?: string;
  bank_name?: string;
  bank_account?: string;
  account_holder?: string;
  bot_status?: "RUNNING" | "STOPPED";
  created_at?: string;
  instagram_session?: InstagramSession | null;
}

/** Playwright storageState 형식 - DB instagram_session 컬럼에 저장 */
export interface InstagramSession {
  cookies: Array<{
    name: string;
    value: string;
    domain?: string;
    path?: string;
    expires?: number;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: "Strict" | "Lax" | "None";
  }>;
  origins: Array<{
    origin: string;
    localStorage: Array<{ name: string; value: string }>;
  }>;
}

export interface ProductSlot {
  id: number;
  slot_number: number;
  name: string;
  price: number;
  stock_qty: number;
  status: "active" | "sold_out" | "paused";
}

export interface Candidate {
  slot_id: number;
  username: string;
  message: string;
  is_valid: boolean;
  detected_at?: string;
}

export interface WinningBid {
  id: number;
  slot_id: number;
  username: string;
  final_price: number;
  payment_status: string;
  dm_sent: boolean;
}

export interface ChatMessage {
  user: string;
  msg: string;
}
