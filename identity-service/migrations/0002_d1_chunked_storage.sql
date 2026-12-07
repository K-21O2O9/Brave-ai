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

-- Cap aggregate file reservations below the free-tier D1 database ceiling.
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value,updated_at)
VALUES('platform_capacity_bytes','419430400',unixepoch());
UPDATE platform_settings SET setting_value='419430400',updated_at=unixepoch()
WHERE setting_key='platform_capacity_bytes' AND CAST(setting_value AS INTEGER)=0;
CREATE TRIGGER IF NOT EXISTS storage_platform_capacity_guard BEFORE INSERT ON storage_files
WHEN NEW.status='uploading'
 AND COALESCE((SELECT CAST(setting_value AS INTEGER) FROM platform_settings WHERE setting_key='platform_capacity_bytes'),0)>0
 AND COALESCE((SELECT SUM(size_bytes) FROM storage_files WHERE status IN ('active','uploading')),0)+NEW.size_bytes >
     (SELECT CAST(setting_value AS INTEGER) FROM platform_settings WHERE setting_key='platform_capacity_bytes')
BEGIN SELECT RAISE(ABORT,'PLATFORM_STORAGE_LIMIT_EXCEEDED'); END;
