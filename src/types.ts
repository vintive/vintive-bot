// DB 테이블 구조를 미리 정의합니다.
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
