import pg from 'pg';
import { chunkText, normalizeForMatch, tokenize } from './text.js';
import { invalidateIndex } from './retrieval.js';

const { Pool } = pg;
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required. Set the Neon pooled connection string in Render Environment.');
}

export const db = new Pool({
  connectionString,
  max: Number(process.env.PG_POOL_MAX || 5),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
});

const now = () => Date.now();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function withUserContext(ownerId, operation) {
  const userId = String(ownerId || '').trim();
  if (!UUID_RE.test(userId)) throw new Error('A verified account ID is required for this document operation.');
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.k2x_user_id', $1, true)", [userId]);
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function initializeDatabase() {
  if (process.env.K2X_SKIP_SCHEMA_INIT === 'true') return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS knowledge (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      kind TEXT NOT NULL DEFAULT 'note',
      content TEXT NOT NULL,
      trust DOUBLE PRECISION NOT NULL DEFAULT 1.0,
      boost DOUBLE PRECISION NOT NULL DEFAULT 0,
      hits BIGINT NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_knowledge_source ON knowledge(source);
    CREATE TABLE IF NOT EXISTS chunks (
      id BIGSERIAL PRIMARY KEY,
      knowledge_id BIGINT NOT NULL REFERENCES knowledge(id) ON DELETE CASCADE,
      ord INTEGER NOT NULL DEFAULT 0,
      text TEXT NOT NULL,
      tokens TEXT NOT NULL,
      len INTEGER NOT NULL,
      hits BIGINT NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_chunks_knowledge ON chunks(knowledge_id);
    CREATE TABLE IF NOT EXISTS feedback (
      id BIGSERIAL PRIMARY KEY,
      question TEXT NOT NULL,
      chunk_id BIGINT,
      verdict TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS lessons (
      id BIGSERIAL PRIMARY KEY,
      question TEXT NOT NULL,
      tokens TEXT NOT NULL,
      chunk_id BIGINT,
      weight DOUBLE PRECISION NOT NULL DEFAULT 1,
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS aliases (
      id BIGSERIAL PRIMARY KEY,
      term TEXT NOT NULL,
      expansion TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_aliases_term_lower ON aliases (lower(term));
    CREATE TABLE IF NOT EXISTS messages (
      id BIGSERIAL PRIMARY KEY,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS k2_documents (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'markdown',
      source_name TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );
    ALTER TABLE k2_documents ADD COLUMN IF NOT EXISTS owner_id UUID;
    CREATE INDEX IF NOT EXISTS idx_k2_documents_updated ON k2_documents(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_k2_documents_owner_updated ON k2_documents(owner_id, updated_at DESC);
    CREATE TABLE IF NOT EXISTS k2_document_revisions (
      id BIGSERIAL PRIMARY KEY,
      document_id BIGINT NOT NULL REFERENCES k2_documents(id) ON DELETE CASCADE,
      owner_id UUID,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      format TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL
    );
    ALTER TABLE k2_document_revisions ADD COLUMN IF NOT EXISTS owner_id UUID;
    CREATE INDEX IF NOT EXISTS idx_k2_document_revisions_doc ON k2_document_revisions(document_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS k2_document_jobs (
      id BIGSERIAL PRIMARY KEY,
      kind TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      progress INTEGER NOT NULL DEFAULT 0,
      step TEXT NOT NULL DEFAULT 'Queued',
      document_id BIGINT REFERENCES k2_documents(id) ON DELETE SET NULL,
      error TEXT,
      result JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );
    ALTER TABLE k2_document_jobs ADD COLUMN IF NOT EXISTS owner_id UUID;
    CREATE INDEX IF NOT EXISTS idx_k2_document_jobs_updated ON k2_document_jobs(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_k2_document_jobs_owner_updated ON k2_document_jobs(owner_id, updated_at DESC);
  `);
}

async function insertKnowledge(client, doc) {
  const ts = now();
  const result = await client.query(
    `INSERT INTO knowledge (title, source, kind, content, trust, boost, hits, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,0,0,$6,$6) RETURNING id`,
    [String(doc.title || 'Untitled').slice(0,300), String(doc.source || 'manual').slice(0,500),
      String(doc.kind || 'note').slice(0,40), String(doc.content || ''),
      Number.isFinite(doc.trust) ? doc.trust : 1, ts]
  );
  const id = result.rows[0].id;
  for (const [ord, text] of chunkText(doc.content || '').entries()) {
    const tokens = tokenize(text);
    await client.query(
      'INSERT INTO chunks (knowledge_id, ord, text, tokens, len) VALUES ($1,$2,$3,$4,$5)',
      [id, ord, text, tokens.join(' '), tokens.length]
    );
  }
  return id;
}

export async function addKnowledge(doc) {
  if (!doc || !String(doc.content || '').trim()) throw new Error('Content is required');
  const client = await db.connect();
  let id;
  try {
    await client.query('BEGIN');
    id = await insertKnowledge(client, doc);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally { client.release(); }
  invalidateIndex();
  return getKnowledge(id);
}

export async function upsertBySource(doc) {
  const client = await db.connect();
  let id;
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM knowledge WHERE source = $1', [doc.source]);
    id = await insertKnowledge(client, doc);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally { client.release(); }
  invalidateIndex();
  return getKnowledge(id);
}

export async function pruneDocuBlendLegalFiles() {
  const result = await db.query(
    `DELETE FROM knowledge
     WHERE source ILIKE 'github:K-21O2O9/Docu-Blend-Studio/%'
       AND (source ILIKE '%/third-party-licenses/%'
         OR source ILIKE '%/license'
         OR source ILIKE '%/license.%')`
  );
  if (result.rowCount) invalidateIndex();
  return result.rowCount;
}

export async function removeKnowledge(id) {
  const r = await db.query('DELETE FROM knowledge WHERE id = $1', [id]);
  invalidateIndex();
  return r.rowCount > 0;
}

export async function getKnowledge(id) {
  const r = await db.query(
    `SELECT k.*, (SELECT COUNT(*) FROM chunks c WHERE c.knowledge_id=k.id) AS chunk_count
     FROM knowledge k WHERE k.id=$1`, [id]);
  return r.rows[0] || null;
}

export async function listKnowledge({ q = '', limit = 50, offset = 0 } = {}) {
  const term = String(q || '').trim();
  const args = term ? [`%${term}%`, `%${term}%`, `%${term}%`, limit, offset] : [limit, offset];
  const where = term ? 'WHERE k.title ILIKE $1 OR k.source ILIKE $2 OR k.content ILIKE $3' : '';
  const limitIndex = term ? '$4' : '$1';
  const offsetIndex = term ? '$5' : '$2';
  const r = await db.query(
    `SELECT k.id,k.title,k.source,k.kind,k.trust,k.boost,k.hits,k.created_at,k.updated_at,
      length(k.content) AS size,(SELECT COUNT(*) FROM chunks c WHERE c.knowledge_id=k.id) AS chunk_count
     FROM knowledge k ${where} ORDER BY k.updated_at DESC LIMIT ${limitIndex} OFFSET ${offsetIndex}`, args);
  return r.rows;
}

export async function sources() {
  const r = await db.query(
    'SELECT source,COUNT(*) AS docs,SUM(length(content)) AS bytes,MAX(updated_at) AS updated_at FROM knowledge GROUP BY source ORDER BY updated_at DESC');
  return r.rows;
}

export async function recordFeedback({ question, chunkId, verdict }) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO feedback (question,chunk_id,verdict,created_at) VALUES ($1,$2,$3,$4)',
      [String(question || ''), chunkId || null, verdict === 'up' ? 'up' : 'down', now()]);
    if (chunkId) {
      const delta = verdict === 'up' ? 0.25 : -0.3;
      await client.query(
        `UPDATE knowledge SET boost=GREATEST(-2,LEAST(4,boost+$1)),hits=GREATEST(0,hits+$2),updated_at=$3
         WHERE id=(SELECT knowledge_id FROM chunks WHERE id=$4)`,
        [delta, verdict === 'up' ? 1 : 0, now(), chunkId]);
      if (verdict === 'up') await client.query('UPDATE chunks SET hits=hits+1 WHERE id=$1',[chunkId]);
      await client.query('INSERT INTO lessons (question,tokens,chunk_id,weight,created_at) VALUES ($1,$2,$3,$4,$5)',
        [String(question || ''), tokenize(question).join(' '), chunkId, verdict === 'up' ? 1 : -0.8, now()]);
    }
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
  invalidateIndex();
  return true;
}

export async function addAlias({ term, expansion }) {
  const clean=String(term||'').trim(), expand=String(expansion||'').trim();
  if(!clean||!expand) throw new Error('Both term and expansion are required');
  const r=await db.query(
    `INSERT INTO aliases(term,expansion,created_at) VALUES($1,$2,$3)
     ON CONFLICT ((lower(term))) DO UPDATE SET expansion=EXCLUDED.expansion
     RETURNING term,expansion`, [clean,expand,now()]);
  invalidateIndex();
  return r.rows[0];
}
export async function listAliases(){ return (await db.query('SELECT id,term,expansion FROM aliases ORDER BY id DESC')).rows; }
export async function deleteAlias(id){ return (await db.query('DELETE FROM aliases WHERE id=$1',[id])).rowCount>0; }
export async function saveMessage(role,content){ await db.query('INSERT INTO messages(role,content,created_at) VALUES($1,$2,$3)',[role,content,now()]); }
export async function recentMessages(limit=8){ return (await db.query('SELECT role,content FROM (SELECT role,content,id FROM messages ORDER BY id DESC LIMIT $1) m ORDER BY id',[limit])).rows; }
export async function clearMessages(){ await db.query('DELETE FROM messages'); }

export async function stats(){
  const [k,c,f,a,l,s]=await Promise.all([
    db.query('SELECT COUNT(*) AS docs,COALESCE(SUM(length(content)),0) AS bytes FROM knowledge'),
    db.query('SELECT COUNT(*) AS chunks FROM chunks'),
    db.query("SELECT COUNT(*) AS total,COUNT(*) FILTER (WHERE verdict='up') AS up,COUNT(*) FILTER (WHERE verdict='down') AS down FROM feedback"),
    db.query('SELECT COUNT(*) AS aliases FROM aliases'),
    db.query('SELECT COUNT(*) AS lessons FROM lessons'),
    sources()
  ]);
  return {docs:Number(k.rows[0].docs),chunks:Number(c.rows[0].chunks),bytes:Number(k.rows[0].bytes),
    feedback:{total:Number(f.rows[0].total),up:Number(f.rows[0].up),down:Number(f.rows[0].down)},
    aliases:Number(a.rows[0].aliases),lessons:Number(l.rows[0].lessons),sources:s.length,database:'Neon PostgreSQL'};
}
export async function exportAll(){
  const [k,a,f]=await Promise.all([
    db.query('SELECT title,source,kind,content,trust FROM knowledge ORDER BY id'),
    db.query('SELECT term,expansion FROM aliases ORDER BY id'),
    db.query('SELECT question,verdict,created_at FROM feedback ORDER BY id')
  ]);
  return {exportedAt:new Date().toISOString(),knowledge:k.rows,aliases:a.rows,feedback:f.rows};
}
export async function isEmpty(){ return Number((await db.query('SELECT COUNT(*) AS n FROM knowledge')).rows[0].n)===0; }
export async function updateKnowledgeContent(id,{title,content,trust}){
  const old=await getKnowledge(id); if(!old)return null;
  const client=await db.connect();
  try{
    await client.query('BEGIN');
    await client.query('UPDATE knowledge SET title=$1,content=$2,trust=$3,updated_at=$4 WHERE id=$5',
      [title??old.title,content??old.content,Number.isFinite(trust)?trust:old.trust,now(),id]);
    if(content!=null){
      await client.query('DELETE FROM chunks WHERE knowledge_id=$1',[id]);
      for(const [ord,chunk] of chunkText(content).entries()){
        const tokens=tokenize(chunk);
        await client.query('INSERT INTO chunks(knowledge_id,ord,text,tokens,len) VALUES($1,$2,$3,$4,$5)',[id,ord,chunk,tokens.join(' '),tokens.length]);
      }
    }
    await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  invalidateIndex(); return getKnowledge(id);
}
export { normalizeForMatch };


/* K2-X document library: each request carries the verified account ID into a transaction-local database context. */
export async function saveDocument({ ownerId, id = null, title, content, format = 'markdown', sourceName = '', note = 'Saved document' }) {
  const userId = String(ownerId || '').trim();
  if (!UUID_RE.test(userId)) throw new Error('A verified account is required to save documents.');
  const name = String(title || 'Untitled document').slice(0, 300);
  const body = String(content || '');
  if (!body.trim()) throw new Error('Document content is required.');
  if (body.length > 150000) throw new Error('Document content exceeds the 150,000 character limit.');
  const fmt = ['pdf', 'docx', 'markdown', 'txt'].includes(format) ? format : 'markdown';
  const ts = now();

  return withUserContext(userId, async (client) => {
    let row;
    if (id) {
      const existing = await client.query(
        'SELECT * FROM k2_documents WHERE id=$1 AND owner_id=$2 FOR UPDATE',
        [Number(id), userId]
      );
      if (existing.rows[0]) {
        const current = existing.rows[0];
        await client.query(
          'INSERT INTO k2_document_revisions(owner_id,document_id,title,content,format,note,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [userId, current.id, current.title, current.content, current.format, String(note || 'Updated document').slice(0, 300), ts]
        );
        const updated = await client.query(
          'UPDATE k2_documents SET title=$1,content=$2,format=$3,source_name=$4,updated_at=$5 WHERE id=$6 AND owner_id=$7 RETURNING *',
          [name, body, fmt, String(sourceName || current.source_name || '').slice(0, 240), ts, current.id, userId]
        );
        row = updated.rows[0];
      }
    }
    if (!row) {
      const created = await client.query(
        'INSERT INTO k2_documents(owner_id,title,content,format,source_name,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$6) RETURNING *',
        [userId, name, body, fmt, String(sourceName || '').slice(0, 240), ts]
      );
      row = created.rows[0];
    }
    return row;
  });
}

export async function listDocuments(ownerId, { q = '', limit = 40 } = {}) {
  const term = String(q || '').trim();
  const cap = Math.max(1, Math.min(Number(limit) || 40, 100));
  return withUserContext(ownerId, async (client) => {
    const result = term
      ? await client.query(
        'SELECT id,title,format,source_name,length(content) AS characters,created_at,updated_at FROM k2_documents WHERE owner_id=$1 AND (title ILIKE $2 OR source_name ILIKE $2) ORDER BY updated_at DESC LIMIT $3',
        [ownerId, '%' + term + '%', cap])
      : await client.query(
        'SELECT id,title,format,source_name,length(content) AS characters,created_at,updated_at FROM k2_documents WHERE owner_id=$1 ORDER BY updated_at DESC LIMIT $2',
        [ownerId, cap]);
    return result.rows;
  });
}

export async function getDocument(id, ownerId) {
  return withUserContext(ownerId, async (client) => {
    const result = await client.query('SELECT * FROM k2_documents WHERE id=$1 AND owner_id=$2', [Number(id), ownerId]);
    return result.rows[0] || null;
  });
}

export async function deleteDocument(id, ownerId) {
  return withUserContext(ownerId, async (client) => {
    const result = await client.query('DELETE FROM k2_documents WHERE id=$1 AND owner_id=$2', [Number(id), ownerId]);
    return result.rowCount > 0;
  });
}

/* Account deletion: run as the verified owner context so FORCE RLS remains active. */
export async function deleteUserData(ownerId) {
  return withUserContext(ownerId, async (client) => {
    const revisions = await client.query(
      'SELECT COUNT(*)::int AS count FROM k2_document_revisions r JOIN k2_documents d ON d.id=r.document_id WHERE d.owner_id=$1',
      [ownerId]
    );
    const jobs = await client.query(
      'DELETE FROM k2_document_jobs WHERE owner_id=$1 RETURNING id',
      [ownerId]
    );
    const documents = await client.query(
      'DELETE FROM k2_documents WHERE owner_id=$1 RETURNING id',
      [ownerId]
    );
    return {
      documents_deleted: documents.rowCount || 0,
      revisions_deleted: Number(revisions.rows[0]?.count || 0),
      jobs_deleted: jobs.rowCount || 0,
    };
  });
}

export async function listDocumentRevisions(documentId, ownerId) {
  return withUserContext(ownerId, async (client) => {
    const result = await client.query(
      'SELECT r.id,r.document_id,r.title,r.format,r.note,r.created_at,length(r.content) AS characters FROM k2_document_revisions r JOIN k2_documents d ON d.id=r.document_id WHERE r.document_id=$1 AND d.owner_id=$2 ORDER BY r.created_at DESC,r.id DESC LIMIT 30',
      [Number(documentId), ownerId]
    );
    return result.rows;
  });
}

export async function getDocumentRevision(documentId, revisionId, ownerId) {
  return withUserContext(ownerId, async (client) => {
    const result = await client.query(
      'SELECT r.* FROM k2_document_revisions r JOIN k2_documents d ON d.id=r.document_id WHERE r.document_id=$1 AND r.id=$2 AND d.owner_id=$3',
      [Number(documentId), Number(revisionId), ownerId]
    );
    return result.rows[0] || null;
  });
}

/* Persistent operation status is private to the account that started the operation. */
export async function createDocumentJob(kind, ownerId) {
  return withUserContext(ownerId, async (client) => {
    const ts = now();
    const result = await client.query(
      "INSERT INTO k2_document_jobs(owner_id,kind,status,progress,step,created_at,updated_at) VALUES($1,$2,'queued',0,'Queued',$3,$3) RETURNING *",
      [ownerId, String(kind || 'document').slice(0, 40), ts]
    );
    return result.rows[0];
  });
}

export async function updateDocumentJob(id, ownerId, {
  status, progress, step, documentId, error = null, result,
}) {
  return withUserContext(ownerId, async (client) => {
    const row = await client.query(
      'UPDATE k2_document_jobs SET status=COALESCE($3,status), progress=COALESCE($4,progress), step=COALESCE($5,step), document_id=COALESCE($6,document_id), error=$7, result=COALESCE($8::jsonb,result), updated_at=$9 WHERE id=$1 AND owner_id=$2 RETURNING *',
      [
        Number(id), ownerId, status ?? null,
        Number.isFinite(progress) ? Math.max(0, Math.min(100, Math.round(progress))) : null,
        step ?? null, documentId ?? null, error,
        result === undefined ? null : JSON.stringify(result), now(),
      ]
    );
    return row.rows[0] || null;
  });
}

export async function getDocumentJob(id, ownerId) {
  return withUserContext(ownerId, async (client) => {
    const row = await client.query('SELECT * FROM k2_document_jobs WHERE id=$1 AND owner_id=$2', [Number(id), ownerId]);
    return row.rows[0] || null;
  });
}
