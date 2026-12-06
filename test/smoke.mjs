import { spawn } from 'node:child_process';

if (!process.env.TEST_DATABASE_URL) {
  console.log('SKIP smoke tests: set TEST_DATABASE_URL to a disposable Neon test branch.');
  process.exit(0);
}

const PORT = 3999;
const BASE = `http://127.0.0.1:${PORT}`;
const server = spawn(process.execPath, ['src/server.js'], {
  env: { ...process.env, PORT: String(PORT), DATABASE_URL: process.env.TEST_DATABASE_URL, K2X_ACCESS_KEY: 'test-key', K2X_AUTO_SEED: 'true', GEMINI_API_KEY: '', GROQ_API_KEY: '', AI_PROVIDER: 'auto' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
server.stdout.on('data', (d) => (output += d.toString()));
server.stderr.on('data', (d) => (output += d.toString()));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  throw new Error(`Server did not start.
${output}`);
}

const headers = { 'Content-Type': 'application/json', 'x-k2-x-key': 'test-key' };
let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`PASS  ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${name}${detail ? ' :: ' + detail : ''}`);
  }
}

async function post(url, body) {
  const res = await fetch(`${BASE}${url}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
}

async function get(url) {
  const res = await fetch(`${BASE}${url}`, { headers });
  return { status: res.status, data: await res.json() };
}

try {
  await waitForReady();

  // 1. Auth lock
  const locked = await fetch(`${BASE}/api/stats`);
  check('access key locks the API', locked.status === 401);
  const unlocked = await fetch(`${BASE}/api/health`);
  check('health is reachable without the key', unlocked.status === 200);

  // 2. Seed knowledge + grounded answer
  const seedStats = await get('/api/stats');
  check('starter knowledge is seeded', seedStats.data.docs >= 5, JSON.stringify(seedStats.data));

  const answer = await post('/api/ask', { question: 'How do I connect a GitHub repository to K2-X?' });
  check('answers from the seeded knowledge base', answer.data.grounded === true, answer.data.answer);
  check('answer cites sources', Array.isArray(answer.data.sources) && answer.data.sources.length > 0);
  check('confidence is reported', typeof answer.data.confidence === 'number' && answer.data.confidence > 0);

  // 3. Unknown question is refused instead of hallucinated
  const unknown = await post('/api/ask', { question: 'What is the airspeed velocity of a lugubrious zucchini?' });
  check('refuses when the database has no answer', unknown.data.grounded === false && unknown.data.sources.length === 0);

  // 4. Add custom knowledge and retrieve it
  const added = await post('/api/knowledge', {
    title: 'K2-X launch code',
    source: 'manual:secrets',
    content: 'The K2-X launch code is CRIMSON-FEATHER-42. The backup launch code is NIGHT-WING-7.',
  });
  check('adds a document', added.status === 201 && added.data.created === 1);

  const found = await post('/api/ask', { question: 'What is the K2-X launch code?' });
  check('retrieves newly added knowledge', /CRIMSON-FEATHER-42/.test(found.data.answer), found.data.answer);
  check('new answer is grounded with a source', found.data.grounded === true);

  // 5. Feedback learning changes the stored boost
  const chunkId = found.data.sources[0].chunkId;
  const fb = await post('/api/feedback', { question: 'What is the K2-X launch code?', chunkId, verdict: 'up' });
  check('records helpful feedback', fb.data.ok === true && fb.data.stats.up >= 1);

  const boosted = await get('/api/knowledge?q=launch+code');
  check('feedback lifts the source boost', boosted.data.items[0].boost > 0, JSON.stringify(boosted.data.items[0]));

  // 6. Teach + alias
  const taught = await post('/api/teach', {
    question: 'Who is the release captain?',
    answer: 'Maya is the release captain for December.',
    alias: true,
  });
  check('teaches a fact', taught.status === 201);

  const recall = await post('/api/ask', { question: 'Who is the release captain?' });
  check('taught fact is recalled', /Maya/.test(recall.data.answer), recall.data.answer);

  const alias = await post('/api/aliases', { term: 'deploy', expansion: 'release pipeline' });
  check('creates a query alias', alias.status === 201 && alias.data.term === 'deploy');

  await post('/api/knowledge', {
    title: 'Release pipeline notes',
    source: 'manual:release',
    content: 'Our release pipeline runs on Tuesdays and requires two approvals before shipping.',
  });
  const aliasAnswer = await post('/api/ask', { question: 'How does deploy work?' });
  check('alias expands the query to matching documents', /release pipeline/i.test(aliasAnswer.data.answer), aliasAnswer.data.answer);

  // 7. Delete
  const list = await get('/api/knowledge?q=launch+code');
  const del = await fetch(`${BASE}/api/knowledge/${list.data.items[0].id}`, { method: 'DELETE', headers });
  check('deletes a document', del.status === 200);
  const afterDelete = await post('/api/ask', { question: 'What is the Crimson Feather launch code?' });
  check('deleted knowledge is no longer used', afterDelete.data.grounded === false, afterDelete.data.answer);

  // 8. Export + stats
  const exp = await get('/api/export');
  check('exports a backup', Array.isArray(exp.data.knowledge) && exp.data.knowledge.length > 0);

  // 9. Persistent document library, import, revision history and exports
  const imported = await post('/api/documents/import', {
    filename: 'smoke-document.txt',
    mimeType: 'text/plain',
    base64: Buffer.from('Original smoke-test document.').toString('base64'),
  });
  const documentId = imported.data.documentId;
  check('imports a plain-text document', imported.status === 201 && documentId && imported.data.content === 'Original smoke-test document.');

  const updatedDocument = await fetch(`${BASE}/api/documents/${documentId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ title: 'Smoke test document', content: 'Revised smoke-test document.', format: 'markdown' }),
  });
  check('saves an edit and creates a revision', updatedDocument.status === 200);

  const revisions = await get(`/api/documents/${documentId}/revisions`);
  check('lists earlier document revisions', revisions.status === 200 && revisions.data.items.length >= 1);

  const queuedJob = await post('/api/documents/generate', {
    topic: 'A short smoke-test report', documentType: 'report', audience: 'general reader', depth: 'concise', format: 'markdown',
  });
  check('queues long-running document generation', queuedJob.status === 202 && queuedJob.data.jobId);
  let jobState = null;
  for (let attempt = 0; attempt < 20; attempt++) {
    const polled = await get('/api/jobs/' + queuedJob.data.jobId);
    jobState = polled.data;
    if (jobState.status === 'failed' || jobState.status === 'completed') break;
    await sleep(150);
  }
  check('reports background job completion or failure', jobState?.status === 'failed' && /No generative model/i.test(jobState.error || ''), JSON.stringify(jobState));

  const originalRevision = revisions.data.items[0];
  const restored = await post(`/api/documents/${documentId}/restore/${originalRevision.id}`, {});
  check('restores an earlier document revision', restored.status === 200 && restored.data.content === 'Original smoke-test document.');

  const pdfExport = await fetch(`${BASE}/api/document/export/pdf`, {
    method: 'POST', headers,
    body: JSON.stringify({ title: 'Smoke PDF', content: '# Smoke PDF\\n\\nPDF output test.' }),
  });
  const pdfBytes = Buffer.from(await pdfExport.arrayBuffer());
  check('exports a PDF document', pdfExport.status === 200 && pdfBytes.subarray(0, 4).toString() === '%PDF');

  const docxExport = await fetch(`${BASE}/api/document/export/docx`, {
    method: 'POST', headers,
    body: JSON.stringify({ title: 'Smoke DOCX', content: '# Smoke DOCX\\n\\nDOCX output test.' }),
  });
  const docxBytes = Buffer.from(await docxExport.arrayBuffer());
  check('exports a DOCX document', docxExport.status === 200 && docxBytes.subarray(0, 2).toString() === 'PK');

  const removedDocument = await fetch(`${BASE}/api/documents/${documentId}`, { method: 'DELETE', headers });
  check('deletes a document and its revisions', removedDocument.status === 200);

  // 10. Static UI
  const home = await fetch(`${BASE}/`);
  const html = await home.text();
  check('serves the web UI', home.status === 200 && html.includes('K2-X AI'));
  const css = await fetch(`${BASE}/styles.css`);
  check('serves the stylesheet', css.status === 200);

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
} catch (err) {
  failures += 1;
  console.error('TEST ERROR:', err.message);
} finally {
  server.kill('SIGTERM');
  await sleep(300);
  process.exit(failures === 0 ? 0 : 1);
                                                                                           }
