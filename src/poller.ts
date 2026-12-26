import { CONFIG } from "./config";
import { supabase } from "./database";
import { decryptToken } from "./services/tokenCrypto";
import { chunk, needsNextPage, pickLiveMedia, selectNewComments } from "./services/liveComments";
import { isWithinSchedule, parseSchedule, ScheduleWindow } from "./services/schedule";
import { backoffDelayMs, shouldLogFailure, shouldSendAlert } from "./services/failureTracker";
import { sendAlertMail } from "./services/alertMail";

/**
 * 공식 API 폴러: OAuth로 연동된 셀러의 라이브 댓글을 주기적으로 조회해
 * adminweb의 /api/instagram/ingest로 전달한다. (웹훅 live_comments는 개발 모드에서 오지 않아 대체)
 * Playwright를 쓰지 않는다.
 */

const GRAPH = "https://graph.facebook.com/v27.0";
const LIVE_MAX_AGE_MS = 6 * 3600_000;
const SELLER_REFRESH_MS = 60_000;
const LIVE_CHECK_MS = 30_000;
const IDLE_LIVE_CHECK_MS = 5 * 60_000; // 시간대 밖: 예정 밖 방송도 5분 안에는 감지
const RECENT_LIVE_MS = 30 * 60_000; // 라이브가 감지·활동한 뒤 빠른 감시를 유지하는 시간
const ACTIVE_POLL_MS = 4_000;
const IDLE_POLL_MS = 20_000;
const ACTIVE_WINDOW_MS = 120_000;
const TOKEN_ERROR_PAUSE_MS = 10 * 60_000;
const USAGE_WARN_PCT = 80;
const BACKOFF_MS = 5 * 60_000;

type Seller = {
  id: string;
  igId: string;
  token: string;
  username?: string;
  liveId: string | null;
  seen: Set<string>;
  nextLiveCheck: number;
  nextCommentPoll: number;
  lastCommentAt: number;
  liveSeenAt: number;
  pausedUntil: number;
  schedule: ScheduleWindow[];
  watchUntil: number;
  fast: boolean | null; // 마지막으로 로그에 남긴 감시 모드(빠름/느림)
  lastLiveCheckAt: number; // 마지막으로 live_media 조회에 성공한 시각
  lastError: string | null;
  failCount: number; // 연속 실패 횟수 (성공하면 0)
  failSince: number; // 이번 연속 실패가 시작된 시각
  loggedMsg: string; // 마지막으로 로그에 남긴 에러 내용
  loggedAt: number;
  alerted: boolean; // 이번 장애로 알림 메일을 이미 보냈는지
  reportedAt: number;
  reportedKey: string;
  calls: number[]; // 최근 1시간 Graph API 호출 시각
  usage: { callCount: number; cpuTime: number; totalTime: number };
  ingestMs: number; // 최근 ingest 지연(이동 평균)
  summaryAt: number;
};

const sellers = new Map<string, Seller>();
let slowUntil = 0;
let lastSellerCount = -1;

type Usage = { callCount: number; cpuTime: number; totalTime: number };

/** x-business-use-case-usage / x-app-usage 헤더의 사용률(%)을 읽는다. */
function parseUsage(headers: Headers): Usage {
  const out: Usage = { callCount: 0, cpuTime: 0, totalTime: 0 };
  const take = (u: any) => {
    out.callCount = Math.max(out.callCount, u?.call_count ?? 0);
    out.cpuTime = Math.max(out.cpuTime, u?.total_cputime ?? 0);
    out.totalTime = Math.max(out.totalTime, u?.total_time ?? 0);
  };
  try {
    const app = headers.get("x-app-usage");
    if (app) take(JSON.parse(app));
    const biz = headers.get("x-business-use-case-usage");
    if (biz) {
      for (const list of Object.values(JSON.parse(biz)) as any[]) {
        for (const u of list) take(u);
      }
    }
  } catch {
    // 사용량 헤더 파싱 실패는 무시
  }
  return out;
}

class GraphError extends Error {
  constructor(message: string, public code?: number) {
    super(message);
  }
}

async function graphFetch(url: string, s?: Seller) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (s) {
    const now = Date.now();
    s.calls.push(now);
    s.calls = s.calls.filter((t) => now - t < 3600_000);
    s.usage = parseUsage(res.headers);
  }
  const pct = Math.max(...Object.values(parseUsage(res.headers)));
  if (pct >= USAGE_WARN_PCT) {
    slowUntil = Date.now() + BACKOFF_MS;
    console.warn(`⚠️ [레이트리밋] 사용량 ${pct}% → 5분간 조회 간격을 늘립니다.`);
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new GraphError(data?.error?.message || `HTTP ${res.status}`, data?.error?.code);
  }
  return data;
}

async function graphGet(path: string, params: Record<string, string>, token: string, s?: Seller) {
  const q = new URLSearchParams({ ...params, access_token: token });
  return graphFetch(`${GRAPH}/${path}?${q.toString()}`, s);
}

async function fetchSellerRows() {
  const base = supabase
    .from("profiles")
    .select("id, instagram_user_id, instagram_access_token, live_schedule, watch_until")
    .not("instagram_user_id", "is", null)
    .not("instagram_access_token", "is", null);
  const res = await base;
  if (!res.error) return res.data as any[];

  // 마이그레이션 007 적용 전에는 새 컬럼이 없어 조회가 실패하므로 기본 컬럼만으로 다시 시도한다.
  console.warn("[poller] 시간대 컬럼 조회 실패, 기본 컬럼으로 재시도:", res.error.message);
  const fallback = await supabase
    .from("profiles")
    .select("id, instagram_user_id, instagram_access_token")
    .not("instagram_user_id", "is", null)
    .not("instagram_access_token", "is", null);
  if (fallback.error) {
    console.error("[poller] 셀러 조회 실패:", fallback.error.message);
    return null;
  }
  return fallback.data as any[];
}

async function loadSellers() {
  const rows = await fetchSellerRows();
  if (!rows) return;
  const alive = new Set<string>();
  for (const p of rows) {
    alive.add(p.id);
    const schedule = parseSchedule(p.live_schedule);
    const watchUntil = p.watch_until ? Date.parse(p.watch_until) || 0 : 0;
    // 암호화된 토큰은 계정 ID를 AAD로 복호화한다. 실패하면 이 셀러만 건너뛴다.
    let token: string;
    try {
      token = decryptToken(p.instagram_access_token, p.instagram_user_id);
    } catch (e: any) {
      console.error(`❌ [poller] 토큰 복호화 실패(키·데이터 확인 필요): ${e.message}`);
      alive.delete(p.id);
      continue;
    }
    const cur = sellers.get(p.id);
    if (cur) {
      cur.igId = p.instagram_user_id;
      cur.token = token;
      // 설정이 바뀌면(예: "지금 방송 시작") 바로 라이브 여부를 다시 확인한다.
      if (watchUntil !== cur.watchUntil || JSON.stringify(schedule) !== JSON.stringify(cur.schedule)) {
        cur.nextLiveCheck = 0;
      }
      cur.schedule = schedule;
      cur.watchUntil = watchUntil;
    } else {
      sellers.set(p.id, {
        id: p.id,
        igId: p.instagram_user_id,
        token,
        liveId: null,
        seen: new Set(),
        nextLiveCheck: 0,
        nextCommentPoll: 0,
        lastCommentAt: 0,
        liveSeenAt: 0,
        pausedUntil: 0,
        schedule,
        watchUntil,
        fast: null,
        lastLiveCheckAt: 0,
        lastError: null,
        failCount: 0,
        failSince: 0,
        loggedMsg: "",
        loggedAt: 0,
        alerted: false,
        reportedAt: 0,
        reportedKey: "",
        calls: [],
        usage: { callCount: 0, cpuTime: 0, totalTime: 0 },
        ingestMs: 0,
        summaryAt: Date.now(),
      });
    }
  }
  for (const id of sellers.keys()) if (!alive.has(id)) sellers.delete(id);
  if (sellers.size !== lastSellerCount) {
    console.log(`👥 [poller] 감시 대상 셀러 ${sellers.size}명`);
    lastSellerCount = sellers.size;
  }
}

let statusWarned = false;

/**
 * 관리자 화면에 보여줄 감시 상태를 profiles.watch_state에 기록한다.
 * 값이 바뀌었거나 마지막 기록 후 60초가 지났을 때만 쓴다. (마이그레이션 008 적용 전에는 한 번만 경고)
 */
async function reportStatus(s: Seller, now: number) {
  const iso = (t: number) => (t ? new Date(t).toISOString() : null);
  const core = {
    mode: s.fast === null ? null : s.fast ? "fast" : "slow",
    liveId: s.liveId,
    liveSeenAt: iso(s.liveSeenAt),
    lastCommentAt: iso(s.lastCommentAt),
    lastCheckAt: iso(s.lastLiveCheckAt),
    error: s.lastError,
  };
  // 사용량 같은 계속 바뀌는 값은 변경 감지(key)에서 빼고, 60초마다 기록할 때만 함께 저장한다.
  const key = JSON.stringify(core);
  if (key === s.reportedKey && now - s.reportedAt < 60_000) return;
  const metrics = {
    usage: s.usage,
    calls1h: Math.round(s.calls.length / 10) * 10,
    ingestMs: s.ingestMs || null,
  };

  const { error } = await supabase
    .from("profiles")
    .update({ watch_state: { ...core, ...metrics, heartbeatAt: new Date(now).toISOString() } })
    .eq("id", s.id);
  s.reportedAt = now;
  s.reportedKey = key;
  if (error && !statusWarned) {
    statusWarned = true;
    console.warn("[poller] 감시 상태 기록 실패(마이그레이션 008 적용 전일 수 있음):", error.message);
  }
}

async function ingest(s: Seller, c: { id: string; username: string; text: string }) {
  const started = Date.now();
  const base = process.env.INGEST_BASE_URL || CONFIG.ADMINWEB_BASE_URL;
  const res = await fetch(`${base}/api/instagram/ingest`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.INGEST_SECRET}`,
    },
    body: JSON.stringify({
      igUserId: s.igId,
      commentId: c.id,
      username: c.username,
      text: c.text,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`ingest HTTP ${res.status}`);
  const ms = Date.now() - started;
  s.ingestMs = s.ingestMs ? Math.round(s.ingestMs * 0.8 + ms * 0.2) : ms;
}

const BATCH_SIZE = 100;

/** 같은 셀러의 새 댓글을 오래된 순서대로 묶어 배치 ingest로 보낸다. 처리된 댓글 ID 목록을 돌려준다. */
async function ingestBatch(
  s: Seller,
  comments: Array<{ id: string; username: string; text: string }>,
): Promise<string[]> {
  const started = Date.now();
  const base = process.env.INGEST_BASE_URL || CONFIG.ADMINWEB_BASE_URL;
  const done: string[] = [];

  for (const part of chunk(comments, BATCH_SIZE)) {
    const res = await fetch(`${base}/api/instagram/ingest-batch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.INGEST_SECRET}`,
      },
      body: JSON.stringify({
        igUserId: s.igId,
        comments: part.map((c) => ({ commentId: c.id, username: c.username, text: c.text })),
      }),
      signal: AbortSignal.timeout(65_000),
    });
    if (res.status === 404) {
      // 웹이 아직 배치 API를 배포하기 전이면 단건 ingest로 처리한다.
      for (const c of part) {
        await ingest(s, c);
        done.push(c.id);
      }
      continue;
    }
    if (!res.ok) throw new Error(`ingest-batch HTTP ${res.status}`);
    const data: any = await res.json();
    for (const r of data.results ?? []) if (r.ok) done.push(r.commentId);
  }

  const ms = Date.now() - started;
  s.ingestMs = s.ingestMs ? Math.round(s.ingestMs * 0.8 + ms * 0.2) : ms;
  return done;
}

async function tick(s: Seller, now: number) {
  if (now < s.pausedUntil) {
    await reportStatus(s, now); // 일시 중지 중에도 폴러가 살아 있음을 알린다
    return;
  }
  const slow = now < slowUntil ? 3 : 1;

  try {
    if (!s.username) {
      s.username = (await graphGet(s.igId, { fields: "username" }, s.token, s)).username;
    }

    // 빠른 감시: 방송 시간대 안, "지금 방송 시작"으로 켠 동안, 또는 라이브가 감지·활동한 직후
    const closeMode = () =>
      isWithinSchedule(s.schedule, now) ||
      now < s.watchUntil ||
      (s.liveId !== null &&
        now - Math.max(s.lastCommentAt, s.liveSeenAt) < RECENT_LIVE_MS);

    const checkedLive = now >= s.nextLiveCheck;
    if (checkedLive) {
      const live = await graphGet(
        `${s.igId}/live_media`,
        { fields: "id,timestamp" },
        s.token,
        s,
      );
      const liveId = pickLiveMedia(live.data ?? [], now, LIVE_MAX_AGE_MS);
      if (liveId !== s.liveId) {
        console.log(`📡 [${s.username}] 라이브 대상 변경: ${s.liveId} → ${liveId}`);
        s.liveId = liveId;
        s.liveSeenAt = now;
      }
      const fast = closeMode();
      if (fast !== s.fast) {
        console.log(
          `⏱️ [${s.username}] 감시 모드: ${fast ? "빠름(30초)" : "느림(5분)"}`,
        );
        s.fast = fast;
      }
      s.lastLiveCheckAt = now;
      s.nextLiveCheck = now + (fast ? LIVE_CHECK_MS : IDLE_LIVE_CHECK_MS) * slow;
      // 느린 감시 중에도 확인 때마다 댓글을 한 번 읽어, 댓글이 있으면(=방송 중) 빠른 감시로 전환한다.
      s.nextCommentPoll = 0;
    }

    if (s.liveId && (checkedLive || closeMode()) && now >= s.nextCommentPoll) {
      let res = await graphGet(
        `${s.liveId}/comments`,
        { fields: "id,text,username,timestamp", limit: "50" },
        s.token,
        s,
      );
      const comments: any[] = [...(res.data ?? [])];
      // 한 번에 50개보다 많이 몰렸으면(전부 새 댓글) 다음 페이지를 이어서 읽는다. (최대 5쪽)
      for (let page = 1; page < 5 && res.paging?.next && needsNextPage(res.data ?? [], s.seen); page++) {
        res = await graphFetch(res.paging.next, s);
        comments.push(...(res.data ?? []));
      }
      if (comments.length > 0) s.lastCommentAt = now;

      const fresh = selectNewComments(comments, s.seen, s.username);
      if (fresh.length > 0) {
        try {
          const done = await ingestBatch(s, fresh);
          for (const id of done) s.seen.add(id);
          console.log(
            `🙋 [${s.username}] 새 댓글 ${fresh.length}건 전달 (처리 ${done.length}건, ${s.ingestMs}ms)`,
          );
        } catch (e: any) {
          console.error(`❌ [${s.username}] ingest 실패(다음 주기에 재시도): ${e.message}`);
        }
      }
      if (s.seen.size > 5000) s.seen.clear();

      const active = now - s.lastCommentAt < ACTIVE_WINDOW_MS;
      s.nextCommentPoll = now + (active ? ACTIVE_POLL_MS : IDLE_POLL_MS) * slow;
    }
    s.lastError = null;
    if (s.failCount > 0) {
      console.log(`✅ [${s.username ?? s.igId}] 조회 복구 (연속 ${s.failCount}회 실패 후)`);
      s.failCount = 0;
      s.failSince = 0;
      s.alerted = false;
    }
  } catch (e: any) {
    s.lastError = String(e.message).slice(0, 80);
    const name = s.username ?? s.igId;
    const msg = String(e.message);
    const tokenInvalid = e instanceof GraphError && e.code === 190;
    s.failCount += 1;
    if (s.failCount === 1) s.failSince = now;
    const wait = tokenInvalid ? TOKEN_ERROR_PAUSE_MS : backoffDelayMs(s.failCount);
    s.pausedUntil = now + wait;
    if (shouldLogFailure(s.failCount, msg, s.loggedMsg, s.loggedAt, now)) {
      console.error(`❌ [${name}] 조회 실패(연속 ${s.failCount}회): ${msg} → ${Math.round(wait / 1000)}초 후 재시도`);
      if (tokenInvalid) console.error("   토큰이 유효하지 않아 건너뜁니다. 재연동이 필요합니다.");
      s.loggedMsg = msg;
      s.loggedAt = now;
    }
    if (shouldSendAlert(s.failSince, s.alerted, now)) {
      s.alerted = true;
      const mins = Math.round((now - s.failSince) / 60_000);
      void sendAlertMail(
        "[Vintive] 폴러 조회가 계속 실패하고 있습니다",
        `${name} 계정 조회가 ${mins}분째 실패 중입니다 (연속 ${s.failCount}회).\n마지막 에러: ${msg}\n\n서버 로그: sudo docker logs --tail 50 vintive-poller`,
      );
    }
  }
  if (now - s.summaryAt >= 3600_000) {
    console.log(
      `📈 [${s.username ?? s.igId}] 최근 1시간 API 호출 ${s.calls.length}회, 사용률 호출 ${s.usage.callCount}% / CPU ${s.usage.cpuTime}% / 시간 ${s.usage.totalTime}%, ingest 평균 ${s.ingestMs || "-"}ms`,
    );
    s.summaryAt = now;
  }
  await reportStatus(s, now);
}

async function main() {
  if (!process.env.INGEST_SECRET) {
    console.error("❌ INGEST_SECRET이 없습니다.");
    process.exit(1);
  }
  console.log("🚀 Vintive 라이브 댓글 폴러 시작 (공식 API)");
  let nextRefresh = 0;
  for (;;) {
    const now = Date.now();
    if (now >= nextRefresh) {
      await loadSellers();
      nextRefresh = now + SELLER_REFRESH_MS;
    }
    for (const s of sellers.values()) await tick(s, Date.now());
    await new Promise((r) => setTimeout(r, 1000));
  }
}

main().catch((e) => {
  console.error("폴러 치명적 오류:", e);
  process.exit(1);
});
