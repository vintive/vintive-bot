# Vintive Infrastructure & Architecture Documentation

## 1. Project Overview

- **서비스명:** 빈티브 (Vintive)
- **목표:** 빈티지 의류 판매자(인스타 라이브 셀러)를 위한 업무 자동화 SaaS.
- **핵심 기능:** 상품 관리, 주문서 자동 생성, 인스타그램 DM 자동 발송(봇), 라이브 방송 관리.

## 2. System Architecture (Hybrid)

이 프로젝트는 **웹 대시보드**와 **자동화 봇**이 서로 다른 곳에서 돌아가는 하이브리드 구조임.

### A. Web Dashboard (관리자 페이지)

- **Repository:** `vintive_adminweb`
- **Role:** 사장님들이 회원가입하고, 인스타 계정을 연동하고, 상품을 등록하는 화면.
- **Deployment:** **Vercel** (Serverless)
- **URL:** (Vercel 배포 주소)

### B. Bot Worker (자동화 일꾼)

- **Repository:** `vintive_saas` (Node.js + TypeScript 기반 봇 Worker)
- **Role:** 24시간 실행되며 라이브 방송을 감지하고 DM을 발송함. (화면 없음)
- **Deployment:** **AWS EC2** (Docker Container, t3.small 권장)
- **Tech:** Playwright (Headless Browser)
- **다중 유저:** `bot_status=RUNNING`인 모든 프로필을 워커 풀로 순회 (동시 3~5명)

### vintive_saas 프로젝트 구조

```
vintive_saas/
├── src/
│   ├── bot.ts                 # 메인 진입점 (워커 풀, 다중 프로필 감시)
│   ├── config.ts              # 환경변수 로딩
│   ├── database.ts            # Supabase 클라이언트
│   ├── types.ts               # 타입 정의 (Profile, InstagramSession 등)
│   ├── utils/
│   │   └── sessionUtils.ts    # 세션 읽기/쓰기 (암호화 대비 분리)
│   └── services/
│       ├── auctionService.ts  # DB 연동, 낙찰/당첨 처리
│       └── browserService.ts  # Playwright 인스타 DM 발송
├── docs/
│   ├── migrations/             # DB 마이그레이션 (001_add_instagram_session.sql 등)
│   └── schema.sql
├── scripts/
│   └── migrate-auth-to-db.ts  # auth.json → DB 마이그레이션 유틸
├── dockerfile
├── package.json
└── tsconfig.json
```

### 인증: 쿠키의 DB화

- **profiles.instagram_session (JSONB):** Playwright storageState 형식(cookies, origins) 저장
- **동적 주입:** 봇은 로컬 파일 대신 DB에서 세션을 읽어 메모리에서 Playwright에 주입
- **세션 유틸리티:** `sessionUtils.ts`에서 읽기/쓰기 분리 → 추후 암호화 로직 추가 용이
- **웹 대시보드 연동:** adminweb에서 인스타 연동 시 `instagram_session`을 DB에 저장, 봇이 즉시 사용
- **기존 auth.json 마이그레이션:** `npx ts-node scripts/migrate-auth-to-db.ts <profile_id>` 실행 후 DB에 반영

## 3. Tech Stack details

### 공통

- **Database:** Supabase (PostgreSQL) — 웹과 봇이 공통으로 사용.

### vintive_adminweb (웹 대시보드)

- **Framework:** Next.js (App Router)
- **Auth:** Supabase Auth
- **File Storage:** Supabase Storage (이미지 저장용)

### vintive_saas (봇)

- **Language:** TypeScript
- **Runtime:** Node.js
- **Headless Browser:** Playwright
- **Database Client:** @supabase/supabase-js (DB 쿼리만 사용, Auth/Storage 미사용)

## 4. Infrastructure Configuration (AWS EC2 for Bot)

### Compute (Server)

- **Service:** AWS EC2 (t3.small 권장, t2.micro는 메모리 부족 가능)
- **OS:** Ubuntu
- **Current Status:**
  - 봇(`vintive_saas`)이 24시간 꺼지지 않고 돌아가야 함.
  - **Docker**를 사용하여 환경(브라우저 등)을 고정하고 배포할 예정.
  - **외부 접속(Inbound) 필요 없음:** 봇이 혼자 작동하므로 Nginx나 80번 포트 설정 불필요. (SSH 22번만 있으면 됨)
  - **배포 가이드:** `docs/DEPLOY_EC2.md` 참고

## 5. Key Environment Variables

### vintive_saas (봇) 전용

- `SUPABASE_URL` — Supabase 프로젝트 URL
- `SUPABASE_KEY` — Supabase Service Role Key
- `ADMINWEB_BASE_URL` — 결제 링크 베이스 URL (기본: `https://vintive-adminweb.vercel.app`)
- `BOT_CONCURRENCY` — 동시 감시 워커 수 (기본: 3)
- `PROFILE_TIME_SLICE_MS` — 프로필당 감시 시간 ms (기본: 90000)
- (인스타 로그인 세션은 DB `profiles.instagram_session`에 저장)

**하이브리드 모드 (기본):** 스카웃(15초 간격)으로 라이브 여부만 빠르게 체크 → 라이브 감지 시 해당 프로필만 전용 모니터 실행. **최대 지연 ~15초.**  
**레거시 90초 회전:** `HYBRID_MODE=false` 시 사용. 프로필당 90초씩 순환.

### vintive_adminweb (웹) 전용

- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- (인스타 연동 시 `profiles.instagram_session`에 저장)
