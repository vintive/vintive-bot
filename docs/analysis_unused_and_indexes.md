# DB 테이블/컬럼 사용 현황 분석 및 인덱스 추천

## 1. 미사용 테이블/컬럼 식별

### 1.1 전체 테이블 사용 현황

| 테이블 | vintive_saas | vintive_adminweb | 사용 여부 |
|--------|--------------|------------------|-----------|
| profiles | ✓ select, update | ✓ select, update | **사용 중** |
| product_slots | ✓ select | ✓ select, insert, update, delete | **사용 중** |
| orders | - | ✓ select, insert, update, delete | **사용 중** |
| candidates | ✓ select, insert | ✓ delete | **사용 중** |
| winning_bids | ✓ select, insert, update | ✓ delete | **사용 중** |
| raw_chat_logs | ✓ insert | - | **사용 중** |
| **products** | ✗ | ✗ | **미사용** |
| **chat_logs** | ✗ | ✗ | **미사용** |

### 1.2 products 테이블

- **상태:** 코드 전역에서 참조 없음
- **이유:** 상품 데이터가 `product_slots`로 통합됨. `orders.product_id`는 `product_slots.id`를 가리킴
- **추정:** 초기 설계/테스트용 테이블로, `product_slots`로 대체된 것으로 보임

### 1.3 chat_logs 테이블

- **상태:** 코드 전역에서 참조 없음
- **이유:** 채팅 저장은 `raw_chat_logs`만 사용 (`saveChatLog` → `raw_chat_logs.insert`)
- **추정:** 예전 테스트용 또는 `raw_chat_logs`와 역할이 겹쳐 사용 중단된 것으로 추정

### 1.4 미사용/저사용 컬럼 (삭제 신중)

| 테이블 | 컬럼 | 사용 여부 | 비고 |
|--------|------|-----------|------|
| orders | depositor_name | 미참조 | 입금자명용으로 보이나 코드에서 읽기/쓰기 없음 |
| raw_chat_logs | captured_at | insert 시 미설정 | DB 기본값에 의존, 쿼리 필터로는 미사용 |
| raw_chat_logs | is_processed | 미참조 | 향후 처리 여부용으로 보임 |

※ `winning_bids`의 `phone_number`, `receiver_name`, `address`, `memo`, `won_at` 등은 결제/주문 확정 시 채울 수 있는 컬럼이라 유지 권장

---

## 2. 삭제해도 안전한 항목 정리

### 2.1 삭제 권장 (확실한 미사용)

| 항목 | 타입 | 이유 |
|------|------|------|
| **products** | 테이블 | 전체 코드에서 참조 없음. `product_slots`로 모두 대체됨 |
| **chat_logs** | 테이블 | 전체 코드에서 참조 없음. `raw_chat_logs`만 사용 |

### 2.2 삭제 보류 (추가 확인 필요)

| 항목 | 이유 |
|------|------|
| orders.depositor_name | 입금자명 필드로 설계됐을 수 있어, 주문 플로우 재검토 후 결정 권장 |
| raw_chat_logs.captured_at, is_processed | 로그 분석/배치 처리에서 쓰일 가능성 있음 |

---

## 3. 인덱스 추천

### 3.1 쿼리 패턴 분석

| 테이블 | 쿼리 패턴 | 추천 인덱스 |
|--------|-----------|-------------|
| profiles | `bot_status = 'RUNNING'`, `id = ?` | `(bot_status)` - RUNNING 프로필 조회용 |
| product_slots | `owner_id = ? AND status = 'active'` | `(owner_id, status)` |
| product_slots | `payment_key = ?` (결제 페이지) | `(payment_key)` UNIQUE |
| candidates | `slot_id = ? AND is_valid = true` + `ORDER BY created_at` | `(slot_id, is_valid, created_at)` |
| winning_bids | `slot_id = ?` | `(slot_id)` |
| orders | `owner_id = ?` + `ORDER BY created_at DESC` | `(owner_id, created_at DESC)` |
| orders | `product_id IN (...)` (삭제 시) | `(product_id)` |

### 3.2 인덱스 생성 우선순위

1. **높음:** `product_slots(owner_id, status)`, `product_slots(payment_key)`, `profiles(bot_status)`
2. **중간:** `candidates(slot_id, is_valid, created_at)`, `winning_bids(slot_id)`
3. **낮음:** `orders(owner_id, created_at)`, `orders(product_id)` (데이터 증가 시 효과)

---

## 4. 실행 전 확인 체크리스트

- [ ] `products` 테이블에 실제 데이터가 있는지 확인 (있으면 백업 후 마이그레이션)
- [ ] `chat_logs` 테이블에 보관할 로그가 있는지 확인
- [ ] `orders.depositor_name` 제거 시 결제 플로우에 영향이 없는지 확인
- [ ] 인덱스 추가 전 `EXPLAIN ANALYZE`로 현재 쿼리 성능 측정 (선택)
