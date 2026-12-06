import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addAlias,
  addKnowledge,
  clearMessages,
  deleteAlias,
  exportAll,
  getKnowledge,
  listAliases,
  listKnowledge,
  recentMessages,
  recordFeedback,
  removeKnowledge,
  pruneDocuBlendLegalFiles,
  saveMessage,
  sources,
  stats,
  updateKnowledgeContent,
  upsertBySource,
} from './db.js';
import { answerQuestion } from './answers.js';
import { fetchRepoDocs } from './github.js';
import { seed } from './seed.js';
import { aiStatus } from './ai.js';
import { sendPdf } from './documents.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const ACCESS_KEY = String(process.env.K2X_ACCESS_KEY || '').trim();

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '25mb' }));

  // Optional single-user lock. Set K2X_ACCESS_KEY on Render to protect your instance.
  app.use('/api', (req, res, next) => {
    if (!ACCESS_KEY) return next();
    if (req.path === '/health') return next();
    const supplied = req.get('x-k2-x-key') || req.query.key;
    if (supplied && supplied === ACCESS_KEY) return next();
    res.status(401).json({ error: 'Locked. Enter the K2-X access key.' });
  });

  if (process.env.K2X_AUTO_SEED !== 'false') await seed({ silent: true });
  const prunedFiles = await pruneDocuBlendLegalFiles();
  if (prunedFiles) console.log('[K2-X] Removed ' + prunedFiles + ' irrelevant Docu-Blend license files from retrieval.');

  // First boot: feed K2-X from the user's real Docu-Blend Studio source.
  // Run in the background so repository indexing never delays the web server health check.
  if (process.env.K2X_AUTO_IMPORT_DOCU !== 'false') {
    void (async () => {
      try {
        const indexed = (await sources()).some((row) =>
          row.source.startsWith('github:K-21O2O9/Docu-Blend-Studio/')
        );
        if (!indexed) {
          const learned = await fetchRepoDocs({
            repo: 'K-21O2O9/Docu-Blend-Studio',
            maxFiles: 120,
          });
          for (const doc of learned.docs) await upsertBySource(doc);
          console.log(`[K2-X] First knowledge feed: indexed ${learned.docs.length} Docu-Blend Studio files.`);
        }
      } catch (err) {
        console.warn('[K2-X] Docu-Blend Studio feed skipped:', err.message);
      }
    })();
  }

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, name: 'K2-X AI', version: '2.0.0', locked: Boolean(ACCESS_KEY), ai: aiStatus(), time: new Date().toISOString() });
  });

  app.get('/api/stats', async (req, res) => {
    res.json(await stats());
  });

  app.post('/api/ask', async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim();
      if (!question) return res.status(400).json({ error: 'Ask a question first.' });
      if (question.length > 4000) return res.status(400).json({ error: 'Question is too long (4000 chars max).' });

      const includeHistory = req.body?.history !== false;
      const prior = includeHistory ? await recentMessages(8) : [];
      const lastUser = prior.filter((m) => m.role === 'user').slice(-1)[0]?.content || '';
      const history = prior.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n');

      const result = await answerQuestion(req.app.locals.db, question, { context: lastUser, history });
      await saveMessage('user', question);
      await saveMessage('assistant', result.answer);

      res.json({
        ...result,
        question,
        learnedSources: result.sources.length,
        at: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/document/pdf', async (req, res, next) => {
    try {
      const title = String(req.body?.title || 'K2-X Document').slice(0, 140);
      const content = String(req.body?.content || '');
      if (!content.trim()) return res.status(400).json({ error: 'Document content is required.' });
      if (content.length > 100000) return res.status(400).json({ error: 'Document is too long to export (100,000 characters maximum).' });
      sendPdf(res, { title, content });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/knowledge', async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    res.json({
      items: await listKnowledge({ q: req.query.q || '', limit, offset }),
      sources: await sources(),
      total: (await stats()).docs,
    });
  });

  app.post('/api/knowledge', async (req, res) => {
    try {
      const docs = Array.isArray(req.body?.documents) ? req.body.documents : [req.body];
      const created = [];
      for (const doc of docs) {
        if (!doc || !String(doc.content || '').trim()) continue;
        const payload = {
          title: doc.title || 'Untitled note',
          source: doc.source || `manual:${Date.now()}`,
          kind: doc.kind || 'note',
          content: doc.content,
          trust: Number(doc.trust) || 1,
        };
        created.push(await (doc.replace ? upsertBySource(payload) : addKnowledge(payload)));
      }
      if (!created.length) return res.status(400).json({ error: 'Nothing to save: content is required.' });
      res.status(201).json({ created: created.length, items: created.map((d) => d && { id: d.id, title: d.title }) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/knowledge/:id', async (req, res) => {
    const row = await getKnowledge(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(row);
  });

  app.patch('/api/knowledge/:id', async (req, res) => {
    const row = await updateKnowledgeContent(Number(req.params.id), req.body || {});
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(row);
  });

  app.delete('/api/knowledge/:id', async (req, res) => {
    const ok = await removeKnowledge(Number(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Not found' });
    res.json({ deleted: true });
  });

  // Teach K2-X: a high-trust note plus a learned alias between the question and its answer.
  app.post('/api/teach', async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim();
      const answer = String(req.body?.answer || '').trim();
      if (!question || !answer) return res.status(400).json({ error: 'Both question and answer are required.' });

      const doc = await addKnowledge({
        title: `Taught: ${question.slice(0, 140)}`,
        source: 'taught',
        kind: 'qa',
        content: `Question: ${question}\n\nAnswer: ${answer}`,
        trust: 2.5,
      });
      if (req.body?.alias) await addAlias({ term: question, expansion: answer });
      res.status(201).json({ id: doc.id, title: doc.title, taught: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/feedback', async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim();
      const chunkId = Number(req.body?.chunkId) || null;
      const verdict = req.body?.verdict === 'up' ? 'up' : 'down';
      if (!question) return res.status(400).json({ error: 'Question is required.' });
      await recordFeedback({ question, chunkId, verdict });
      res.json({ ok: true, verdict, stats: (await stats()).feedback });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/aliases', async (req, res) => res.json({ items: await listAliases() }));

  app.post('/api/aliases', async (req, res) => {
    try {
      res.status(201).json(await addAlias({ term: req.body?.term, expansion: req.body?.expansion }));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/aliases/:id', async (req, res) => {
    const ok = await deleteAlias(Number(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Not found' });
    res.json({ deleted: true });
  });

  app.get('/api/export', async (req, res) => {
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="k2-x-knowledge-${stamp}.json"`);
    res.json(await exportAll());
  });

  app.post('/api/github/import', async (req, res) => {
    try {
      const repo = req.body?.repo;
      const token = String(req.body?.token || process.env.GITHUB_TOKEN || '').trim() || undefined;
      const maxFiles = Number(req.body?.maxFiles) || 40;
      const result = await fetchRepoDocs({ repo, token, maxFiles, branch: req.body?.branch });

      let imported = 0;
      for (const doc of result.docs) {
        await upsertBySource(doc);
        imported += 1;
      }

      res.json({
        repo: `${result.owner}/${result.repo}`,
        branch: result.branch,
        imported,
        truncated: result.truncated,
        note:
          imported === 0
            ? 'No readable text files were found in that repository.'
            : `Indexed ${imported} files. Ask K2-X about that repository now.`,
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/github/repos', async (req, res) => {
    const rows = (await sources()).filter((s) => s.source.startsWith('github:'));
    const repos = new Map();
    for (const row of rows) {
      const parts = row.source.split('/');
      const key = `${parts[0]}/br:${parts[1] || ''}`;
      const current = repos.get(key) || { repo: `${parts[0].replace('github:', '')}/${parts[1] || ''}`, files: 0, updated_at: 0 };
      current.files += row.docs;
      current.updated_at = Math.max(current.updated_at, row.updated_at);
      repos.set(key, current);
    }
    res.json({ items: [...repos.values()] });
  });

  app.post('/api/messages/clear', async (req, res) => {
    await clearMessages();
    res.json({ ok: true });
  });

  app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Unknown API route' });
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    res.status(500).json({ error: err.message || 'Server error' });
  });

  return app;
}
