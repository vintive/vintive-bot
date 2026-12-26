/**
 * 장애 알림 메일 (Resend HTTP API). 환경변수가 없으면 로그만 남기고 건너뛴다.
 *   RESEND_API_KEY   : Resend API 키
 *   ALERT_EMAIL_TO   : 받을 주소
 *   ALERT_EMAIL_FROM : (선택) 보내는 주소. 기본값은 Resend 테스트 주소(가입한 본인 메일로만 발송 가능)
 */
export async function sendAlertMail(subject: string, text: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.ALERT_EMAIL_TO;
  if (!key || !to) {
    console.warn("⚠️ [alert] RESEND_API_KEY / ALERT_EMAIL_TO가 없어 알림 메일을 보내지 못했습니다.");
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.ALERT_EMAIL_FROM || "Vintive Poller <onboarding@resend.dev>",
        to: [to],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`❌ [alert] 알림 메일 발송 실패: HTTP ${res.status}`);
    else console.log("📧 [alert] 장애 알림 메일을 보냈습니다.");
  } catch (e: any) {
    console.error(`❌ [alert] 알림 메일 발송 실패: ${e.message}`);
  }
}
