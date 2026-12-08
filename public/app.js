/* K2-X v3 · Document Intelligence Workspace */
let currentIsAdmin = false;
let accessReady = false;
const state = { accessKey: localStorage.getItem('k2-x.key') || '', busy: false, currentDocument: null, pendingChanges: [], lastAnswer: null };
let activePdfExportController = null;
window.addEventListener('k2x:kill', () => {
  try { activePdfExportController?.abort(); } catch (_) {}
});
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

function toast(message, bad = false) {
  const el = $('#toast'); el.textContent = message; el.classList.toggle('bad', !!bad); el.classList.add('show');
  clearTimeout(el._timer); el._timer = setTimeout(() => el.classList.remove('show'), 3500);
}
async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  try { const session = JSON.parse(localStorage.getItem('k210209_studio_supabase_session_v1') || 'null'); if (session?.access_token) headers.Authorization = 'Bearer ' + session.access_token; } catch {}
  if (state.accessKey) headers['x-k2-x-key'] = state.accessKey;
  const response = await fetch(path, { ...options, headers });
  if (response.status === 401) {
    const firstError = await response.clone().json().catch(() => ({}));
    if (!String(firstError.error || '').toLowerCase().includes('locked')) {
      toast(firstError.error || 'Sign in to your Studio account to continue.', true);
      document.getElementById('k2id-launcher')?.click();
      throw new Error(firstError.error || 'Studio sign-in required.');
    }
    const key = prompt('This K2-X instance is locked. Enter your access key:');
    if (!key || !key.trim()) {
      localStorage.removeItem('k2-x.key');
      state.accessKey = '';
      window.location.assign('https://docu-blend-studio.onrender.com/');
      throw new Error('Access key required. Returning to Docu Blend Studio.');
    }
    state.accessKey = key.trim();
    localStorage.setItem('k2-x.key', state.accessKey);
    const retry = await fetch(path, { ...options, headers: { ...headers, 'x-k2-x-key': state.accessKey } });
    const retryData = await retry.json().catch(() => ({}));
    if (!retry.ok) {
      if (retry.status === 401 && String(retryData.error || '').toLowerCase().includes('locked')) {
        localStorage.removeItem('k2-x.key');
        state.accessKey = '';
        toast('That access key is not valid.', true);
      } else {
        toast(retryData.error || 'Sign in to your Studio account to continue.', true);
        document.getElementById('k2id-launcher')?.click();
      }
      throw new Error(retryData.error || 'Request failed (' + retry.status + ')');
    }
    return retryData;
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Request failed (' + response.status + ')');
  return data;
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
}
function inlineMarkdown(value) {
  const tick = String.fromCharCode(96);
  return escapeHtml(value)
    .replace(new RegExp(tick + '([^' + tick + ']+)' + tick, 'g'), '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}
function renderMarkdown(markdown) {
  return String(markdown || '').replace(/\r/g, '').split(/\n{2,}/).map((block) => {
    const value = block.trim(); if (!value) return '';
    const heading = /^(#{1,3})\s+([\s\S]+)$/.exec(value);
    if (heading) { const tag = 'h' + heading[1].length; return '<' + tag + '>' + inlineMarkdown(heading[2]) + '</' + tag + '>'; }
    if (/^\s*\|.*\|\s*$/m.test(value)) {
      const rows = value.split('\n').filter((line) => /^\s*\|/.test(line)).map((line) => line.split('|').slice(1,-1).map((cell) => cell.trim()));
      const visible = rows.filter((row) => !row.every((cell) => /^:?-{2,}:?$/.test(cell)));
      if (visible.length) return '<table>' + visible.map((row,i) => '<tr>' + row.map((cell) => {
        const tag = i === 0 ? 'th' : 'td'; return '<' + tag + '>' + inlineMarkdown(cell) + '</' + tag + '>';
      }).join('') + '</tr>').join('') + '</table>';
    }
    const lines = value.split('\n');
    if (lines.every((line) => /^\s*[-*+]\s+/.test(line))) return '<ul>' + lines.map((line) => '<li>' + inlineMarkdown(line.replace(/^\s*[-*+]\s+/,'')) + '</li>').join('') + '</ul>';
    if (lines.every((line) => /^\s*\d+[.)]\s+/.test(line))) return '<ol>' + lines.map((line) => '<li>' + inlineMarkdown(line.replace(/^\s*\d+[.)]\s+/,'')) + '</li>').join('') + '</ol>';
    if (lines.every((line) => /^\s*>/.test(line))) return '<blockquote>' + lines.map((line) => inlineMarkdown(line.replace(/^\s*>\s?/,''))).join('<br>') + '</blockquote>';
    const fence = String.fromCharCode(96).repeat(3);
    if (value.startsWith(fence) && value.endsWith(fence)) return '<pre><code>' + escapeHtml(value.slice(fence.length, -fence.length)) + '</code></pre>';
    return '<p>' + lines.map(inlineMarkdown).join('<br>') + '</p>';
  }).join('');
}

/* Navigation and health */
function showTab(name) {
  const selectedTab = $$('.tab').find((tab) => tab.dataset.tab === name);
  const selectedPanel = document.getElementById('panel-' + name);
  if (!selectedTab || !selectedPanel) {
    toast('This section is not available right now. Please refresh K2-X.', true);
    return false;
  }
  if (selectedTab.dataset.adminOnly === 'true' && !currentIsAdmin) {
    toast('This section is available to administrators only.', true);
    return false;
  }

  // Keep the selected tab and its matching panel in sync.
  $$('.tab').forEach((tab) => {
    const active = tab === selectedTab;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.setAttribute('tabindex', active ? '0' : '-1');
  });
  $$('.panel').forEach((panel) => {
    const active = panel === selectedPanel;
    panel.classList.toggle('active', active);
    panel.hidden = !active;
  });

  try {
    if (name === 'documents') loadDocuments();
    if (name === 'knowledge') loadKnowledge();
    if (name === 'github') loadRepos();
    if (name === 'learn') { loadAliases(); loadStats(); }
  } catch (error) {
    console.error('[K2-X] Section initialisation failed:', name, error);
    toast('The section opened, but its data could not be loaded.', true);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
  return true;
}

// Delegated click handling also covers tabs added or restored later.
document.addEventListener('click', (event) => {
  const tab = event.target.closest?.('.tab[data-tab]');
  if (!tab) return;
  event.preventDefault();
  showTab(tab.dataset.tab);
});
async function checkHealth() {
  try {
    const data = await api('/api/health');
    $('#dot').className = 'dot ok';
    const localReady = window.K2XLocalAI?.isReady?.();
    const serverReady = Boolean(data.ai?.ready);
    $('#statusText').textContent = (data.locked ? 'locked · ' : '') +
      (localReady ? 'local document AI active' : serverReady ? 'server document AI ready' : 'document tools ready · AI provider not configured');
  } catch {
    $('#dot').className = 'dot err';
    $('#statusText').textContent = 'document services offline';
  }
}

/* Document workspace */
function setCurrentDocument(data) {
  state.currentDocument = data ? { ...data } : null; state.pendingChanges = [];
  $('#docId').value = data?.documentId || data?.id || '';
  $('#docTitle').value = data?.title || ''; $('#docContent').value = data?.content || '';
  $('#charCount').textContent = (data?.content || '').length.toLocaleString() + ' characters';
  $('#docPreview').innerHTML = data?.content ? renderMarkdown(data.content) : '<p class="muted">The document preview will appear here.</p>';
  $('#docBadge').textContent = data ? (data.localDraft ? 'LOCAL DRAFT · UNSAVED' : (data.format || 'markdown').toUpperCase() + ' · Saved') : 'No document open';
  if (data?.format && $('#docExportFormat').querySelector('option[value="' + data.format + '"]')) $('#docExportFormat').value = data.format;
  $('#docStatus').textContent = data
    ? (data.localDraft ? 'Created by the local K2-X model. Save changes to store a library copy, or export without uploading.' : (data.sourceName || data.source_name || 'K2-X document') + ' · ID ' + (data.documentId || data.id || ''))
    : 'Generate a document or import an existing file to begin.';
  $('#editorHeading').textContent = data ? (data.localDraft ? 'Local draft: ' : 'Editing: ') + (data.title || 'Untitled document') : 'Document editor';
  $('#docChanges').hidden = true; $('#docQuality').hidden = true; $('#docHistory').hidden = true; $('#comparePanel').hidden = true;
}
function updatePreview() {
  const content = $('#docContent').value; $('#charCount').textContent = content.length.toLocaleString() + ' characters';
  $('#docPreview').innerHTML = content ? renderMarkdown(content) : '<p class="muted">The document preview will appear here.</p>';
}
$('#docContent').addEventListener('input', updatePreview);
function showQuality(report, metadata = '') {
  const box = $('#docQuality'); box.hidden = false; box.textContent = (metadata ? metadata + '\n\n' : '') + (report || 'No editorial review report was returned.');
}
function showComparison(before, after) {
  const box = $('#comparePanel'); box.hidden = false;
  box.innerHTML = '<h3>Original and revised document</h3><p class="muted tiny">Review the text before saving or exporting. Use section-level controls to reject individual edits.</p><div class="compare-columns"><div><b>Original</b><pre>' + escapeHtml(before) + '</pre></div><div><b>Revised</b><pre>' + escapeHtml(after) + '</pre></div></div>';
}
function renderPendingChanges() {
  const box = $('#docChanges'); if (!state.pendingChanges.length) { box.hidden = true; return; }
  box.hidden = false; box.innerHTML = '<h3>Review section changes</h3><p class="muted tiny">AI changes are applied. Accept each section or reject it to restore the original passage.</p>';
  state.pendingChanges.forEach((change, index) => {
    const item = document.createElement('div'); item.className = 'change-item';
    const details = document.createElement('details'); const summary = document.createElement('summary');
    summary.textContent = 'Section ' + change.section + ' · Review before / after';
    const before = document.createElement('pre'); before.textContent = 'ORIGINAL\n' + change.before;
    const after = document.createElement('pre'); after.textContent = 'REVISED\n' + change.after;
    details.append(summary,before,after);
    const buttons = document.createElement('div'); buttons.className = 'change-buttons';
    const accept = document.createElement('button'); accept.className = 'secondary compact'; accept.textContent = 'Accept';
    accept.addEventListener('click', () => { state.pendingChanges.splice(index,1); renderPendingChanges(); });
    const reject = document.createElement('button'); reject.className = 'danger'; reject.textContent = 'Reject and restore original';
    reject.addEventListener('click', async () => {
      const current = $('#docContent').value; const position = current.indexOf(change.after);
      if (position < 0) { toast('Could not safely locate this exact section. No change was made.',true); return; }
      $('#docContent').value = current.slice(0,position) + change.before + current.slice(position + change.after.length);
      updatePreview(); state.pendingChanges.splice(index,1); renderPendingChanges();
      try { await saveCurrentDocument(true); toast('Section restored to its original wording.'); }
      catch (error) { toast(error.message,true); }
    });
    buttons.append(accept,reject); item.append(details,buttons); box.appendChild(item);
  });
}
function createStoppedError() {
  const error = new Error('Stopped by user.');
  error.name = 'AbortError';
  return error;
}

async function waitForDocumentJob(jobId, onUpdate, signal) {
  while (true) {
    if (signal?.aborted) throw signal.reason || createStoppedError();
    await new Promise((resolve, reject) => {
      const timer = setTimeout(done, 1200);
      function done() {
        signal?.removeEventListener('abort', abort);
        resolve();
      }
      function abort() {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        reject(signal?.reason || createStoppedError());
      }
      signal?.addEventListener('abort', abort, { once: true });
    });
    const job = await api('/api/jobs/' + encodeURIComponent(jobId), { signal });
    if (typeof onUpdate === 'function') onUpdate(job);
    if (job.status === 'completed') return job;
    if (job.status === 'failed') throw new Error(job.error || 'The document operation failed.');
    if (job.status === 'cancelled') throw createStoppedError();
    if (!['queued', 'running'].includes(job.status)) throw new Error('Unexpected document job status: ' + job.status);
  }
}

async function resolveDocumentAIMode() {
  const selectedConnection = localStorage.getItem('k2x.ai.connection') || $('#aiConnection')?.value || 'local';

  if (selectedConnection === 'local') {
    if (window.K2XLocalAI?.isReady?.()) return 'local';
    throw new Error('On-device AI is selected. Download and activate a local model first, or choose Cloudflare in the Connection setting.');
  }

  if (selectedConnection === 'cloudflare') {
    let health;
    try {
      health = await api('/api/health');
    } catch (error) {
      throw new Error('Cloudflare AI could not be reached. Check your connection and try again. ' + (error.message || ''));
    }
    if (!health?.ai?.ready || !health.ai.configured?.includes('Cloudflare Workers AI')) {
      throw new Error('Cloudflare Workers AI is not configured as the active server provider. Check the Cloudflare credentials and AI_PROVIDER setting on Render.');
    }
    return 'server';
  }

  throw new Error('Choose a valid AI connection mode.');
}

async function runServerDocumentJob(endpoint, payload, onProgress, signal) {
  const queued = await api(endpoint, {
    method: 'POST',
    body: JSON.stringify(payload),
    signal
  });
  if (!queued?.jobId) throw new Error('K2-X did not return a server job identifier.');

  const cancelQueuedJob = () => {
    api('/api/jobs/' + encodeURIComponent(queued.jobId) + '/cancel', {
      method: 'POST',
      body: JSON.stringify({})
    }).catch((error) => console.warn('K2-X server job cancellation failed:', error));
  };
  if (signal?.aborted) {
    cancelQueuedJob();
    throw signal.reason || createStoppedError();
  }
  signal?.addEventListener('abort', cancelQueuedJob, { once: true });
  try {
    return await waitForDocumentJob(queued.jobId, (job) => {
      if (typeof onProgress === 'function') {
        onProgress({
          progress: Number(job.progress),
          message: job.step || job.status || 'Working on the K2-X server…'
        });
      }
    }, signal);
  } finally {
    signal?.removeEventListener('abort', cancelQueuedJob);
  }
}

// Identifies the current generation so an older, cancelled or superseded run can
// never write progress or results over a newer operation.
let generationOperationId = 0;

async function generateFromBrief(event) {
  event.preventDefault();
  const topic = $('#docTopic').value.trim();
  if (!topic) return toast('Describe the document you need.', true);
  if (createAttachmentsBusy) return toast('Wait for the reference documents to finish extracting, then create your document.', true);
  const operationId = ++generationOperationId;
  const isCurrent = () => operationId === generationOperationId;
  activePdfExportController = new AbortController();
  const button = $('#createBtn');
  button.disabled = true;
  button.textContent = 'Preparing AI…';
  $('#docStatus').textContent = 'Checking the best available document engine for this browser…';

  const progress = $('#docGenerationProgress');
  const progressLabel = $('#docGenerationLabel');
  const progressPercent = $('#docGenerationPercent');
  if (progress) progress.value = 0;
  if (progressLabel) progressLabel.textContent = 'Preparing document…';
  if (progressPercent) progressPercent.textContent = '0%';
  try {
    const aiMode = await resolveDocumentAIMode();
    button.textContent = aiMode === 'local' ? 'Creating with local AI…' : 'Creating with server AI…';
    const referenceText = attachmentText(createAttachments);
    $('#docStatus').textContent = aiMode === 'local'
      ? 'The selected model will plan, write and review this document on your device.'
      : 'K2-X server AI is preparing your document.';

    const onProgress = (update) => {
      if (!isCurrent()) return;
      const message = typeof update === 'string' ? update : (update?.message || 'Generating document…');
      const percent = typeof update === 'object' && Number.isFinite(update?.progress) ? Math.max(0, Math.min(99, update.progress)) : null;
      $('#docStatus').textContent = message;
      if (progressLabel) progressLabel.textContent = message;
      if (percent !== null && progress) {
        progress.value = percent;
        if (progressPercent) progressPercent.textContent = Math.round(percent) + '%';
      }
    };

    let result;
    if (aiMode === 'local') {
      result = await window.K2XLocalAI.createDocument({
        topic,
        documentType: $('#docType').value,
        audience: $('#docAudience').value,
        depth: $('#docLength').value,
        format: $('#docFormat').value,
        instructions: $('#docRequirements').value.trim(),
        referenceText,
        useInternet: $('#docUseInternet')?.checked !== false,
        onProgress
      });
    } else {
      const job = await runServerDocumentJob('/api/documents/generate', {
        topic,
        providerChoice: 'cloudflare',
        documentType: $('#docType').value,
        audience: $('#docAudience').value,
        depth: $('#docLength').value,
        format: $('#docFormat').value,
        instructions: $('#docRequirements').value.trim(),
        attachments: createAttachments,
        useInternet: $('#docUseInternet')?.checked !== false
      }, onProgress, activePdfExportController?.signal);
      if (!job.document?.content) throw new Error('The server job finished without returning the generated document.');
      result = {
        title: job.document.title || job.result?.title || topic,
        content: job.document.content,
        format: job.document.format || $('#docFormat').value,
        wordCount: Number(job.result?.wordCount) || job.document.content.trim().split(/\s+/).filter(Boolean).length,
        targetWords: Number(job.result?.targetWords) || null,
        sourceCount: Number(job.result?.sourceCount) || 0,
        qualityReport: String(job.result?.qualityReport || ''),
        incomplete: Boolean(job.result?.incomplete),
        researchNotice: 'Generated by the configured K2-X server provider.',
        serverDocument: job.document
      };
    }
    if (!isCurrent()) return;

    if (aiMode === 'server') {
      const saved = result.serverDocument;
      setCurrentDocument({
        ...saved,
        id: saved.id || saved.documentId,
        documentId: saved.id || saved.documentId,
        sourceName: saved.source_name || saved.sourceName || 'K2-X server AI',
        localDraft: false
      });
    } else {
      setCurrentDocument({
        title: result.title, content: result.content, format: result.format,
        sourceName: 'K2-X Local AI', localDraft: true
      });
    }
    const wordSummary = result.wordCount.toLocaleString() + (result.targetWords ? ' of ' + result.targetWords.toLocaleString() + ' requested' : '') + ' words';
    $('#docBadge').textContent = aiMode === 'server'
      ? (result.incomplete ? 'SERVER DOCUMENT · REVIEW NEEDED' : 'SERVER DOCUMENT · SAVED')
      : (result.incomplete ? 'LOCAL DRAFT · REVIEW NEEDED' : 'LOCAL DRAFT · UNSAVED');
    $('#docStatus').textContent = (result.incomplete
      ? 'Draft preserved · ' + wordSummary + '. K2-X could not satisfy every requirement; review the quality report before exporting.'
      : 'Created with ' + (aiMode === 'local' ? (window.K2XLocalAI.activeTier || 'local AI') : 'K2-X server AI') + '. ' + wordSummary + ' · ' + result.sourceCount + ' research sources. Save or export when ready.');
    showQuality(result.qualityReport, (aiMode === 'local' ? 'Generated on this device' : 'Generated on K2-X server') + ' · ' + result.sourceCount + ' research sources retrieved · ' + (result.researchNotice || ''));
    if (progress) progress.value = 100;
    if (progressPercent) progressPercent.textContent = result.incomplete ? 'Incomplete' : '100%';
    if (progressLabel) progressLabel.textContent = result.incomplete
      ? 'Draft preserved · requirements not fully met'
      : 'Document content generated, validated and reviewed.';
    if (result.incomplete) toast('Draft preserved, but the requested word count was not fully met. Review before exporting.', true);
    if (result.format === 'pdf') {
      try {
        $('#docStatus').textContent = 'Creating your PDF file…';
        const headers = { 'Content-Type': 'application/json' };
        if (state.accessKey) headers['x-k2-x-key'] = state.accessKey;
        const response = await fetch('/api/document/export/pdf', {
          method: 'POST',
          headers,
          signal: activePdfExportController?.signal,
          body: JSON.stringify({ title: result.title, content: result.content })
        });
        if (!response.ok) {
          const detail = await response.text().catch(() => '');
          throw new Error(detail.slice(0, 240) || 'PDF export failed (' + response.status + ').');
        }
        const blob = await response.blob();
        const signature = new TextDecoder().decode(await blob.slice(0, 4).arrayBuffer());
        if (signature !== '%PDF' || blob.size < 500) throw new Error('The export service did not return a valid PDF file.');
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = (result.title || 'K2-X-document').replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() + '.pdf';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        $('#docStatus').textContent = 'PDF created successfully · ' + blob.size.toLocaleString() + ' bytes. Your editable draft is also open below.';
        toast('Your professional PDF has been generated.');
      } catch (pdfError) {
        if (pdfError?.name === 'AbortError') throw pdfError;
        $('#docStatus').textContent = 'Document text was generated and is open in the editor, but PDF export failed: ' + pdfError.message;
        toast('Document created, but PDF export failed: ' + pdfError.message, true);
      }
    } else {
      toast(aiMode === 'local' ? 'Document created by the local K2-X model. Review before use.' : 'Document created by K2-X server AI. Review before use.');
    }
  } catch (error) {
    if (!isCurrent()) return;
    const stopped = error?.name === 'AbortError' || /stopped by user/i.test(error?.message || '');
    const message = stopped ? 'Generation stopped. The model has been deactivated.' : error.message;
    $('#docStatus').textContent = message;
    if (progressLabel) progressLabel.textContent = stopped ? 'STOPPED · model deactivated' : 'FAILED · ' + message;
    if (progressPercent) progressPercent.textContent = stopped ? 'Stopped' : 'Failed';
    if (progress) progress.setAttribute('aria-valuetext', (stopped ? 'Stopped' : 'Generation failed') + ': ' + message);
    toast(message, !stopped);
  } finally {
    if (isCurrent()) {
      activePdfExportController = null;
      button.disabled = false;
      button.innerHTML = 'Create with AI <span aria-hidden="true">→</span>';
    }
  }
}
$('#createForm').addEventListener('submit',generateFromBrief);
function readFileAsDataUrl(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected file.')); reader.readAsDataURL(file);
  });
}
let pdfJsPromise;
let mammothPromise;

async function extractPdfLocally(file, report) {
  if (!pdfJsPromise) {
    pdfJsPromise = import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs');
  }
  const pdfjs = await pdfJsPromise;
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  let characters = 0;
  const limit = 150000;
  for (let pageNumber = 1; pageNumber <= pdf.numPages && characters < limit; pageNumber++) {
    if (typeof report === 'function') report('Extracting PDF text · page ' + pageNumber + ' of ' + pdf.numPages + '…');
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items.map((item) => typeof item.str === 'string' ? item.str : '').filter(Boolean).join(' ');
    pages.push('## Page ' + pageNumber + '\n\n' + text);
    characters += text.length;
  }
  const text = pages.join('\n\n');
  return { text: text.slice(0, limit), truncated: characters > limit || pdf.numPages > pages.length, pages: pdf.numPages };
}

async function extractDocxLocally(file, report) {
  if (!mammothPromise) mammothPromise = import('https://esm.sh/mammoth@1.9.0?bundle');
  if (typeof report === 'function') report('Loading the DOCX text extractor…');
  const module = await mammothPromise;
  const mammoth = module.default || module;
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return { text: String(result.value || '').slice(0, 150000), truncated: String(result.value || '').length > 150000 };
}

async function extractPlainTextLocally(file) {
  let text = await file.text();
  const extension = (file.name.split('.').pop() || '').toLowerCase();
  if (extension === 'html' || extension === 'htm' || file.type === 'text/html') {
    const parsed = new DOMParser().parseFromString(text, 'text/html');
    parsed.querySelectorAll('script,style,noscript').forEach((node) => node.remove());
    text = parsed.body?.textContent || parsed.documentElement?.textContent || '';
  }
  return { text: text.slice(0, 150000), truncated: text.length > 150000 };
}

let pptxZipPromise;
let xlsxParserPromise;

async function extractPptxLocally(file, report) {
  if (!pptxZipPromise) pptxZipPromise = import('https://esm.sh/jszip@3.10.1?bundle');
  if (typeof report === 'function') report('Reading PowerPoint slides…');
  const module = await pptxZipPromise;
  const JSZip = module.default || module;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const names = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => Number(a.match(/slide(\d+)/i)?.[1]) - Number(b.match(/slide(\d+)/i)?.[1]));
  if (!names.length) throw new Error('No readable slides were found in this PowerPoint file.');
  const sections = [];
  let total = 0;
  for (let index = 0; index < names.length && total < 150000; index++) {
    if (typeof report === 'function') report('Extracting PowerPoint slide ' + (index + 1) + ' of ' + names.length + '…');
    const xml = await zip.file(names[index]).async('string');
    const parsed = new DOMParser().parseFromString(xml, 'application/xml');
    if (parsed.querySelector('parsererror')) throw new Error('The PowerPoint file contains invalid slide data.');
    const paragraphs = Array.from(parsed.getElementsByTagNameNS('*', 'p'));
    const lines = paragraphs.map((paragraph) =>
      Array.from(paragraph.getElementsByTagNameNS('*', 't')).map((node) => node.textContent || '').join('')
    ).filter(Boolean);
    const content = lines.join('\n');
    sections.push('## Slide ' + (index + 1) + '\n\n' + content);
    total += content.length;
  }
  const text = sections.join('\n\n').slice(0, 150000);
  return { text, truncated: total > 150000 || names.length > sections.length, pages: names.length };
}

async function extractXlsxLocally(file, report) {
  if (!xlsxParserPromise) xlsxParserPromise = import('https://esm.sh/xlsx@0.18.5?bundle');
  if (typeof report === 'function') report('Reading Excel workbook…');
  const module = await xlsxParserPromise;
  const XLSX = module.default || module;
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const sections = [];
  let total = 0;
  for (const sheetName of workbook.SheetNames || []) {
    if (total >= 150000) break;
    if (typeof report === 'function') report('Extracting worksheet: ' + sheetName);
    const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName], { blankrows: false });
    sections.push('## Worksheet: ' + sheetName + '\n\n' + csv);
    total += csv.length;
  }
  const text = sections.join('\n\n').slice(0, 150000);
  return { text, truncated: total > 150000, sheets: (workbook.SheetNames || []).length };
}

function extractRtfText(value) {
  return String(value || '')
    .replace(/\\'[0-9a-f]{2}/gi, (match) => String.fromCharCode(parseInt(match.slice(2), 16)))
    .replace(/\\par[d]?\b/g, '\n')
    .replace(/\\tab\b/g, '\t')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\\\\/g, '\\')
    .trim();
}

async function extractDocumentLocally(file, report) {
  const extension = (file.name.split('.').pop() || '').toLowerCase();
  if (file.size > 25 * 1024 * 1024) throw new Error('Each file must be 25 MB or smaller.');
  if (extension === 'pdf' || file.type === 'application/pdf') return extractPdfLocally(file, report);
  if (extension === 'docx' || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return extractDocxLocally(file, report);
  if (extension === 'pptx') return extractPptxLocally(file, report);
  if (extension === 'xlsx') return extractXlsxLocally(file, report);
  if (extension === 'rtf') {
    const result = extractRtfText(await file.text());
    return { text: result.slice(0, 150000), truncated: result.length > 150000 };
  }
  const supported = ['txt','md','markdown','csv','tsv','json','html','htm','xml','log','yml','yaml'];
  if (!supported.includes(extension) && !file.type.startsWith('text/')) {
    throw new Error('Unsupported file type. Use PDF, DOCX, PPTX, XLSX, RTF, TXT, Markdown, CSV, TSV, JSON, HTML, XML or YAML.');
  }
  return extractPlainTextLocally(file);
}

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 150000;
let createAttachments = [];
let createAttachmentsBusy = false;
let editReferenceAttachment = null;
let editReferenceBusy = false;

function attachmentText(items) {
  return (items || []).map((item, index) =>
    '[ATTACHED DOCUMENT ' + (index + 1) + ': ' + item.filename + ']\n' + item.content
  ).join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
}

async function extractAttachmentFiles(fileList, report, maxFiles = 3) {
  const files = Array.from(fileList || []);
  if (!files.length) return [];
  if (files.length > maxFiles) throw new Error('Attach no more than ' + maxFiles + ' documents at once.');
  const totalBytes = files.reduce((sum, file) => sum + Number(file.size || 0), 0);
  if (totalBytes > MAX_IMPORT_BYTES) throw new Error('Attachments must be 25 MB or smaller combined.');
  const output = [];
  let consumed = 0;
  for (const file of files) {
    if (!file.size) throw new Error(file.name + ' is empty.');
    if (typeof report === 'function') report('Reading ' + file.name + '…');
    const result = await extractDocumentLocally(file, report);
    const content = String(result.text || '').trim();
    if (!content) throw new Error('No readable text was found in ' + file.name + '. Scanned PDFs and image-only documents need OCR first.');
    const remaining = Math.max(0, MAX_EXTRACTED_CHARS - consumed);
    const bounded = content.slice(0, remaining);
    if (!bounded) break;
    output.push({ filename: file.name, content: bounded, truncated: Boolean(result.truncated || content.length > bounded.length) });
    consumed += bounded.length;
  }
  if (!output.length) throw new Error('No readable document text was extracted.');
  return output;
}

function describeAttachments(items) {
  return (items || []).map((item) => item.filename + (item.truncated ? ' (text shortened)' : '')).join(', ');
}

$('#docCreateAttachments').addEventListener('change', async (event) => {
  const status = $('#docCreateAttachmentStatus');
  const clear = $('#docCreateClearAttachments');
  createAttachments = [];
  createAttachmentsBusy = true;
  clear.disabled = true;
  status.textContent = 'Extracting attached reference documents on this device…';
  try {
    createAttachments = await extractAttachmentFiles(event.target.files, (message) => { status.textContent = message; }, 3);
    status.textContent = createAttachments.length + ' reference document(s) ready: ' + describeAttachments(createAttachments) + '. Their extracted text will be supplied to the selected AI model.';
    clear.disabled = false;
  } catch (error) {
    createAttachments = [];
    status.textContent = error.message;
    clear.disabled = true;
    toast(error.message, true);
  } finally {
    createAttachmentsBusy = false;
    clear.disabled = createAttachments.length === 0;
  }
});
$('#docCreateClearAttachments').addEventListener('click', () => {
  createAttachments = [];
  $('#docCreateAttachments').value = '';
  $('#docCreateAttachmentStatus').textContent = 'No reference documents attached.';
  $('#docCreateClearAttachments').disabled = true;
});

$('#localAiReferenceUpload').addEventListener('change', async (event) => {
  const status = $('#localAiReferenceStatus');
  const file = event.target.files?.[0];
  if (!file) return;
  const runButton = $('#localAiRun');
  const wasRunDisabled = runButton.disabled;
  runButton.disabled = true;
  try {
    status.textContent = 'Extracting ' + file.name + '…';
    const [item] = await extractAttachmentFiles([file], (message) => { status.textContent = message; }, 1);
    $('#localAiReference').value = item.content;
    status.textContent = file.name + (item.truncated ? ' · extracted text shortened to fit the model context.' : ' · attached and ready.');
    $('#localAiReference').dispatchEvent(new Event('input', { bubbles: true }));
  } catch (error) {
    status.textContent = error.message;
    toast(error.message, true);
  } finally {
    event.target.value = '';
    runButton.disabled = wasRunDisabled;
  }
});
$('#localAiAttachCurrent').addEventListener('click', () => {
  const current = $('#docContent').value.trim();
  if (!current) {
    toast('Import or open a document in the editor first.', true);
    return;
  }
  $('#localAiReference').value = current.slice(0, 150000);
  $('#localAiReferenceStatus').textContent = 'Current editor document attached as the second reference.';
  $('#localAiReference').dispatchEvent(new Event('input', { bubbles: true }));
});

$('#editReferenceUpload').addEventListener('change', async (event) => {
  const status = $('#editReferenceStatus');
  const clear = $('#editReferenceClear');
  const file = event.target.files?.[0];
  if (!file) return;
  editReferenceAttachment = null;
  editReferenceBusy = true;
  clear.disabled = true;
  try {
    status.textContent = 'Extracting ' + file.name + '…';
    const [item] = await extractAttachmentFiles([file], (message) => { status.textContent = message; }, 1);
    editReferenceAttachment = item;
    status.textContent = file.name + (item.truncated ? ' · text shortened to fit the model context.' : ' · reference ready.');
    clear.disabled = false;
  } catch (error) {
    status.textContent = error.message;
    toast(error.message, true);
  } finally {
    editReferenceBusy = false;
    clear.disabled = !editReferenceAttachment;
  }
});
$('#editReferenceClear').addEventListener('click', () => {
  editReferenceAttachment = null;
  $('#editReferenceUpload').value = '';
  $('#editReferenceStatus').textContent = 'No editing reference attached.';
  $('#editReferenceClear').disabled = true;
});

$('#docUpload').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) {
    toast('Files must be 25 MB or smaller.', true);
    event.target.value = '';
    return;
  }
  $('#docImportStatus').textContent = 'Extracting document text locally…';
  try {
    const result = await extractDocumentLocally(file, (message) => {
      $('#docImportStatus').textContent = message;
    });
    if (!result.text.trim()) {
      throw new Error('No selectable text was found. Scanned or image-only PDFs need OCR, which is not enabled yet.');
    }
    const title = file.name.replace(/\.[^.]+$/, '').slice(0, 140) || 'Imported document';
    setCurrentDocument({
      title,
      content: result.text,
      format: 'markdown',
      sourceName: 'Local import: ' + file.name,
      localDraft: true
    });
    $('#docBadge').textContent = 'LOCAL IMPORT · UNSAVED';
    $('#docImportStatus').textContent =
      result.text.length.toLocaleString() + ' characters extracted on this device from ' + file.name +
      (result.truncated ? ' · text shortened to 150,000 characters' : '') +
      '. The original file has not been uploaded.';
    toast('Document extracted locally. Activate a model to analyse or edit it.');
  } catch (error) {
    $('#docImportStatus').textContent = error.message;
    toast(error.message, true);
  } finally {
    event.target.value = '';
  }
});
$('#editForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const original = $('#docContent').value;
  const instructions = $('#editInstructions').value.trim();
  if (editReferenceBusy) return toast('Wait for the editing reference to finish extracting.', true);
  if (!original.trim()) return toast('Open or create a document before editing.', true);
  if (!instructions) return toast('Describe the changes you want K2-X to make.', true);
  const button = $('#editBtn');
  button.disabled = true;
  button.textContent = 'Preparing AI…';
  activePdfExportController = new AbortController();
  try {
    const aiMode = await resolveDocumentAIMode();
    button.textContent = aiMode === 'local' ? 'Editing locally…' : 'Editing on server…';
    const onProgress = (update) => {
      const message = typeof update === 'string' ? update : (update?.message || 'Editing document…');
      $('#docStatus').textContent = message;
      button.textContent = message.length > 32 ? message.slice(0, 29) + '…' : message;
    };
    let result;
    if (aiMode === 'local') {
      result = await window.K2XLocalAI.editDocument({
        content: original,
        instructions,
        mode: $('#editMode').value,
        referenceContent: editReferenceAttachment?.content || '',
        useInternet: $('#docUseInternet')?.checked !== false,
        onProgress
      });
    } else {
      const job = await runServerDocumentJob('/api/document/edit', {
        providerChoice: 'cloudflare',
        documentId: $('#docId').value || null,
        title: $('#docTitle').value.trim() || 'Edited document',
        newTitle: $('#docTitle').value.trim() || 'Edited document',
        sourceName: state.currentDocument?.sourceName || state.currentDocument?.source_name || 'K2-X server AI edit',
        format: state.currentDocument?.format || 'markdown',
        content: original,
        instructions,
        referenceContent: editReferenceAttachment?.content || '',
        mode: $('#editMode').value
      }, onProgress, activePdfExportController.signal);
      if (!job.document?.content) throw new Error('The server edit finished without returning the revised document.');
      setCurrentDocument(job.document);
      result = {
        content: job.document.content,
        summary: job.result?.summary || 'The document was revised by K2-X server AI.',
        changedSections: Number(job.result?.changedSections) || 0,
        totalSections: Number(job.result?.totalSections) || 0,
        changes: Array.isArray(job.result?.changes) ? job.result.changes : []
      };
    }

    $('#docContent').value = result.content;
    updatePreview();
    state.pendingChanges = result.changes || [];
    renderPendingChanges();
    showComparison(original, result.content);
    showQuality(result.summary, 'Edited with ' + (aiMode === 'local' ? (window.K2XLocalAI.activeTier || 'K2-X Local AI') : 'K2-X server AI') + ' · ' + result.changedSections + ' of ' + result.totalSections + ' parts changed.');
    $('#docBadge').textContent = aiMode === 'server' ? 'SERVER REVISION · SAVED' : 'LOCAL REVISION · UNSAVED';
    $('#docStatus').textContent = result.summary + (aiMode === 'server'
      ? ' This server-side revision has been saved to your K2-X library.'
      : ' Save changes to keep this revision in your library.');
    $('#editInstructions').value = '';
    toast(aiMode === 'local' ? 'Local AI edits are ready. Review the changes before saving.' : 'Server AI edits are ready. Review the changes before saving.');
  } catch (error) {
    toast(error.message, true);
  } finally {
    activePdfExportController = null;
    button.disabled = false;
    button.textContent = 'Apply AI edits';
  }
});
async function saveCurrentDocument(silent = false) {
  const id = $('#docId').value;
  const title = $('#docTitle').value.trim() || 'Untitled document';
  const content = $('#docContent').value;
  const format = state.currentDocument?.format || $('#docFormat').value || 'markdown';
  if (!content.trim()) throw new Error('There is no document content to save.');

  let result;
  if (!id) {
    const safeName = title.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 80) || 'k2x-document';
    const bytes = new TextEncoder().encode(content);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const dataUrl = 'data:text/markdown;base64,' + btoa(binary);
    result = await api('/api/documents/import', {
      method: 'POST',
      body: JSON.stringify({ filename: safeName + '.md', mimeType: 'text/markdown', base64: dataUrl })
    });
    if (format !== 'markdown' && result.documentId) {
      result = await api('/api/documents/' + encodeURIComponent(result.documentId), {
        method: 'PATCH',
        body: JSON.stringify({ title, content, format })
      });
    }
    setCurrentDocument(result);
    $('#docStatus').textContent = 'Saved to your K2-X document library.';
    $('#docBadge').textContent = (result.format || format).toUpperCase() + ' · SAVED';
  } else {
    result = await api('/api/documents/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: JSON.stringify({ title, content, format })
    });
    state.currentDocument = result;
    $('#docStatus').textContent = 'Saved · Updated ' + new Date(Number(result.updated_at)).toLocaleString();
    $('#docBadge').textContent = (result.format || 'markdown').toUpperCase() + ' · Saved';
  }
  if (!silent) toast('Document saved to the K2-X library.');
  return result;
}
$('#saveDocBtn').addEventListener('click',async()=>{try{await saveCurrentDocument();}catch(error){toast(error.message,true);}});
async function exportCurrentDocument() {
  if (activePdfExportController) return toast('An export is already running.', true);
  const format = $('#docExportFormat').value.toLowerCase();
  const title = $('#docTitle').value.trim() || 'K2-X Document';
  const content = $('#docContent').value;
  const button = $('#exportDocBtn');
  if (!content.trim()) return toast('There is no document content to export.', true);

  const controller = new AbortController();
  activePdfExportController = controller;
  const originalLabel = button?.textContent || 'Export';
  if (button) {
    button.disabled = true;
    button.textContent = 'Preparing…';
  }
  $('#docStatus').textContent = 'Preparing ' + format.toUpperCase() + ' export…';

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (state.accessKey) headers['x-k2-x-key'] = state.accessKey;
    const response = await fetch('/api/document/export/' + encodeURIComponent(format), {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({ title, content }),
    });
    if (response.status === 401) {
      const key = prompt('Enter your K2-X access key:');
      if (key) {
        state.accessKey = key.trim();
        localStorage.setItem('k2-x.key', state.accessKey);
        activePdfExportController = null;
        return await exportCurrentDocument();
      }
      throw new Error('Locked. Access key required.');
    }
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || 'Export failed (' + response.status + ').');
    }

    $('#docStatus').textContent = 'Validating the generated file…';
    const blob = await response.blob();
    if (!blob || blob.size === 0) throw new Error('The export returned an empty file. Your document has been preserved; try again.');
    const signature = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
    if (format === 'pdf') {
      const magic = String.fromCharCode(...signature.slice(0, 5));
      if (magic !== '%PDF-') throw new Error('The server response is not a valid PDF file. No download was started.');
    } else if (format === 'docx') {
      if (signature[0] !== 0x50 || signature[1] !== 0x4b) {
        throw new Error('The server response is not a valid DOCX archive. No download was started.');
      }
    }
    if (controller.signal.aborted) throw new DOMException('Export cancelled.', 'AbortError');

    const safeName = title.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'k2-x-document';
    const extension = format === 'markdown' ? 'md' : format;
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = safeName + '.' + extension;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
    $('#docStatus').textContent = 'Export verified · ' + format.toUpperCase() + ' · ' + blob.size.toLocaleString() + ' bytes.';
    toast('Document exported and file integrity checked (' + format.toUpperCase() + ').');
  } catch (error) {
    if (error?.name === 'AbortError') {
      $('#docStatus').textContent = 'Export cancelled. Your document is preserved.';
      toast('Export cancelled.');
    } else {
      $('#docStatus').textContent = 'Export failed · ' + (error.message || 'Unknown error');
      toast(error.message || 'Export failed.', true);
    }
  } finally {
    if (activePdfExportController === controller) activePdfExportController = null;
    if (button) {
      button.disabled = false;
      button.textContent = originalLabel;
    }
  }
}
$('#exportDocBtn').addEventListener('click',()=>exportCurrentDocument().catch((error)=>toast(error.message,true)));

async function loadDocuments() {
  const list=$('#documentsList'); if(!list)return;
  try{
    const data=await api('/api/documents');
    if(!data.items?.length){list.innerHTML='<p class="muted small">No saved documents yet. Create a document or import a file in the Workspace.</p>';return;}
    list.innerHTML='';
    data.items.forEach((doc)=>{
      const row=document.createElement('div');row.className='item';const main=document.createElement('div');main.className='item-main';
      const name=document.createElement('div');name.className='t';name.textContent=doc.title;
      const meta=document.createElement('div');meta.className='item-meta';meta.textContent=(doc.format||'markdown').toUpperCase()+' · '+Number(doc.characters).toLocaleString()+' characters · Updated '+new Date(Number(doc.updated_at)).toLocaleDateString();
      main.append(name,meta);main.addEventListener('click',()=>openDocument(doc.id));
      const actions=document.createElement('div');const open=document.createElement('button');open.className='secondary compact';open.textContent='Open';open.addEventListener('click',()=>openDocument(doc.id));
      const remove=document.createElement('button');remove.className='danger';remove.textContent='Delete';
      remove.addEventListener('click',async()=>{
        if(!confirm('Delete this saved document and its revision history?'))return;
        try{await api('/api/documents/'+doc.id,{method:'DELETE'});toast('Document deleted.');loadDocuments();}
        catch(error){toast(error.message,true);}
      });
      actions.append(open,remove);row.append(main,actions);list.appendChild(row);
    });
  }catch(error){list.innerHTML='<p class="muted">'+escapeHtml(error.message)+'</p>';}
}
async function openDocument(id) {
  try{const data=await api('/api/documents/'+encodeURIComponent(id));setCurrentDocument(data);showTab('create');toast('Document opened.');}
  catch(error){toast(error.message,true);}
}
$('#refreshDocs').addEventListener('click',loadDocuments);
$('#historyBtn').addEventListener('click',async()=>{
  const id=$('#docId').value;if(!id)return toast('Save or import a document first.',true);
  try{
    const data=await api('/api/documents/'+encodeURIComponent(id)+'/revisions');const box=$('#docHistory');box.hidden=false;box.innerHTML='<h3>Version history</h3>';
    if(!data.items.length){box.innerHTML+='<p class="muted tiny">No previous revisions yet. Each edit or manual save creates a snapshot.</p>';return;}
    data.items.forEach((revision)=>{
      const row=document.createElement('div');row.className='history-row';const label=document.createElement('span');
      label.textContent=new Date(Number(revision.created_at)).toLocaleString()+' · '+revision.note;
      const restore=document.createElement('button');restore.className='secondary compact';restore.textContent='Restore';
      restore.addEventListener('click',async()=>{
        if(!confirm('Restore this revision? The current version will first be saved in history.'))return;
        try{const restored=await api('/api/documents/'+id+'/restore/'+revision.id,{method:'POST',body:'{}'});setCurrentDocument(restored);toast('Revision restored.');$('#docHistory').hidden=true;}
        catch(error){toast(error.message,true);}
      });
      row.append(label,restore);box.appendChild(row);
    });
  }catch(error){toast(error.message,true);}
});

/* Supporting knowledge query tool */
function appendToolMessage(text,role='bot'){
  const el=document.createElement('div');el.className='msg '+role;const bubble=document.createElement('div');bubble.className='bubble';
  bubble.textContent=text;el.appendChild(bubble);$('#chat').appendChild(el);window.scrollTo({top:document.body.scrollHeight,behavior:'smooth'});
}
async function ask(question) {
  const text = String(question || '').trim();
  if (!text || state.busy) return;
  const documentText = $('#docContent').value.trim();
  if (!documentText) return toast('Open a document first. K2-X Tools analyses documents; it is not a general chat bot.', true);

  state.busy = true;
  $('#sendBtn').disabled = true;
  $('#question').value = '';
  const welcome = $('#chat .welcome');
  if (welcome) welcome.remove();
  appendToolMessage(text, 'user');
  const waiting = document.createElement('div');
  waiting.className = 'msg bot';
  waiting.textContent = 'Preparing document analysis…';
  $('#chat').appendChild(waiting);
  activePdfExportController = new AbortController();

  try {
    const aiMode = await resolveDocumentAIMode();
    waiting.textContent = aiMode === 'local'
      ? 'The local model is analysing the open document…'
      : 'K2-X server AI is analysing the open document…';
    let answer;
    if (aiMode === 'local') {
      answer = await window.K2XLocalAI.analyzeDocument({
        content: documentText,
        question: text,
        useInternet: $('#docUseInternet')?.checked !== false,
        onProgress: (message) => { waiting.textContent = message; }
      });
    } else {
      const job = await runServerDocumentJob('/api/document/analyze', {
        content: documentText,
        providerChoice: 'cloudflare',
        question: text,
        title: $('#docTitle').value.trim() || 'Document analysis'
      }, (update) => { waiting.textContent = update.message || 'Analysing document…'; }, activePdfExportController.signal);
      answer = String(job.document?.content || '');
      if (!answer.trim()) throw new Error('The server analysis finished without returning a report.');
    }
    waiting.remove();
    appendToolMessage(answer || 'The model did not return an analysis.');
    state.lastAnswer = { answer, ai: true, provider: aiMode === 'local' ? 'K2-X Local AI' : 'K2-X server AI', model: aiMode === 'local' ? window.K2XLocalAI.activeTier : null };
  } catch (error) {
    waiting.remove();
    appendToolMessage('Document analysis failed: ' + error.message);
  } finally {
    activePdfExportController = null;
    state.busy = false;
    $('#sendBtn').disabled = false;
  }
}
$('#askForm').addEventListener('submit',(event)=>{event.preventDefault();ask($('#question').value);});
$('#question').addEventListener('keydown',(event)=>{if(event.key==='Enter'&&!event.shiftKey&&window.innerWidth>720){event.preventDefault();ask($('#question').value);}});
$$('.chip').forEach((chip)=>chip.addEventListener('click',()=>ask(chip.dataset.q)));

/* Knowledge library */
const fmtBytes=(n)=>Number(n)>1024?(Number(n)/1024).toFixed(1)+' KB':Number(n||0)+' B';
async function loadKnowledge(query=''){
  try{
    const data=await api('/api/knowledge?limit=100&q='+encodeURIComponent(query));const list=$('#kList');
    if(!data.items.length){list.innerHTML='<p class="muted small">No knowledge documents found.</p>';return;}
    list.innerHTML='';
    data.items.forEach((item)=>{
      const row=document.createElement('div');row.className='item';const info=document.createElement('div');
      const title=document.createElement('div');title.className='t';title.textContent=item.title;
      const source=document.createElement('div');source.className='s';source.textContent=item.source;
      const meta=document.createElement('div');meta.className='m';meta.textContent=item.chunk_count+' chunks · '+fmtBytes(item.size)+' · trust '+item.trust;
      info.append(title,source,meta);const remove=document.createElement('button');remove.className='danger';remove.textContent='Delete';
      remove.addEventListener('click',async()=>{
        if(!confirm('Delete this knowledge source?'))return;
        try{await api('/api/knowledge/'+item.id,{method:'DELETE'});toast('Knowledge source deleted.');loadKnowledge($('#kSearch').value.trim());}
        catch(error){toast(error.message,true);}
      });row.append(info,remove);list.appendChild(row);
    });
  }catch(error){$('#kList').textContent=error.message;}
}
$('#kAdd').addEventListener('click',async()=>{
  const title=$('#kTitle').value.trim();const content=$('#kContent').value.trim();if(!content)return toast('Paste reference material first.',true);
  try{
    await api('/api/knowledge',{method:'POST',body:JSON.stringify({title:title||'Untitled reference',source:$('#kSource').value.trim()||'manual',content})});
    $('#kTitle').value='';$('#kSource').value='';$('#kContent').value='';toast('Reference material added to knowledge.');loadKnowledge();
  }catch(error){toast(error.message,true);}
});
$('#kFile').addEventListener('change',async(event)=>{
  const file=event.target.files?.[0];if(!file)return;
  const button=$('#kAdd');const wasDisabled=button.disabled;button.disabled=true;
  try {
    const [item]=await extractAttachmentFiles([file],(message)=>toast(message),1);
    $('#kTitle').value=file.name.replace(/\.[^.]+$/,'');
    $('#kSource').value='file:'+file.name;
    $('#kContent').value=item.content;
    toast('Document extracted. Review the content and add it to knowledge.');
  } catch(error) {
    toast(error.message,true);
  } finally {
    event.target.value='';
    button.disabled=wasDisabled;
  }
});
let knowledgeSearchTimer;
$('#kSearch').addEventListener('input',(event)=>{
  clearTimeout(knowledgeSearchTimer);knowledgeSearchTimer=setTimeout(()=>loadKnowledge(event.target.value.trim()),280);
});

/* GitHub sources */
$('#ghImport').addEventListener('click',async()=>{
  const repo=$('#ghRepo').value.trim();if(!repo)return toast('Enter a repository as owner/name.',true);
  const button=$('#ghImport');button.disabled=true;$('#ghStatus').textContent='Reading repository and indexing eligible files…';
  try{
    const result=await api('/api/github/import',{method:'POST',body:JSON.stringify({
      repo,branch:$('#ghBranch').value.trim()||undefined,maxFiles:Number($('#ghMax').value)||60,token:$('#ghToken').value.trim()||undefined,
    })});
    $('#ghStatus').textContent=result.repo+' ('+result.branch+'): '+result.imported+' files indexed.'+(result.truncated?' File limit reached.':'');
    $('#ghToken').value='';toast('Repository indexing completed.');loadRepos();
  }catch(error){$('#ghStatus').textContent=error.message;toast(error.message,true);}
  finally{button.disabled=false;}
});
async function loadRepos(){
  try{
    const data=await api('/api/github/repos');const list=$('#ghList');
    if(!data.items.length){list.innerHTML='<p class="muted small">No repositories imported yet.</p>';return;}
    list.innerHTML=data.items.map((repo)=>'<div class="item"><div><div class="t">'+escapeHtml(repo.repo)+'</div><div class="m">'+repo.files+' files indexed · '+new Date(Number(repo.updated_at)).toLocaleString()+'</div></div></div>').join('');
  }catch(error){$('#ghList').textContent=error.message;}
}

/* Learning controls */
$('#tTeach').addEventListener('click',async()=>{
  const question=$('#tQuestion').value.trim();const answer=$('#tAnswer').value.trim();if(!question||!answer)return toast('Provide both a concept and approved information.',true);
  try{
    await api('/api/teach',{method:'POST',body:JSON.stringify({question,answer,alias:$('#tAlias').checked})});
    $('#tQuestion').value='';$('#tAnswer').value='';toast('Approved information saved to K2-X.');loadStats();loadAliases();
  }catch(error){toast(error.message,true);}
});
async function loadAliases(){
  try{
    const data=await api('/api/aliases');const list=$('#aliasList');
    if(!data.items.length){list.innerHTML='<p class="muted tiny">No terminology links yet.</p>';return;}list.innerHTML='';
    data.items.forEach((alias)=>{
      const row=document.createElement('div');row.className='item';const info=document.createElement('div');
      info.innerHTML='<div class="t">'+escapeHtml(alias.term)+'</div><div class="m">also search: '+escapeHtml(alias.expansion)+'</div>';
      const remove=document.createElement('button');remove.className='danger';remove.textContent='Remove';
      remove.addEventListener('click',async()=>{await api('/api/aliases/'+alias.id,{method:'DELETE'});loadAliases();});
      row.append(info,remove);list.appendChild(row);
    });
  }catch{/* Learning panel remains usable */}
}
$('#aAdd').addEventListener('click',async()=>{
  const term=$('#aTerm').value.trim();const expansion=$('#aExpansion').value.trim();if(!term||!expansion)return toast('Fill both terminology fields.',true);
  try{await api('/api/aliases',{method:'POST',body:JSON.stringify({term,expansion})});$('#aTerm').value='';$('#aExpansion').value='';toast('Terminology link saved.');loadAliases();}
  catch(error){toast(error.message,true);}
});
async function loadStats(){
  try{
    const data=await api('/api/stats');
    $('#stats').innerHTML=[
      ['docs',data.docs,'knowledge documents'],['chunks',data.chunks,'indexed passages'],['sources',data.sources,'knowledge sources'],
      ['feedback',data.feedback.up+'/'+data.feedback.total,'helpful feedback'],['lessons',data.lessons,'learned lessons'],['aliases',data.aliases,'terminology links'],
    ].map((entry)=>'<div class="stat"><b>'+escapeHtml(entry[1])+'</b><span>'+entry[2]+'</span></div>').join('');
  }catch{/* keep panel usable */}
}
$('#historyClear').addEventListener('click',async()=>{
  try{await api('/api/messages/clear',{method:'POST',body:'{}'});$('#chat').innerHTML='';toast('Tools history cleared.');}
  catch(error){toast(error.message,true);}
});

/* Initial state */
async function configureAccountAccess(){
  try { const me = await api('/api/me'); currentIsAdmin = me.is_admin === true; document.querySelectorAll('[data-admin-only="true"]').forEach(el => { el.hidden = !currentIsAdmin; el.style.display = currentIsAdmin ? '' : 'none'; }); if (!currentIsAdmin) showTab('create'); if(!accessReady){accessReady=true;loadDocuments();} }
  catch { document.querySelectorAll('[data-admin-only="true"]').forEach(el => { el.hidden = true; el.style.display = 'none'; }); }
}
configureAccountAccess();
window.addEventListener('k2id:session-updated', configureAccountAccess);
checkHealth();
setInterval(checkHealth,45000);

// Public UI bridge for optional browser-side modules (local AI).
window.K2XApp = Object.freeze({ api, toast, setCurrentDocument, updatePreview, showTab });
