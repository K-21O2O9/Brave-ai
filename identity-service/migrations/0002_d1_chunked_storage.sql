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
