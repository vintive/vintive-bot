/**
 * 셀러의 방송 감시 시간대 (한국 시간 기준, 요일별).
 * 저장 형식: [{ "days": [1,2,3,4,5], "start": "20:00", "end": "24:00" }]  (days: 0=일 ~ 6=토)
 * end가 start보다 작거나 같으면 자정을 넘기는 시간대로 본다. (예: 22:00~02:00)
 */
export type ScheduleWindow = { days: number[]; start: string; end: string };

const KST_OFFSET_MS = 9 * 3600_000;
const TIME_RE = /^\d{1,2}:\d{2}$/;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** DB에서 읽은 값을 검증해 쓸 수 있는 시간대만 남긴다. */
export function parseSchedule(raw: unknown): ScheduleWindow[] {
  if (!Array.isArray(raw)) return [];
  const out: ScheduleWindow[] = [];
  for (const w of raw) {
    if (
      w &&
      Array.isArray(w.days) &&
      w.days.every((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6) &&
      typeof w.start === "string" && TIME_RE.test(w.start) &&
      typeof w.end === "string" && TIME_RE.test(w.end)
    ) {
      out.push({ days: w.days, start: w.start, end: w.end });
    }
  }
  return out;
}

export function isWithinSchedule(windows: ScheduleWindow[], nowMs: number): boolean {
  const kst = new Date(nowMs + KST_OFFSET_MS);
  const day = kst.getUTCDay();
  const prevDay = (day + 6) % 7;
  const minutes = kst.getUTCHours() * 60 + kst.getUTCMinutes();

  return windows.some((w) => {
    const start = toMinutes(w.start);
    const end = toMinutes(w.end);
    if (start < end) {
      return w.days.includes(day) && minutes >= start && minutes < end;
    }
    return (
      (w.days.includes(day) && minutes >= start) ||
      (w.days.includes(prevDay) && minutes < end)
    );
  });
}
