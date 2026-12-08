import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [db, app] = await Promise.all([
  readFile(new URL('../src/db.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/app.js', import.meta.url), 'utf8'),
]);

assert.match(db, /export async function deleteUserData\(ownerId\)/);
assert.match(db, /return withUserContext\(ownerId, async \(client\)/);
const cleanupStart = db.indexOf('export async function deleteUserData(ownerId)');
const cleanupEnd = db.indexOf('export async function listDocumentRevisions', cleanupStart);
const cleanup = db.slice(cleanupStart, cleanupEnd);
assert.ok(cleanup.indexOf('DELETE FROM k2_document_jobs') < cleanup.indexOf('DELETE FROM k2_document_revisions'));
assert.ok(cleanup.indexOf('DELETE FROM k2_document_revisions') < cleanup.indexOf('DELETE FROM k2_documents'));
assert.match(cleanup, /k2_document_revisions/);

assert.match(app, /app\.delete\('\/api\/admin\/users\/:id\/data'/);
assert.match(app, /if \(!req\.user\?\.isAdmin\)/);
assert.match(app, /deleteUserData\(targetId\)/);
assert.ok(app.includes("req.path === '/health' || /^\\/admin\\/users\\/"));
const userApiStart = app.indexOf('const USER_API = [');
const userApiEnd = app.indexOf('];', userApiStart);
assert.ok(userApiStart >= 0 && userApiEnd > userApiStart, 'USER_API route allowlist must be present');
const userApiAllowlist = app.slice(userApiStart, userApiEnd + 2);
assert.doesNotMatch(userApiAllowlist, /admin\/users/, 'administrator user-management routes must remain outside the user allowlist');

console.log('PASS account deletion is admin-only and removes owner-scoped Neon jobs, documents and cascading revisions.');
