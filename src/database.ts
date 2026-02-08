import { createClient } from "@supabase/supabase-js";
import { CONFIG } from "./config";

export const supabase = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);
console.log("✅ Supabase 연결 객체 생성 완료");
