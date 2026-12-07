PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE COLLATE NOCASE,password_hash TEXT NOT NULL,
 email_verified INTEGER NOT NULL DEFAULT 0 CHECK(email_verified IN (0,1)),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
 created_at INTEGER NOT NULL,verified_at INTEGER
);
CREATE TABLE IF NOT EXISTS email_tokens (
 id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE,purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset')),
 expires_at INTEGER NOT NULL,created_at INTEGER NOT NULL,used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_email_tokens_user_purpose ON email_tokens(user_id,purpose,expires_at);
CREATE TABLE IF NOT EXISTS user_sessions (
 id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,
 last_seen_at INTEGER NOT NULL,user_agent_hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id,expires_at);
CREATE TABLE IF NOT EXISTS storage_accounts (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 quota_bytes INTEGER NOT NULL DEFAULT 52428800,used_bytes INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,CHECK(used_bytes>=0 AND used_bytes<=quota_bytes)
);
CREATE TABLE IF NOT EXISTS storage_files (
 id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 app_id TEXT NOT NULL CHECK(app_id IN ('docu-blend','k2-x')),
 object_key TEXT NOT NULL UNIQUE,file_name TEXT NOT NULL,content_type TEXT NOT NULL,
 size_bytes INTEGER NOT NULL CHECK(size_bytes>0 AND size_bytes<=52428800),
 status TEXT NOT NULL CHECK(status IN ('uploading','active','deleted','expired','failed')),
 created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,deleted_at INTEGER,warning_sent_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_files_user_status ON storage_files(user_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_files_expiry ON storage_files(status,expires_at);
CREATE INDEX IF NOT EXISTS idx_files_app ON storage_files(app_id,status);
CREATE TRIGGER IF NOT EXISTS ensure_storage_account AFTER INSERT ON users BEGIN
 INSERT OR IGNORE INTO storage_accounts(user_id,quota_bytes,used_bytes,created_at,updated_at)
 VALUES(NEW.id,52428800,0,NEW.created_at,NEW.created_at);
END;
CREATE TRIGGER IF NOT EXISTS storage_quota_guard BEFORE INSERT ON storage_files
WHEN NEW.status='uploading' AND NOT EXISTS(SELECT 1 FROM storage_accounts WHERE user_id=NEW.user_id AND used_bytes+NEW.size_bytes<=quota_bytes)
BEGIN SELECT RAISE(ABORT,'STORAGE_QUOTA_EXCEEDED'); END;
CREATE TRIGGER IF NOT EXISTS storage_reserve_on_insert AFTER INSERT ON storage_files WHEN NEW.status='uploading' BEGIN
 UPDATE storage_accounts SET used_bytes=used_bytes+NEW.size_bytes,updated_at=NEW.created_at WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER IF NOT EXISTS storage_release_on_status_change AFTER UPDATE OF status ON storage_files
WHEN OLD.status IN ('uploading','active') AND NEW.status IN ('deleted','expired','failed') BEGIN
 UPDATE storage_accounts SET used_bytes=MAX(0,used_bytes-OLD.size_bytes),updated_at=NEW.deleted_at WHERE user_id=OLD.user_id;
END;
CREATE TABLE IF NOT EXISTS rate_limits (rate_key TEXT PRIMARY KEY,hit_count INTEGER NOT NULL,reset_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);
CREATE TABLE IF NOT EXISTS platform_settings (setting_key TEXT PRIMARY KEY,setting_value TEXT NOT NULL,updated_at INTEGER NOT NULL);
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value,updated_at) VALUES('platform_capacity_bytes','419430400',unixepoch()),('last_cleanup_at','0',unixepoch()),('last_cleanup_result','pending',unixepoch());
UPDATE platform_settings SET setting_value='419430400',updated_at=unixepoch() WHERE setting_key='platform_capacity_bytes' AND CAST(setting_value AS INTEGER)=0;
CREATE TRIGGER IF NOT EXISTS storage_platform_capacity_guard BEFORE INSERT ON storage_files
WHEN NEW.status='uploading'
 AND COALESCE((SELECT CAST(setting_value AS INTEGER) FROM platform_settings WHERE setting_key='platform_capacity_bytes'),0)>0
 AND COALESCE((SELECT SUM(size_bytes) FROM storage_files WHERE status IN ('active','uploading')),0)+NEW.size_bytes >
     (SELECT CAST(setting_value AS INTEGER) FROM platform_settings WHERE setting_key='platform_capacity_bytes')
BEGIN SELECT RAISE(ABORT,'PLATFORM_STORAGE_LIMIT_EXCEEDED'); END;
CREATE TABLE IF NOT EXISTS cleanup_runs (
 id TEXT PRIMARY KEY,started_at INTEGER NOT NULL,finished_at INTEGER,deleted_count INTEGER NOT NULL DEFAULT 0,
 failed_count INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL CHECK(status IN ('running','completed','partial','failed'))
);
CREATE INDEX IF NOT EXISTS idx_cleanup_runs_started ON cleanup_runs(started_at DESC);

-- D1-backed private file storage.
-- Each row stays below Cloudflare D1's 2,000,000-byte BLOB/row ceiling.
CREATE TABLE IF NOT EXISTS storage_upload_chunks (
  file_id TEXT NOT NULL REFERENCES storage_files(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK(chunk_index >= 0),
  chunk_data BLOB NOT NULL CHECK(length(chunk_data) BETWEEN 1 AND 1500000),
  size_bytes INTEGER NOT NULL CHECK(size_bytes = length(chunk_data)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(file_id, chunk_index)
);
CREATE INDEX IF NOT EXISTS idx_storage_chunks_created ON storage_upload_chunks(created_at);
