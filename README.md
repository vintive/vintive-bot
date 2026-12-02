# Vintive — 라이브 댓글 폴러 (vintive-bot)

**인스타 라이브 셀러를 위한 주문 자동화 서비스** · 1인 기획·개발 · 2026.02 ~ 진행 중

손님이 라이브 댓글로 "1번 저요"라고 쓰면, 주문을 자동으로 잡아 당첨자를 기록하고 결제 링크를 DM으로 보내 셀러의 주문 관리까지 이어줍니다.

> Vintive는 저장소 두 개로 나뉩니다.
> - **vintive-bot (이 저장소):** 인스타그램 **공식 API**로 라이브 방송을 감지하고 댓글을 읽어 전달하는 **폴러**, 이전 방식(브라우저 자동화) 봇 코드
> - **[vintive-web](https://github.com/vintive/vintive-web):** 셀러용 관리자 웹, 결제 페이지, 인스타그램 계정 연동(OAuth), 낙찰·DM 처리 API

![셀러 대시보드](docs/images/dash_c.png)

## 서비스 흐름

```mermaid
flowchart LR
  A[셀러 라이브 방송<br/>상품마다 번호 지정] --> B[손님 댓글<br/>#quot;1번 저요#quot;]
  B --> C[폴러<br/>공식 API로 방송 감지·댓글 조회]
  C --> D[vintive-web<br/>주문 판별·낙찰 확정]
  D --> E[결제 안내 DM<br/>private reply로 결제 링크]
```

- **왜 만들었나:** 라이브 판매 셀러는 방송 후 댓글을 눈으로 대조해 주문을 정리합니다. 셀러 인터뷰(직접 3명, 지인을 통해 10여 곳)로 주문 누락 문제를 확인하고 만들었습니다.
- **실제 사용:** 이전 방식(브라우저 자동화) 봇으로 지인 셀러가 실제 판매 방송에서 2회 사용했습니다. 공식 API 방식은 시험 계정으로 전 과정을 확인했고, 실제 셀러 방송에서의 정확도 검증은 진행 예정입니다.
- **Tech:** TypeScript, Node.js, Supabase(PostgreSQL), Instagram Graph API, AWS EC2, Docker, node:test (이전 방식: Playwright, 관리자 웹은 Next.js)

## 동작 방식

1. **방송 감지:** 셀러마다 `live_media`로 라이브 시작을 확인합니다. 셀러가 정한 **방송 시간대(요일별)** 에는 30초, 그 밖에는 5분마다 확인하고, "지금 방송 시작"을 누르면 일정 시간 빠르게 감시합니다.
2. **댓글 조회:** 방송 중에는 4~20초마다 라이브 댓글을 조회해 새 댓글(댓글 ID 기준)만 vintive-web의 `ingest` API로 보냅니다. 숫자가 없는 댓글과 셀러 본인 댓글은 거르고, API 사용량이 80%를 넘으면 조회 간격을 늘립니다.
3. **낙찰·DM:** vintive-web이 주문을 판별하고 DB 함수로 낙찰을 확정한 뒤 private reply로 결제 링크를 보냅니다.
4. **상태 기록:** 감시 모드·마지막 라이브/댓글 감지 시각·하트비트를 DB에 남겨 관리자 화면에서 볼 수 있게 합니다.

## 화면

| 대시보드 | 주문 관리 |
|---|---|
| ![셀러 대시보드](docs/images/dash_c.png) | ![주문 관리](docs/images/orders_b.png) |

## 문제 해결 기록

### 1. 주문 판별 오판 — 재현 → 수정 → 회귀 테스트
- **AS-IS:** 댓글 속 숫자를 부분 문자열로 비교해 "10번"을 1번으로, 없는 번호 "21"을 1·2번으로, 가격 "저요1.0"을 1번으로 잘못 잡고, 3번 이상 상품은 놓쳤습니다. AI 코드 리뷰로 의심 지점을 찾고 실제 댓글 형태로 직접 재현했습니다.
- **TO-BE:** 숫자를 토큰 단위로 비교하고 소수점 숫자는 가격으로 보도록 바꿨습니다. 세 곳에 흩어져 있던 판별 로직을 한 함수로 모으고, 네 가지 사례를 포함한 테스트 7개를 추가해 오판을 **4건에서 0건**으로 줄였습니다. 이 규칙은 공식 API 방식의 vintive-web에도 그대로 옮겨 썼습니다. ([코드](src/services/orderParser.ts) · [테스트](tests/orderParser.test.ts) · [PR #2](https://github.com/vintive/vintive-bot/pull/2))

### 2. 구조 전환 — 브라우저 자동화에서 공식 API로
- **AS-IS:** 처음에는 모든 셀러 계정을 90초마다 돌며 확인했고, 이후 라이브 감지 워커와 방송 중인 계정 전용 모니터로 나눴습니다. 그런데 지인 셀러가 실제 라이브에서 2번 써보니, 브라우저 자동화 방식은 인스타 쪽 오류에 취약해 방송 중에 꺼지거나 멈췄고 계정 차단 위험도 있었습니다.
- **TO-BE:** 화면을 읽는 방식 대신 **인스타그램 공식 API**로 전환했습니다. 개발 모드에서는 라이브 댓글 웹훅(`live_comments`)이 오지 않는 것을 확인하고(일반 댓글 웹훅은 도착), **라이브 조회 → 댓글 조회 → private reply**로 대체해 세 단계가 모두 동작함을 시험으로 검증했습니다. 시험 계정으로 라이브 감지부터 낙찰·DM·결제 링크까지 프로덕션 경로에서 확인했습니다.

| | 이전 방식 | 현재 방식 |
|---|---|---|
| 라이브 감지·댓글 수집 | 서버의 브라우저가 화면을 읽음 | 폴러가 공식 API로 조회 |
| DM 발송 | 브라우저로 DM 화면 조작 | private reply API |
| 계정 위험 | 차단·체크포인트 위험 | 허용된 API만 사용 |
| 서버 부담 | 브라우저 상주(실사용 약 480MB, 상한 1.5GB, 이미지 2.3GB) | Node 프로세스 약 23MB, 이미지 225MB |

```mermaid
flowchart LR
  subgraph AS-IS
    A1[브라우저 자동화<br/>인스타 화면을 직접 읽음] --> A2[인스타 오류에 취약<br/>방송 중 꺼짐·멈춤]
  end
  subgraph TO-BE
    B1[공식 API<br/>방송 조회·댓글 조회] --> B2[주문 판별<br/>토큰 단위 파서] --> B3[낙찰 확정<br/>DB 함수로 중복 방지]
  end
```

### 3. 서버 운영 사고와 정리
- **디스크 100%:** 서버를 다시 켰더니 디스크가 가득 차 있었습니다. 원인은 이전에 쓰던 pm2 프로세스가 없는 파일을 실행하려다 수천 번 재시작하며 로그 수 GB를 쌓은 것이었습니다. 부팅 때마다 저장된 목록으로 되살리는 구조라 `pm2 save --force`로 목록까지 비워야 했습니다.
- **이미지 2.3GB → 225MB:** 폴러는 브라우저가 필요 없는데 같은 Dockerfile로 빌드되고 있어, 폴러 전용 `Dockerfile.poller`로 분리했습니다. 이전 방식 봇은 compose 프로파일(`legacy`)로 분리해 실수로 켜지지 않게 했습니다.

자세한 증상·원인·해결은 [vintive-web의 문제 해결 모음](https://github.com/vintive/vintive-web/blob/main/docs/TROUBLESHOOTING.md)에 정리합니다.

## 실행

```bash
npm install
npm test                       # 주문 판별·시간대·댓글 선별 테스트 (node:test)
npm run build && npm run start:poller   # 폴러 실행 (.env에 SUPABASE_URL, SUPABASE_KEY, INGEST_SECRET 필요)
# 서버: docker compose up -d --build poller   (docs/DEPLOY_EC2.md 참고)
# 이전 방식 봇: docker compose --profile legacy up -d bot
```

## 구조

```
src/
├─ poller.ts               # 공식 API 폴러: 방송 감지·댓글 조회·ingest 전달·상태 기록
├─ services/
│  ├─ liveComments.ts      # 새 댓글 선별, 방송 후보 선택
│  ├─ schedule.ts          # 방송 시간대(요일별, 한국 시간) 판단
│  ├─ orderParser.ts       # 댓글 → 주문 슬롯 판별
│  ├─ auctionService.ts    # (이전 방식) 후보·당첨자 처리
│  └─ browserService.ts    # (이전 방식) Playwright 브라우저 제어
├─ bot.ts                  # (이전 방식) 라이브 감지 워커·방송 중 계정 모니터
└─ database.ts             # Supabase 연동
tests/                     # 오판 사례·시간대·댓글 선별 회귀 테스트
Dockerfile.poller          # 폴러 전용 이미지(Node만, 비루트)
Dockerfile                 # 이전 방식 봇 이미지(Playwright)
```
