-- =============================================================================
-- 002_cleanup_unused_and_add_indexes.sql
-- =============================================================================
-- 실행 전 반드시 확인:
--   1. products, chat_logs 테이블에 보관할 데이터가 있는지 확인
--   2. 해당 테이블을 참조하는 외부 시스템(대시보드, 리포트 등)이 있는지 확인
--   3. 분석 문서: docs/analysis_unused_and_indexes.md 참고
-- =============================================================================

-- -----------------------------------------------------------------------------
-- [1] 미사용 테이블 삭제
-- -----------------------------------------------------------------------------
-- products: 코드에서 전혀 참조하지 않음. product_slots로 대체됨.
-- chat_logs: 코드에서 전혀 참조하지 않음. raw_chat_logs만 사용.

DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS chat_logs CASCADE;


-- -----------------------------------------------------------------------------
-- [2] 성능 향상 인덱스 추가
-- -----------------------------------------------------------------------------
-- 이미 존재하는 인덱스는 IF NOT EXISTS 또는 중복 생성 시 에러 발생 가능.
-- PostgreSQL 9.5+ 에서는 CREATE INDEX IF NOT EXISTS 사용.

-- profiles: RUNNING 프로필 조회 (봇 다중 유저)
CREATE INDEX IF NOT EXISTS idx_profiles_bot_status
  ON profiles (bot_status)
  WHERE bot_status = 'RUNNING';

-- product_slots: owner별 active 슬롯 조회
CREATE INDEX IF NOT EXISTS idx_product_slots_owner_status
  ON product_slots (owner_id, status)
  WHERE status = 'active';

-- product_slots: 결제 링크 조회 (payment_key)
CREATE INDEX IF NOT EXISTS idx_product_slots_payment_key
  ON product_slots (payment_key)
  WHERE payment_key IS NOT NULL;

-- candidates: 슬롯별 후보 조회 + created_at 정렬
CREATE INDEX IF NOT EXISTS idx_candidates_slot_valid_created
  ON candidates (slot_id, is_valid, created_at)
  WHERE is_valid = true;

-- winning_bids: 슬롯별 당첨자 조회
CREATE INDEX IF NOT EXISTS idx_winning_bids_slot_id
  ON winning_bids (slot_id);

-- orders: owner별 주문 목록 + 최신순
CREATE INDEX IF NOT EXISTS idx_orders_owner_created
  ON orders (owner_id, created_at DESC)
  WHERE owner_id IS NOT NULL;

-- orders: product_id 기준 삭제/조회 (상품 삭제 시 연관 주문)
CREATE INDEX IF NOT EXISTS idx_orders_product_id
  ON orders (product_id)
  WHERE product_id IS NOT NULL;
