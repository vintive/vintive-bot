/** 연속 실패 시 재시도 간격(백오프)과 로그·알림 시점을 정하는 순수 함수 모음. */

export const BACKOFF_BASE_MS = 15_000;
export const BACKOFF_MAX_MS = 30 * 60_000;
export const LOG_REPEAT_MS = 60 * 60_000; // 같은 에러는 이 간격으로만 다시 로그를 남긴다
export const ALERT_AFTER_MS = 30 * 60_000; // 이 시간 동안 계속 실패하면 메일을 보낸다

/** n번째 연속 실패 뒤 기다릴 시간: 15초, 30초, 1분, 2분 … 최대 30분. */
export function backoffDelayMs(failCount: number): number {
  const n = Math.max(1, failCount);
  return Math.min(BACKOFF_BASE_MS * 2 ** (n - 1), BACKOFF_MAX_MS);
}

/** 첫 실패, 에러 내용이 바뀐 경우, 마지막 로그 후 1시간이 지난 경우에만 로그를 남긴다. */
export function shouldLogFailure(
  failCount: number,
  message: string,
  lastLoggedMessage: string,
  lastLoggedAt: number,
  now: number,
): boolean {
  return failCount === 1 || message !== lastLoggedMessage || now - lastLoggedAt >= LOG_REPEAT_MS;
}

/** 실패가 30분 이상 이어졌고 아직 이번 장애로 알림을 보내지 않았을 때만 true. */
export function shouldSendAlert(failSince: number, alerted: boolean, now: number): boolean {
  return !alerted && failSince > 0 && now - failSince >= ALERT_AFTER_MS;
}
