-- 인스타 공식 OAuth 연동용 컬럼
-- Supabase SQL Editor에서 실행

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS instagram_user_id TEXT,
  ADD COLUMN IF NOT EXISTS instagram_access_token TEXT,
  ADD COLUMN IF NOT EXISTS instagram_token_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS instagram_link_method TEXT;

COMMENT ON COLUMN profiles.instagram_user_id IS 'Instagram professional account ID (IG user id)';
COMMENT ON COLUMN profiles.instagram_access_token IS 'Long-lived Instagram User access token (OAuth)';
COMMENT ON COLUMN profiles.instagram_token_expires_at IS 'Expiry of long-lived token (~60 days)';
COMMENT ON COLUMN profiles.instagram_link_method IS 'oauth | cookie | null';
