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
  saveDocument,
  createDocumentJob,
  updateDocumentJob,
  getDocumentJob,
  listDocuments,
  getDocument,
  deleteDocument,
  deleteUserData,
  listDocumentRevisions,
  getDocumentRevision,
  sources,
  stats,
  updateKnowledgeContent,
  upsertBySource,
} from './db.js';
import { answerQuestion } from './answers.js';
import { fetchRepoDocs } from './github.js';
import { seed } from './seed.js';
import { aiStatus } from './ai.js';
import { generateDocument, editDocument, analyzeDocument, compareDocuments } from './document-engine.js';
import { sendPdf, sendDocx, extractDocument } from './document-io.js';
import { understandRequest } from './intent.js';
import { search } from './retrieval.js';
import { researchWeb } from './web-research.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const ACCESS_KEY = String(process.env.K2X_ACCESS_KEY || '').trim();

export async function createApp() {
  const app = express();
  const jobControllers = new Map();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // A 25 MB file becomes about 33.4 MB when base64-encoded in JSON.
  app.use(express.json({ limit: '36mb' }));

  // Optional single-user lock. Set K2X_ACCESS_KEY on Render to protect your instance.
  app.use('/api', (req, res, next) => {
    if (!ACCESS_KEY) return next();
    // This admin-only account cleanup route uses a verified Supabase administrator
    // bearer token in the next middleware; the optional shared instance key is not
    // a second authorization mechanism for this narrowly scoped server-to-server call.
    if (req.path === '/health' || /^\/admin\/users\/[0-9a-f-]+\/data$/i.test(req.path)) return next();
    const supplied = req.get('x-k2-x-key');
    if (supplied && supplied === ACCESS_KEY) return next();
    res.status(401).json({ error: 'Locked. Enter the K2-X access key.' });
  });

  const SUPABASE_URL = String(process.env.SUPABASE_URL || 'https://qfkbvwtpbjqodaqlhixu.supabase.co');
  const SUPABASE_ANON_KEY = String(process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_vkfzBl6G_SCY62baatQ1ig_qb1IDnXF').trim();
  // Permanent K2-X administrator. This is matched only against a verified
  // Supabase Auth identity, never against client-provided profile data.
  const ADMIN_EMAIL = 'k210209.studios@gmail.com';
  const USER_API = [
    /^\/health$/,
    /^\/me$/,
    /^\/research$/,
    /^\/documents(?:\/.*)?$/,
    /^\/jobs\/\d+(?:\/cancel)?$/,
    /^\/document\/(?:edit|analyze|compare|export\/(?:pdf|docx|markdown|md|txt)|pdf)$/
  ];

  // Every API operation (except health) requires a real, verified Studio account.
  // The client-supplied user ID is never trusted; identity comes from Supabase Auth.
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health') return next();
    try {
      const authorization = req.get('authorization') || '';
      const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1] || '';
      if (!token) return res.status(401).json({ error: 'Sign in to your Studio account to continue.' });
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        return res.status(503).json({ error: 'Account authentication is not configured on this K2-X deployment.' });
      }
      const permissionResponse = await fetch(SUPABASE_URL + '/functions/v1/studio-admin/authz', {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, Origin: 'https://k2-x.onrender.com' },
        signal: AbortSignal.timeout(10000),
      });
      if (!permissionResponse.ok) {
        const status = permissionResponse.status === 403 ? 403 : 401;
        return res.status(status).json({ error: 'Your Studio session is invalid, expired, or not verified.' });
      }
      const permission = await permissionResponse.json();
      if (!permission.user_id) return res.status(401).json({ error: 'Could not verify your Studio account.' });

      // Verify the account email directly with Supabase Auth. This ensures
      // the permanent admin address works even if the admin role flag is stale.
      const identityResponse = await fetch(SUPABASE_URL + '/auth/v1/user', {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(10000),
      });
      if (!identityResponse.ok) return res.status(401).json({ error: 'Your Studio identity could not be verified.' });
      const identity = await identityResponse.json();
      if (!identity.id || identity.id !== permission.user_id) {
        return res.status(401).json({ error: 'Your Studio account identity did not match.' });
      }
      const verifiedEmail = String(identity.email || '').trim().toLowerCase();
      req.user = {
        id: permission.user_id,
        email: verifiedEmail,
        isAdmin: permission.is_admin === true || verifiedEmail === ADMIN_EMAIL,
      };
      const userRoute = USER_API.some(pattern => pattern.test(req.path));
      if (!userRoute && !req.user.isAdmin) return res.status(403).json({ error: 'This section is available to administrators only.' });
      next();
    } catch (error) {
      console.error('[K2-X] Account verification failed:', error.message);
      res.status(503).json({ error: 'Account verification is temporarily unavailable. Please try again.' });
    }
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

  app.get('/api/me', (req, res) => res.json({ id: req.user.id, is_admin: Boolean(req.user.isAdmin) }));

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, name: 'K2-X AI', version: '3.0.0', locked: Boolean(ACCESS_KEY), ai: aiStatus(), time: new Date().toISOString() });
  });

  app.get('/api/stats', async (req, res) => {
    res.json(await stats());
  });

  // Public-source research for the browser's local model. The server retrieves source
  // metadata/excerpts only; document generation and reasoning remain in the user's browser.
  app.post('/api/research', async (req, res) => {
    try {
      const query = String(req.body?.query || '').trim();
      if (!query) return res.status(400).json({ error: 'A research subject is required.' });
      if (query.length > 400) return res.status(400).json({ error: 'Research subject is too long (400 characters maximum).' });
      const controller = new AbortController();
      req.on('aborted', () => controller.abort(new DOMException('Research request cancelled.', 'AbortError')));
      res.on('close', () => {
        if (!res.writableEnded) controller.abort(new DOMException('Research request cancelled.', 'AbortError'));
      });
      const result = await researchWeb(query, { limit: req.body?.limit || 8, signal: controller.signal });
      res.json(result);
    } catch (error) {
      res.status(502).json({ error: error.message || 'Online research is temporarily unavailable.' });
    }
  });

  // Document-first API: multi-stage creation, controlled editing, persistent versions and exports.
  app.get('/api/documents', async (req, res) => {
    res.json({ items: await listDocuments(req.user.id, { q: req.query.q || '', limit: req.query.limit || 40 }) });
  });

  app.post('/api/documents/generate', async (req, res) => {
    try {
      const topic = String(req.body?.topic || '').trim();
      if (!topic) return res.status(400).json({ error: 'Describe the subject of the document.' });
      if (topic.length > 3000) return res.status(400).json({ error: 'The document brief is too long (3,000 characters maximum).' });
      const requestedWords = req.body?.targetWords == null ? null : Number(req.body.targetWords);
      if (requestedWords != null && (!Number.isInteger(requestedWords) || requestedWords < 25 || requestedWords > 5000)) {
        return res.status(400).json({ error: 'Exact word counts must be whole numbers between 25 and 5,000.' });
      }
      const attachments = (Array.isArray(req.body?.attachments) ? req.body.attachments : []).slice(0, 3).map((item, index) => ({
        filename: String(item?.filename || 'Attached document ' + (index + 1)).slice(0, 180),
        content: String(item?.content || '').slice(0, 150000),
      })).filter((item) => item.content.trim());
      const attachmentCharacters = attachments.reduce((sum, item) => sum + item.content.length, 0);
      if (attachmentCharacters > 150000) return res.status(413).json({ error: 'Extracted attachment text must be 150,000 characters or smaller combined.' });
      const job = await createDocumentJob('generation', req.user.id);
      const db = req.app.locals.db;
      const body = {
        topic,
        documentType: req.body?.documentType || 'report',
        audience: req.body?.audience || 'general reader',
        depth: req.body?.depth || 'standard',
        format: req.body?.format || 'pdf',
        instructions: req.body?.instructions || '',
        targetWords: req.body?.targetWords != null && Number.isInteger(Number(req.body.targetWords)) ? Number(req.body.targetWords) : null,
        attachments,
        useInternet: req.body?.useInternet === true,
      };
      const controller = new AbortController();
      jobControllers.set(String(job.id), controller);
      res.status(202).json({ jobId: job.id, status: job.status, progress: job.progress, step: job.step });
      setImmediate(async () => {
        try {
          await updateDocumentJob(job.id, req.user.id, { status: 'running', progress: 3, step: 'Searching connected knowledge' });
          const matches = await search(db, body.topic, { limit: 14 });
          const relevant = matches.filter((item) => item.coverage >= 0.14 && item.confidence >= 0.14).slice(0, 5);
          const webResearch = body.useInternet
            ? await researchWeb(body.topic, { limit: 8, signal: controller.signal })
            : { sources: [], sourceCount: 0 };
          const onlineSources = (webResearch.sources || []).slice(0, 5).map((source) => ({
            title: source.title, source: source.source, authors: source.authors || '',
            year: source.year || '', url: source.url, text: source.snippet || '',
          }));
          const knowledgeSources = relevant.map((item) => ({
            title: item.title, source: item.source, text: String(item.text || '').slice(0, 6500),
          }));
          const result = await generateDocument({
            ...body,
            providerChoice: req.body?.providerChoice === 'cloudflare' ? 'cloudflare' : 'auto',
            sources: [...onlineSources, ...knowledgeSources],
            targetWords: body.targetWords,
            signal: controller.signal,
            onProgress: ({ progress, step }) => updateDocumentJob(job.id, req.user.id, { status: 'running', progress, step }),
          });
          if (controller.signal.aborted) throw controller.signal.reason || new DOMException('Operation cancelled.', 'AbortError');
          await updateDocumentJob(job.id, req.user.id, { status: 'running', progress: 96, step: 'Saving finished document' });
          const saved = await saveDocument({ ownerId: req.user.id,
            title: result.title, content: result.content, format: result.format,
            sourceName: 'Generated by K2-X', note: 'Generated document',
          });
          await updateDocumentJob(job.id, req.user.id, {
            status: 'completed', progress: 100, step: 'Document ready', documentId: saved.id,
            result: {
              title: result.title, format: result.format, provider: result.provider,
              model: result.model, outline: result.outline, qualityReport: result.qualityReport,
              sourceCount: result.sourceCount, wordCount: result.wordCount,
              targetWords: result.targetWords || null, incomplete: result.status === 'incomplete', issues: result.issues || [],
              sources: relevant.map((item, index) => ({
                n: index + 1, chunkId: item.chunkId, title: item.title, source: item.source,
                relevance: Math.round(item.confidence * 100),
              })),
            },
          });
        } catch (error) {
          const cancelled = controller.signal.aborted || error?.name === 'AbortError';
          await updateDocumentJob(job.id, req.user.id, {
            status: cancelled ? 'cancelled' : 'failed',
            step: cancelled ? 'Generation cancelled' : 'Document generation failed',
            error: cancelled ? 'Stopped by user.' : (error.message || 'Document generation failed.'),
          });
        } finally {
          jobControllers.delete(String(job.id));
        }
      });
    } catch (error) {
      res.status(500).json({ error: error.message || 'Could not queue document generation.' });
    }
  });

  app.get('/api/jobs/:id', async (req, res) => {
    const job = await getDocumentJob(req.params.id, req.user.id);
    if (!job) return res.status(404).json({ error: 'Document job not found.' });
    const document = job.document_id ? await getDocument(job.document_id, req.user.id) : null;
    res.json({ ...job, document });
  });

  app.post('/api/jobs/:id/cancel', async (req, res) => {
    const job = await getDocumentJob(req.params.id, req.user.id);
    if (!job) return res.status(404).json({ error: 'Document job not found.' });
    const controller = jobControllers.get(String(job.id));
    if (!controller || ['completed', 'failed', 'cancelled'].includes(job.status)) {
      return res.status(409).json({ cancelled: false, status: job.status, message: 'This job is no longer running on this server instance.' });
    }
    controller.abort(new DOMException('Stopped by user.', 'AbortError'));
    res.json({ cancelled: true, status: 'cancelling' });
  });

  app.post('/api/documents/import', async (req, res) => {
    try {
      const imported = await extractDocument({
        filename: req.body?.filename,
        mimeType: req.body?.mimeType,
        base64: req.body?.base64,
      });
      const saved = await saveDocument({ ownerId: req.user.id,
        title: imported.title, content: imported.content, format: 'markdown',
        sourceName: imported.filename, note: 'Imported original document',
      });
      res.status(201).json({
        documentId: saved.id, title: saved.title, content: saved.content,
        format: saved.format, sourceName: saved.source_name,
        characters: imported.characters, truncated: imported.truncated,
      });
    } catch (error) {
      res.status(400).json({ error: error.message || 'Document import failed.' });
    }
  });

  app.post('/api/document/edit', async (req, res) => {
    try {
      const content = String(req.body?.content || '');
      const instructions = String(req.body?.instructions || '');
      const title = String(req.body?.title || 'Edited document').slice(0, 140);
      const referenceContent = String(req.body?.referenceContent || '').slice(0, 12000);
      if (!content.trim()) return res.status(400).json({ error: 'Upload or paste a document before editing.' });
      if (!instructions.trim()) return res.status(400).json({ error: 'Describe the changes K2-X should make.' });
      if (content.length > 150000) return res.status(400).json({ error: 'Document exceeds the 150,000 character limit.' });
      const job = await createDocumentJob('editing', req.user.id);
      const controller = new AbortController();
      jobControllers.set(String(job.id), controller);
      const documentOptions = {
        documentId: req.body?.documentId || null,
        title,
        newTitle: req.body?.newTitle || title,
        format: req.body?.format || 'markdown',
        sourceName: req.body?.sourceName || '',
      };
      res.status(202).json({ jobId: job.id, status: job.status, progress: job.progress, step: job.step });
      setImmediate(async () => {
        try {
          const result = await editDocument({
            content, instructions, title, mode: req.body?.mode || 'preserve', referenceContent,
            providerChoice: req.body?.providerChoice === 'cloudflare' ? 'cloudflare' : 'auto',
            signal: controller.signal,
            onProgress: ({ progress, step }) => updateDocumentJob(job.id, req.user.id, { status: 'running', progress, step }),
          });
          if (controller.signal.aborted) throw controller.signal.reason || new DOMException('Operation cancelled.', 'AbortError');
          await updateDocumentJob(job.id, req.user.id, { status: 'running', progress: 96, step: 'Saving revised document and version history' });
          const saved = await saveDocument({ ownerId: req.user.id,
            id: documentOptions.documentId, title: documentOptions.newTitle,
            content: result.content, format: documentOptions.format,
            sourceName: documentOptions.sourceName, note: instructions.slice(0, 280),
          });
          await updateDocumentJob(job.id, req.user.id, {
            status: 'completed', progress: 100, step: 'Revised document ready', documentId: saved.id,
            result: {
              title: saved.title, format: saved.format, summary: result.summary,
              changedSections: result.changedSections, totalSections: result.totalSections,
              changeScope: result.changeScope, changes: result.changes,
            },
          });
        } catch (error) {
          const cancelled = controller.signal.aborted || error?.name === 'AbortError';
          await updateDocumentJob(job.id, req.user.id, {
            status: cancelled ? 'cancelled' : 'failed',
            step: cancelled ? 'Editing cancelled' : 'Document editing failed',
            error: cancelled ? 'Stopped by user.' : (error.message || 'Document editing failed.'),
          });
        } finally {
          jobControllers.delete(String(job.id));
        }
      });
    } catch (error) {
      res.status(500).json({ error: error.message || 'Could not queue document editing.' });
    }
  });

  app.post('/api/document/analyze', async (req, res) => {
    try {
      const content = String(req.body?.content || '');
      const question = String(req.body?.question || '').trim();
      const title = String(req.body?.title || 'Document analysis').slice(0, 140);
      const referenceContent = String(req.body?.referenceContent || '').slice(0, 10000);
      if (!content.trim()) return res.status(400).json({ error: 'Document content is required.' });
      if (content.length > 150000) return res.status(400).json({ error: 'Document exceeds the 150,000 character limit.' });
      if (!question) return res.status(400).json({ error: 'Describe what K2-X should analyse.' });
      const job = await createDocumentJob('analysis', req.user.id);
      const controller = new AbortController();
      jobControllers.set(String(job.id), controller);
      res.status(202).json({ jobId: job.id, status: job.status, progress: job.progress, step: job.step });
      setImmediate(async () => {
        try {
          const result = await analyzeDocument({
            content, question, title, referenceContent, signal: controller.signal,
            providerChoice: req.body?.providerChoice === 'cloudflare' ? 'cloudflare' : 'auto',
            onProgress: ({ progress, step }) => updateDocumentJob(job.id, req.user.id, { status: 'running', progress, step }),
          });
          if (controller.signal.aborted) throw controller.signal.reason || new DOMException('Operation cancelled.', 'AbortError');
          const saved = await saveDocument({ ownerId: req.user.id,
            title: result.title, content: result.content, format: 'markdown',
            sourceName: 'K2-X document analysis', note: 'AI document analysis',
          });
          await updateDocumentJob(job.id, req.user.id, {
            status: 'completed', progress: 100, step: 'Analysis report ready', documentId: saved.id,
            result: { title: result.title, truncated: result.truncated },
          });
        } catch (error) {
          const cancelled = controller.signal.aborted || error?.name === 'AbortError';
          await updateDocumentJob(job.id, req.user.id, {
            status: cancelled ? 'cancelled' : 'failed',
            step: cancelled ? 'Analysis cancelled' : 'Document analysis failed',
            error: cancelled ? 'Stopped by user.' : (error.message || 'Document analysis failed.'),
          });
        } finally {
          jobControllers.delete(String(job.id));
        }
      });
    } catch (error) {
      res.status(500).json({ error: error.message || 'Could not queue document analysis.' });
    }
  });

  app.post('/api/document/compare', async (req, res) => {
    try {
      const documentA = String(req.body?.documentA || '');
      const documentB = String(req.body?.documentB || '');
      const focus = String(req.body?.focus || 'Compare the two documents.');
      if (!documentA.trim() || !documentB.trim()) return res.status(400).json({ error: 'Both documents are required for comparison.' });
      if (documentA.length > 150000 || documentB.length > 150000) return res.status(400).json({ error: 'Each document must be 150,000 characters or smaller.' });
      const job = await createDocumentJob('comparison', req.user.id);
      const controller = new AbortController();
      jobControllers.set(String(job.id), controller);
      res.status(202).json({ jobId: job.id, status: job.status, progress: job.progress, step: job.step });
      setImmediate(async () => {
        try {
          const result = await compareDocuments({
            documentA, documentB,
            providerChoice: req.body?.providerChoice === 'cloudflare' ? 'cloudflare' : 'auto',
            titleA: String(req.body?.titleA || 'Document A'),
            titleB: String(req.body?.titleB || 'Document B'),
            focus, signal: controller.signal,
            onProgress: ({ progress, step }) => updateDocumentJob(job.id, req.user.id, { status: 'running', progress, step }),
          });
          if (controller.signal.aborted) throw controller.signal.reason || new DOMException('Operation cancelled.', 'AbortError');
          const saved = await saveDocument({ ownerId: req.user.id,
            title: result.title, content: result.content, format: 'markdown',
            sourceName: 'K2-X document comparison', note: 'AI document comparison',
          });
          await updateDocumentJob(job.id, req.user.id, {
            status: 'completed', progress: 100, step: 'Comparison report ready', documentId: saved.id,
            result: { title: result.title, truncated: result.truncated },
          });
        } catch (error) {
          const cancelled = controller.signal.aborted || error?.name === 'AbortError';
          await updateDocumentJob(job.id, req.user.id, {
            status: cancelled ? 'cancelled' : 'failed',
            step: cancelled ? 'Comparison cancelled' : 'Document comparison failed',
            error: cancelled ? 'Stopped by user.' : (error.message || 'Document comparison failed.'),
          });
        } finally {
          jobControllers.delete(String(job.id));
        }
      });
    } catch (error) {
      res.status(500).json({ error: error.message || 'Could not queue document comparison.' });
    }
  });

  app.get('/api/documents/:id', async (req, res) => {
    const document = await getDocument(req.params.id, req.user.id);
    if (!document) return res.status(404).json({ error: 'Document not found.' });
    res.json(document);
  });

  app.patch('/api/documents/:id', async (req, res) => {
    try {
      const current = await getDocument(req.params.id, req.user.id);
      if (!current) return res.status(404).json({ error: 'Document not found.' });
      const saved = await saveDocument({ ownerId: req.user.id,
        id: req.params.id,
        title: req.body?.title ?? current.title,
        content: req.body?.content ?? current.content,
        format: req.body?.format ?? current.format,
        sourceName: current.source_name,
        note: 'Manual document edit',
      });
      res.json(saved);
    } catch (error) { res.status(400).json({ error: error.message }); }
  });

  app.get('/api/documents/:id/revisions', async (req, res) => {
    const document = await getDocument(req.params.id, req.user.id);
    if (!document) return res.status(404).json({ error: 'Document not found.' });
    res.json({ items: await listDocumentRevisions(req.params.id, req.user.id) });
  });

  app.post('/api/documents/:id/restore/:revisionId', async (req, res) => {
    const revision = await getDocumentRevision(req.params.id, req.params.revisionId, req.user.id);
    if (!revision) return res.status(404).json({ error: 'Revision not found.' });
    const restored = await saveDocument({ ownerId: req.user.id,
      id: req.params.id, title: revision.title, content: revision.content,
      format: revision.format, note: 'Restored revision ' + revision.id,
    });
    res.json({ documentId: restored.id, title: restored.title, content: restored.content, format: restored.format });
  });

  app.delete('/api/documents/:id', async (req, res) => {
    const deleted = await deleteDocument(req.params.id, req.user.id);
    if (!deleted) return res.status(404).json({ error: 'Document not found.' });
    res.json({ deleted: true });
  });

  app.post('/api/document/export/:format', async (req, res, next) => {
    try {
      const format = String(req.params.format || '').toLowerCase();
      const title = String(req.body?.title || 'K2-X Document').slice(0, 140);
      const content = String(req.body?.content || '');
      if (!content.trim()) return res.status(400).json({ error: 'Document content is required.' });
      if (content.length > 150000) return res.status(400).json({ error: 'Document exceeds 150,000 characters.' });
      if (format === 'pdf') return sendPdf(res, { title, content });
      if (format === 'docx') return await sendDocx(res, { title, content });
      if (format === 'markdown' || format === 'md' || format === 'txt') {
        const extension = format === 'md' ? 'md' : format;
        res.status(200);
        res.setHeader('Content-Type', extension === 'txt' ? 'text/plain; charset=utf-8' : 'text/markdown; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="' + title.replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-') + '.' + extension + '"');
        return res.send(content);
      }
      return res.status(400).json({ error: 'Unsupported export format. Use PDF, DOCX, Markdown or TXT.' });
    } catch (error) { next(error); }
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

      const parsed = understandRequest(question);
      let result;
      if (parsed.isDocument && !parsed.isEdit) {
        const matches = await search(req.app.locals.db, parsed.topic, { limit: 12 });
        const relevant = matches.filter((item) => item.coverage >= 0.14 && item.confidence >= 0.14).slice(0, 8);
        const generated = await generateDocument({
          topic: parsed.topic, documentType: parsed.type, audience: 'general reader',
          depth: 'standard', format: parsed.format, sources: relevant.map((item) => ({
            title: item.title, source: item.source, text: String(item.text || '').slice(0, 6500),
          })),
        });
        const saved = await saveDocument({ ownerId: req.user.id, title: generated.title, content: generated.content, format: generated.format, sourceName: 'Generated by K2-X', note: 'Generated from Tools workspace' });
        result = { ...generated, answer: generated.content, document: true, documentId: saved.id, documentTitle: generated.title, outputFormat: generated.format, sources: relevant, confidence: relevant[0] ? Math.round(relevant[0].confidence * 100) : 0, grounded: relevant.length > 0, ai: true, provider: generated.provider, model: generated.model };
      } else if (parsed.isEdit) {
        return res.status(400).json({ error: 'Use the Edit Document workspace and upload or open the source document first. K2-X will preserve the original text and structure.' });
      } else {
        result = await answerQuestion(req.app.locals.db, question, { context: lastUser, history });
      }
      await saveMessage('user', question);
      await saveMessage('assistant', result.answer || result.content || 'Document completed.');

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

  // Backwards-compatible endpoint used by earlier K2-X clients.
  app.post('/api/document/pdf', async (req, res, next) => {
    try {
      const title = String(req.body?.title || 'K2-X Document').slice(0, 140);
      const content = String(req.body?.content || '');
      if (!content.trim()) return res.status(400).json({ error: 'Document content is required.' });
      if (content.length > 150000) return res.status(400).json({ error: 'Document is too long to export (150,000 characters maximum).' });
      sendPdf(res, { title, content });
    } catch (err) { next(err); }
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

  // This route is deliberately excluded from USER_API and is administrator-only.
  // The caller must be a verified Studio administrator; only the target account's
  // Neon document library, revisions and jobs are removed.
  app.delete('/api/admin/users/:id/data', async (req, res) => {
    if (!req.user?.isAdmin) return res.status(403).json({ error: 'Administrator access required.' });
    const targetId = String(req.params.id || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId)) {
      return res.status(400).json({ error: 'A valid target account ID is required.' });
    }
    if (targetId === req.user.id) return res.status(400).json({ error: 'You cannot delete your own administrator data.' });
    try {
      const removed = await deleteUserData(targetId);
      return res.json({ success: true, ...removed });
    } catch (error) {
      console.error('[K2-X] Admin account-data cleanup failed:', error.message);
      return res.status(500).json({ error: 'K2-X account data could not be fully removed.' });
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
