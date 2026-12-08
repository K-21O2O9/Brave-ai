import fs from 'node:fs';

const db = fs.readFileSync(new URL('../src/db.js', import.meta.url), 'utf8');
const migration = fs.readFileSync(new URL('../migrations/20261208_k2x_document_row_security.sql', import.meta.url), 'utf8');

const methods = [
  'saveDocument',
  'listDocuments',
  'getDocument',
  'deleteDocument',
  'listDocumentRevisions',
  'getDocumentRevision',
  'createDocumentJob',
  'updateDocumentJob',
  'getDocumentJob',
];

for (const method of methods) {
  const start = db.indexOf('export async function ' + method + '(');
  if (start < 0) throw new Error('Missing document isolation method: ' + method);
  const next = db.indexOf('\nexport async function ', start + 1);
  const block = db.slice(start, next < 0 ? db.length : next);
  if (!block.includes('withUserContext(')) {
    throw new Error(method + ' does not set the transaction-scoped account context.');
  }
}

if (!db.includes("set_config('app.k2x_user_id', $1, true)")) {
  throw new Error('The account context must be transaction-local.');
}
if (!db.includes('ALTER TABLE k2_document_revisions ADD COLUMN IF NOT EXISTS owner_id UUID')) {
  throw new Error('Local development schema must include the revision owner column.');
}
if (!db.includes("K2X_SKIP_SCHEMA_INIT === 'true'")) {
  throw new Error('The restricted runtime role must be able to skip startup DDL.');
}
for (const required of [
  'CREATE ROLE k2x_app',
  'NOBYPASSRLS',
  'FORCE ROW LEVEL SECURITY',
  'k2_documents_owner_scope',
  'k2_document_revisions_owner_scope',
  'k2_document_jobs_owner_scope',
  'app.k2x_user_id',
]) {
  if (!migration.includes(required)) throw new Error('Missing database isolation control: ' + required);
}

console.log('K2-X document isolation source checks passed.');
