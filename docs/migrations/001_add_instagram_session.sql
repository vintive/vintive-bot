-- profiles 테이블에 instagram_session 컬럼 추가
-- Playwright storageState 형식 (cookies, origins) JSON 저장용
ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS instagram_session JSONB DEFAULT NULL;

COMMENT ON COLUMN profiles.instagram_session IS 'Playwright storageState (cookies, origins) - 인스타 로그인 세션';
