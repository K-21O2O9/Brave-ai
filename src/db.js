import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { chunkText, normalizeForMatch, tokenize } from './text.js';
import { invalidateIndex } from './retrieval.js';

const DB_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(process.cwd(), 'data', 'brave.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS knowledge (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  kind TEXT NOT NULL DEFAULT 'note',
  content TEXT NOT NULL,
  trust REAL NOT NULL DEFAULT 1.0,
  boost REAL NOT NULL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  knowledge_id INTEGER NOT NULL REFERENCES knowledge(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL,
  tokens TEXT NOT NULL,
  len INTEGER NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_chunks_knowledge ON chunks(knowledge_id);

CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question TEXT NOT NULL,
  chunk_id INTEGER,
  verdict TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question TEXT NOT NULL,
  tokens TEXT NOT NULL,
  chunk_id INTEGER,
  weight REAL NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS aliases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  term TEXT NOT NULL,
  expansion TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`);

const now = () => Date.now();

const insertKnowledgeStmt = db.prepare(
  `INSERT INTO knowledge (title, source, kind, content, trust, boost, hits, created_at, updated_at)
   VALUES (@title, @source, @kind, @content, @trust, 0, 0, @ts, @ts)`
);
const insertChunkStmt = db.prepare(
  `INSERT INTO chunks (knowledge_id, ord, text, tokens, len) VALUES (?, ?, ?, ?, ?)`
);

const addDocTx = db.transaction((doc) => {
  const info = insertKnowledgeStmt.run({
    title: String(doc.title || 'Untitled').slice(0, 300),
    source: String(doc.source || 'manual').slice(0, 500),
    kind: String(doc.kind || 'note').slice(0, 40),
    content: String(doc.content || ''),
    trust: Number.isFinite(doc.trust) ? doc.trust : 1,
    ts: now(),
  });
  const id = info.lastInsertRowid;
  chunkText(doc.content || '').forEach((text, ord) => {
    const tokens = tokenize(text);
    insertChunkStmt.run(id, ord, text, tokens.join(' '), tokens.length);
  });
  return id;
});

export function addKnowledge(doc) {
  if (!doc || !String(doc.content || '').trim()) throw new Error('Content is required');
  const id = addDocTx(doc);
  invalidateIndex();
  return getKnowledge(id);
}

/** Used by the GitHub importer: one repo file per source path, re-synced in place. */
export function upsertBySource(doc) {
  const existing = db.prepare('SELECT id FROM knowledge WHERE source = ?').get(doc.source);
  if (existing) removeKnowledge(existing.id);
  return addKnowledge(doc);
}

export function removeKnowledge(id) {
  const info = db.prepare('DELETE FROM knowledge WHERE id = ?').run(id);
  invalidateIndex();
  return info.changes > 0;
}

export function getKnowledge(id) {
  const row = db
    .prepare(
      `SELECT k.*, (SELECT COUNT(*) FROM chunks c WHERE c.knowledge_id = k.id) AS chunk_count
       FROM knowledge k WHERE k.id = ?`
    )
    .get(id);
  return row;
}

export function listKnowledge({ q = '', limit = 50, offset = 0 } = {}) {
  const term = String(q || '').trim();
  if (term) {
    const like = `%${term}%`;
    return db
      .prepare(
        `SELECT k.id, k.title, k.source, k.kind, k.trust, k.boost, k.hits, k.created_at, k.updated_at,
                length(k.content) AS size,
                (SELECT COUNT(*) FROM chunks c WHERE c.knowledge_id = k.id) AS chunk_count
         FROM knowledge k
         WHERE k.title LIKE ? OR k.source LIKE ? OR k.content LIKE ?
         ORDER BY k.updated_at DESC LIMIT ? OFFSET ?`
      )
      .all(like, like, like, limit, offset);
  }
  return db
    .prepare(
      `SELECT k.id, k.title, k.source, k.kind, k.trust, k.boost, k.hits, k.created_at, k.updated_at,
              length(k.content) AS size,
              (SELECT COUNT(*) FROM chunks c WHERE c.knowledge_id = k.id) AS chunk_count
       FROM knowledge k ORDER BY k.updated_at DESC LIMIT ? OFFSET ?`
    )
    .all(limit, offset);
}

export function sources() {
  return db
    .prepare(
      `SELECT source, COUNT(*) AS docs, SUM(length(content)) AS bytes, MAX(updated_at) AS updated_at
       FROM knowledge GROUP BY source ORDER BY updated_at DESC`
    )
    .all();
}

export function recordFeedback({ question, chunkId, verdict }) {
  db.prepare('INSERT INTO feedback (question, chunk_id, verdict, created_at) VALUES (?, ?, ?, ?)').run(
    String(question || ''),
    chunkId || null,
    verdict === 'up' ? 'up' : 'down',
    now()
  );

  if (chunkId) {
    const delta = verdict === 'up' ? 0.25 : -0.3;
    db.prepare(
      `UPDATE knowledge SET boost = MAX(-2, MIN(4, boost + ?)), hits = MAX(0, hits + ?), updated_at = ?
       WHERE id = (SELECT knowledge_id FROM chunks WHERE id = ?)`
    ).run(delta, verdict === 'up' ? 1 : 0, now(), chunkId);
    if (verdict === 'up') {
      db.prepare('UPDATE chunks SET hits = hits + 1 WHERE id = ?').run(chunkId);
    }
    db.prepare('INSERT INTO lessons (question, tokens, chunk_id, weight, created_at) VALUES (?, ?, ?, ?, ?)').run(
      String(question || ''),
      tokenize(question).join(' '),
      chunkId,
      verdict === 'up' ? 1 : -0.8,
      now()
    );
  }

  invalidateIndex();
  return true;
}

export function addAlias({ term, expansion }) {
  const clean = String(term || '').trim();
  const expand = String(expansion || '').trim();
  if (!clean || !expand) throw new Error('Both term and expansion are required');
  const existing = db.prepare('SELECT id FROM aliases WHERE lower(term) = lower(?)').get(clean);
  if (existing) {
    db.prepare('UPDATE aliases SET expansion = ? WHERE id = ?').run(expand, existing.id);
  } else {
    db.prepare('INSERT INTO aliases (term, expansion, created_at) VALUES (?, ?, ?)').run(clean, expand, now());
  }
  invalidateIndex();
  return { term: clean, expansion: expand };
}

export function listAliases() {
  return db.prepare('SELECT id, term, expansion FROM aliases ORDER BY id DESC').all();
}

export function deleteAlias(id) {
  return db.prepare('DELETE FROM aliases WHERE id = ?').run(id).changes > 0;
}

export function saveMessage(role, content) {
  db.prepare('INSERT INTO messages (role, content, created_at) VALUES (?, ?, ?)').run(role, content, now());
}

export function recentMessages(limit = 8) {
  return db.prepare('SELECT role, content FROM messages ORDER BY id DESC LIMIT ?').all(limit).reverse();
}

export function clearMessages() {
  db.prepare('DELETE FROM messages').run();
}

export function stats() {
  const k = db.prepare('SELECT COUNT(*) AS docs, COALESCE(SUM(length(content)), 0) AS bytes FROM knowledge').get();
  const c = db.prepare('SELECT COUNT(*) AS chunks FROM chunks').get();
  const f = db
    .prepare("SELECT COUNT(*) AS total, SUM(verdict = 'up') AS up, SUM(verdict = 'down') AS down FROM feedback")
    .get();
  const a = db.prepare('SELECT COUNT(*) AS aliases FROM aliases').get();
  const lessons = db.prepare('SELECT COUNT(*) AS lessons FROM lessons').get();
  return {
    docs: k.docs,
    chunks: c.chunks,
    bytes: k.bytes,
    feedback: { total: f.total || 0, up: f.up || 0, down: f.down || 0 },
    aliases: a.aliases,
    lessons: lessons.lessons,
    sources: sources().length,
    database: DB_PATH,
  };
}

export function exportAll() {
  return {
    exportedAt: new Date().toISOString(),
    knowledge: db.prepare('SELECT title, source, kind, content, trust FROM knowledge ORDER BY id').all(),
    aliases: db.prepare('SELECT term, expansion FROM aliases ORDER BY id').all(),
    feedback: db.prepare('SELECT question, verdict, created_at FROM feedback ORDER BY id').all(),
  };
}

export function isEmpty() {
  return db.prepare('SELECT COUNT(*) AS n FROM knowledge').get().n === 0;
}

export function updateKnowledgeContent(id, { title, content, trust }) {
  const row = getKnowledge(id);
  if (!row) return null;
  db.prepare('UPDATE knowledge SET title = ?, content = ?, trust = ?, updated_at = ? WHERE id = ?').run(
    title ?? row.title,
    content ?? row.content,
    Number.isFinite(trust) ? trust : row.trust,
    now(),
    id
  );
  if (content != null) {
    db.prepare('DELETE FROM chunks WHERE knowledge_id = ?').run(id);
    chunkText(content).forEach((text, ord) => {
      const tokens = tokenize(text);
      insertChunkStmt.run(id, ord, text, tokens.join(' '), tokens.length);
    });
  }
  invalidateIndex();
  return getKnowledge(id);
}

export { DB_PATH, normalizeForMatch };
