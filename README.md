# Vintive — 주문 감지 봇 (vintive_saas)

**인스타 라이브 셀러를 위한 주문 자동화 서비스** · 1인 기획·개발 · 2026.02 ~ 진행 중

손님이 라이브 댓글로 "1번 저요"라고 쓰면, 주문을 자동으로 잡아 당첨자를 기록하고 셀러의 주문 관리까지 이어줍니다.

> Vintive는 저장소 두 개로 나뉩니다.
> - **vintive_saas (이 저장소):** 라이브 방송을 감지하고 댓글에서 주문을 판별하는 봇
> - **[vintive_adminweb](https://github.com/vintive/vintive_adminweb):** 셀러용 관리자 웹, 결제 페이지, 인스타그램 계정 연동(공식 API·크롬 확장)

![셀러 대시보드](docs/images/dash_c.png)

## 서비스 흐름

```mermaid
flowchart LR
  A[셀러 라이브 방송<br/>상품마다 번호 지정] --> B[손님 댓글<br/>#quot;1번 저요#quot;]
  B --> C[Vintive 감지<br/>댓글 → 주문 판별]
  C --> D[당첨자 기록<br/>재고·선착순 확인]
  D --> E[결제 안내 DM<br/>구매 확인·결제 링크]
```

- **왜 만들었나:** 라이브 판매 셀러는 방송 후 댓글을 눈으로 대조해 주문을 정리합니다. 셀러 인터뷰(직접 3명, 지인을 통해 10여 곳)로 주문 누락 문제를 확인하고 만들었습니다.
- **실제 사용:** 지인 셀러가 실제 판매 방송에서 2회 사용했습니다.
- **Tech:** TypeScript, Node.js, Playwright, Supabase(PostgreSQL), AWS EC2, Docker, node:test (관리자 웹은 Next.js)

## 화면

| 주문 관리 | 가게 설정 · 계정 연동 | 크롬 확장 |
|---|---|---|
| ![주문 관리](docs/images/orders_b.png) | ![가게 설정](docs/images/settings_c.png) | ![크롬 확장](docs/images/ext.png) |

## 문제 해결 기록

### 1. 주문 판별 오판 — 재현 → 수정 → 회귀 테스트
- **AS-IS:** 댓글 속 숫자를 부분 문자열로 비교해 "10번"을 1번으로, 없는 번호 "21"을 1·2번으로, 가격 "저요1.0"을 1번으로 잘못 잡고, 3번 이상 상품은 놓쳤습니다. AI 코드 리뷰로 의심 지점을 찾고 실제 댓글 형태로 직접 재현했습니다.
- **TO-BE:** 숫자를 토큰 단위로 비교하고 소수점 숫자는 가격으로 보도록 바꿨습니다. 세 곳에 흩어져 있던 판별 로직을 한 함수로 모으고, 네 가지 사례를 포함한 테스트 7개를 추가해 오판을 **4건에서 0건**으로 줄였습니다. ([코드](src/services/orderParser.ts) · [테스트](tests/orderParser.test.ts) · [PR #2](https://github.com/vintive/vintive_saas/pull/2))

### 2. 계정 연동 토큰 재사용 — 확인과 폐기를 한 번에
- **AS-IS:** 크롬 확장에서 쓰는 계정 연동 토큰을 한 번 쓰고 나서도 다시 쓸 수 있었습니다.
- **TO-BE:** 토큰에 고유 ID를 넣어 DB에 저장하고, ID가 일치할 때만 갱신하는 조건부 UPDATE로 사용과 폐기를 한 쿼리에서 처리했습니다. 확인과 삭제를 두 쿼리로 나누면 동시 요청이 둘 다 통과할 수 있기 때문입니다. 재사용 시 **401** 응답을 확인했습니다. ([vintive_adminweb PR #3](https://github.com/vintive/vintive_adminweb/pull/3))

### 3. 구조 전환 — 실제 사용에서 드러난 문제 해결
- **AS-IS:** 처음에는 모든 셀러 계정을 90초마다 돌며 확인했고, 이후 라이브 감지 워커와 방송 중인 계정 전용 모니터로 나눴습니다. 그런데 지인 셀러가 실제 라이브에서 2번 써보니, 브라우저 자동화 방식은 인스타 쪽 오류에 취약해 방송 중에 꺼지거나 멈췄습니다.
- **TO-BE:** 화면을 읽는 방식 대신 **인스타그램 공식 API(웹훅)** 로 댓글을 받도록 재설계하고 있습니다. 실제 방송에서 봇 결과와 셀러 기록을 원본 댓글 기준으로 비교해 정확도를 검증할 계획입니다.

```mermaid
flowchart LR
  subgraph AS-IS
    A1[브라우저 자동화<br/>인스타 화면을 직접 읽음] --> A2[인스타 오류에 취약<br/>방송 중 꺼짐·멈춤]
  end
  subgraph TO-BE
    B1[인스타 공식 API<br/>웹훅으로 댓글 수신] --> B2[주문 판별<br/>토큰 단위 파서] --> B3[검증<br/>봇 vs 원본 댓글 비교]
  end
```

## 실행

```bash
npm install
# .env에 SUPABASE_URL, SUPABASE_KEY 입력 (docs/DEPLOY_EC2.md 참고)
npm run dev            # 봇 실행 (ts-node src/bot.ts)
npm test               # 주문 판별 테스트 (node:test)
```

## 구조

```
src/
├─ bot.ts                  # 라이브 감지 워커·방송 중 계정 모니터
├─ services/
│  ├─ orderParser.ts       # 댓글 → 주문 슬롯 판별
│  ├─ auctionService.ts    # 후보·당첨자 처리, 재고 확인
│  └─ browserService.ts    # Playwright 브라우저 제어
└─ database.ts             # Supabase 연동
tests/orderParser.test.ts  # 오판 사례 회귀 테스트
```
