/* K2-X AI frontend: vanilla JS, no build step, no API keys. */

const state = {
  accessKey: localStorage.getItem('k2-x.key') || '',
  history: [],
  lastAnswer: null,
  busy: false,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function toast(message, bad = false) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('bad', Boolean(bad));
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3200);
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.accessKey) headers['x-k2-x-key'] = state.accessKey;
  const res = await fetch(path, { ...options, headers });
  if (res.status === 401) {
    const key = prompt('This K2-X instance is locked. Enter your access key:');
    if (key) {
      state.accessKey = key.trim();
      localStorage.setItem('k2-x.key', state.accessKey);
      return api(path, options);
    }
    throw new Error('Locked. Access key required.');
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}

/* ---------- tabs ---------- */
function showTab(name) {
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $$('.panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${name}`));
  if (name === 'knowledge') loadKnowledge();
  if (name === 'github') loadRepos();
  if (name === 'learn') {
    loadAliases();
    loadStats();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

$$('.tab').forEach((tab) => tab.addEventListener('click', () => showTab(tab.dataset.tab)));

/* ---------- status ---------- */
async function checkHealth() {
  try {
    const data = await api('/api/health');
    $('#dot').className = 'dot ok';
    $('#statusText').textContent = (data.locked ? 'locked · ' : '') + (data.ai && data.ai.ready ? data.ai.provider + ' ready' : 'AI not configured');
  } catch {
    $('#dot').className = 'dot err';
    $('#statusText').textContent = 'offline';
  }
}

/* ---------- chat ---------- */
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function addUserMessage(text) {
  const el = document.createElement('div');
  el.className = 'msg user';
  el.innerHTML = `<div class="bubble">${escapeHtml(text)}</div>`;
  $('#chat').appendChild(el);
  scrollChat();
}

function addTyping() {
  const el = document.createElement('div');
  el.className = 'msg bot';
  el.id = 'typing';
  el.innerHTML = `<div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>`;
  $('#chat').appendChild(el);
  scrollChat();
  return el;
}

function addBotAnswer(data) {
  const el = document.createElement('div');
  el.className = 'msg bot';

  const conf = Number(data.confidence) || 0;
  const cls = conf >= 70 ? 'high' : conf >= 40 ? '' : 'low';
  const meta = `<div class="meta">
      <span class="confidence ${cls}">${data.ai ? escapeHtml(data.provider + ' · AI') : data.grounded ? conf + '% knowledge match' : 'no knowledge source'}</span>
      <span>${data.sources && data.sources.length ? data.sources.length + ' knowledge source' + (data.sources.length > 1 ? 's' : '') : 'general model knowledge'}</span>
    </div>`;

  const sources = (data.sources || [])
    .map(
      (s) => `<div class="source">
        <b>[${s.n}] ${escapeHtml(s.title || 'Untitled')}</b> <span>· ${s.relevance}%</span>
        <span class="path">${escapeHtml(s.source || '')}</span>
      </div>`
    )
    .join('');

  el.innerHTML = `
    <div class="bubble">${escapeHtml(data.answer)}</div>
    ${meta}
    ${sources ? `<div class="sources">${sources}</div>` : ''}
    <div class="actions">
      ${data.document ? '<button class="icon-btn" data-download="1">Download ' + (data.outputFormat === 'pdf' ? 'PDF' : data.outputFormat === 'txt' ? 'TXT' : 'Markdown') + '</button>' : ''}
      ${data.ai ? '<button class="icon-btn" data-remember="1">Remember answer</button>' : ''}
      <button class="icon-btn" data-fb="up">Helpful</button>
      <button class="icon-btn" data-fb="down">Wrong</button>
      <button class="icon-btn" data-teach="1">Teach K2-X</button>
    </div>`;

  const download = el.querySelector('[data-download]');
  if (download) download.addEventListener('click', async () => {
    try {
      const format = data.outputFormat || 'markdown';
      if (format === 'pdf') {
        const headers = { 'Content-Type': 'application/json' };
        if (state.accessKey) headers['x-k2-x-key'] = state.accessKey;
        const response = await fetch('/api/document/pdf', { method: 'POST', headers, body: JSON.stringify({ title: data.documentTitle || 'K2-X Document', content: data.answer || '' }) });
        if (!response.ok) { const error = await response.json().catch(() => ({})); throw new Error(error.error || 'PDF export failed.'); }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a'); link.href = url;
        link.download = (data.documentTitle || 'k2-x-document').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() + '.pdf';
        link.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
      } else {
        const extension = format === 'txt' ? 'txt' : 'md';
        const mime = format === 'txt' ? 'text/plain;charset=utf-8' : 'text/markdown;charset=utf-8';
        const blob = new Blob([data.answer || ''], { type: mime });
        const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url;
        link.download = (data.documentTitle || 'k2-x-document').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() + '.' + extension;
        link.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
      toast('Document exported.');
    } catch (error) { toast(error.message, true); }
  });
  const remember = el.querySelector('[data-remember]');
  if (remember) remember.addEventListener('click', async () => {
    remember.disabled = true;
    try {
      await api('/api/knowledge', {
        method: 'POST',
        body: JSON.stringify({
          title: (data.document ? 'Created document: ' : 'Learned answer: ') + (data.documentTitle || data.question || 'K2-X response'),
          source: 'learned:approved',
          kind: data.document ? 'document' : 'qa',
          trust: 1.6,
          content: 'User-approved K2-X learning.\n\nQuestion: ' + (data.question || '') + '\n\n' + (data.answer || ''),
        }),
      });
      remember.textContent = 'Remembered';
      remember.classList.add('on');
      toast('Saved to K2-X long-term knowledge.');
    } catch (error) {
      remember.disabled = false;
      toast(error.message, true);
    }
  });
  el.querySelector('[data-fb="up"]').addEventListener('click', (e) => sendFeedback(e.currentTarget, data, 'up'));
  el.querySelector('[data-fb="down"]').addEventListener('click', (e) => sendFeedback(e.currentTarget, data, 'down'));
  el.querySelector('[data-teach="1"]').addEventListener('click', () => {
    showTab('learn');
    $('#tQuestion').value = data.question || '';
    $('#tAnswer').focus();
  });

  $('#chat').appendChild(el);
  scrollChat();
  state.lastAnswer = data;
}

async function sendFeedback(btn, data, verdict) {
  try {
    const chunkId = data.sources && data.sources[0] ? data.sources[0].chunkId : null;
    await api('/api/feedback', {
      method: 'POST',
      body: JSON.stringify({ question: data.question || '', chunkId, verdict }),
    });
    btn.classList.add('on');
    toast(verdict === 'up' ? 'Learned: that source gets a boost.' : 'Noted: that source gets demoted.');
    loadStats();
  } catch (err) {
    toast(err.message, true);
  }
}

function scrollChat() {
  requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
}

async function ask(question) {
  const text = String(question || '').trim();
  if (!text || state.busy) return;
  state.busy = true;
  $('#sendBtn').disabled = true;
  $('#question').value = '';
  autoGrow($('#question'));

  const welcome = $('#chat .welcome');
  if (welcome) welcome.remove();

  addUserMessage(text);
  const typing = addTyping();

  try {
    const data = await api('/api/ask', {
      method: 'POST',
      body: JSON.stringify({ question: text, history: true }),
    });
    typing.remove();
    addBotAnswer({ ...data, question: text });
  } catch (err) {
    typing.remove();
    addBotAnswer({
      answer: `Request failed: ${err.message}`,
      confidence: 0,
      grounded: false,
      sources: [],
      question: text,
    });
  } finally {
    state.busy = false;
    $('#sendBtn').disabled = false;
  }
}

$('#askForm').addEventListener('submit', (e) => {
  e.preventDefault();
  ask($('#question').value);
  $('#question').focus();
});

$('#question').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 720) {
    e.preventDefault();
    ask($('#question').value);
  }
});

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 140) + 'px';
}

$('#question').addEventListener('input', () => autoGrow($('#question')));

$$('.chip').forEach((chip) => chip.addEventListener('click', () => ask(chip.dataset.q)));

/* ---------- knowledge ---------- */
const fmtBytes = (n) => (n > 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B');

async function loadKnowledge(q = '') {
  try {
    const data = await api(`/api/knowledge?limit=100&q=${encodeURIComponent(q)}`);
    const list = $('#kList');
    if (!data.items.length) {
      list.innerHTML = '<p class="muted">No documents yet. Add one above.</p>';
      return;
    }
    list.innerHTML = data.items
      .map(
        (item) => `<div class="item">
          <div>
            <div class="t">${escapeHtml(item.title)}</div>
            <div class="s">${escapeHtml(item.source)}</div>
            <div class="m">${item.chunk_count} chunk${item.chunk_count === 1 ? '' : 's'} · ${fmtBytes(item.size)} · trust ${item.trust}${
          item.boost ? ' · boost ' + item.boost.toFixed(2) : ''
        }</div>
          </div>
          <button class="danger" data-del="${item.id}">Delete</button>
        </div>`
      )
      .join('');
    list.querySelectorAll('[data-del]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this document?')) return;
        try {
          await api(`/api/knowledge/${btn.dataset.del}`, { method: 'DELETE' });
          toast('Deleted.');
          loadKnowledge($('#kSearch').value.trim());
        } catch (err) {
          toast(err.message, true);
        }
      })
    );
  } catch (err) {
    $('#kList').innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
  }
}

$('#kAdd').addEventListener('click', async () => {
  const title = $('#kTitle').value.trim();
  const content = $('#kContent').value.trim();
  const source = $('#kSource').value.trim() || 'manual';
  if (!content) return toast('Paste some content first.', true);
  try {
    await api('/api/knowledge', {
      method: 'POST',
      body: JSON.stringify({ title: title || 'Untitled note', source, content }),
    });
    $('#kTitle').value = '';
    $('#kContent').value = '';
    toast('Saved to your knowledge base.');
    loadKnowledge();
  } catch (err) {
    toast(err.message, true);
  }
});

$('#kFile').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (file.size > 4 * 1024 * 1024) return toast('File is larger than 4 MB.', true);
  const text = await file.text();
  $('#kTitle').value = file.name.replace(/\.[^.]+$/, '');
  $('#kSource').value = `file:${file.name}`;
  $('#kContent').value = text;
  toast('File loaded. Review it and press Add document.');
  e.target.value = '';
});

let searchTimer;
$('#kSearch').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadKnowledge(e.target.value.trim()), 250);
});

/* ---------- github ---------- */
$('#ghImport').addEventListener('click', async () => {
  const repo = $('#ghRepo').value.trim();
  if (!repo) return toast('Enter a repository as owner/name.', true);
  const btn = $('#ghImport');
  btn.disabled = true;
  $('#ghStatus').textContent = 'Reading repository and indexing files...';
  try {
    const data = await api('/api/github/import', {
      method: 'POST',
      body: JSON.stringify({
        repo,
        branch: $('#ghBranch').value.trim() || undefined,
        maxFiles: Number($('#ghMax').value) || 40,
        token: $('#ghToken').value.trim() || undefined,
      }),
    });
    $('#ghStatus').textContent = `${data.repo} (${data.branch}): ${data.imported} files indexed.${data.truncated ? ' File limit reached.' : ''}`;
    toast('Repository indexed.');
    loadRepos();
  } catch (err) {
    $('#ghStatus').textContent = err.message;
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
});

async function loadRepos() {
  try {
    const data = await api('/api/github/repos');
    const list = $('#ghList');
    if (!data.items.length) {
      list.innerHTML = '<p class="muted">Nothing imported yet.</p>';
      return;
    }
    list.innerHTML = data.items
      .map(
        (r) => `<div class="item"><div>
          <div class="t">${escapeHtml(r.repo)}</div>
          <div class="m">${r.files} file${r.files === 1 ? '' : 's'} indexed · ${new Date(r.updated_at).toLocaleString()}</div>
        </div></div>`
      )
      .join('');
  } catch (err) {
    $('#ghList').innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
  }
}

/* ---------- learn ---------- */
$('#tTeach').addEventListener('click', async () => {
  const question = $('#tQuestion').value.trim();
  const answer = $('#tAnswer').value.trim();
  if (!question || !answer) return toast('Both a question and an answer are needed.', true);
  try {
    await api('/api/teach', {
      method: 'POST',
      body: JSON.stringify({ question, answer, alias: $('#tAlias').checked }),
    });
    $('#tQuestion').value = '';
    $('#tAnswer').value = '';
    toast('Taught. Ask it now.');
    loadStats();
    loadAliases();
  } catch (err) {
    toast(err.message, true);
  }
});

async function loadAliases() {
  try {
    const data = await api('/api/aliases');
    const list = $('#aliasList');
    if (!data.items.length) {
      list.innerHTML = '<p class="muted small">No aliases yet.</p>';
      return;
    }
    list.innerHTML = data.items
      .map(
        (a) => `<div class="item"><div>
          <div class="t">${escapeHtml(a.term)}</div>
          <div class="m">expands to ${escapeHtml(a.expansion)}</div>
        </div><button class="danger" data-alias="${a.id}">Remove</button></div>`
      )
      .join('');
    list.querySelectorAll('[data-alias]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        await api(`/api/aliases/${btn.dataset.alias}`, { method: 'DELETE' });
        loadAliases();
      })
    );
  } catch {
    /* ignore */
  }
}

$('#aAdd').addEventListener('click', async () => {
  const term = $('#aTerm').value.trim();
  const expansion = $('#aExpansion').value.trim();
  if (!term || !expansion) return toast('Fill both alias fields.', true);
  try {
    await api('/api/aliases', { method: 'POST', body: JSON.stringify({ term, expansion }) });
    $('#aTerm').value = '';
    $('#aExpansion').value = '';
    toast('Alias learned.');
    loadAliases();
  } catch (err) {
    toast(err.message, true);
  }
});

async function loadStats() {
  try {
    const s = await api('/api/stats');
    $('#stats').innerHTML = `
      <div class="stat"><b>${s.docs}</b><span>documents</span></div>
      <div class="stat"><b>${s.chunks}</b><span>chunks</span></div>
      <div class="stat"><b>${s.sources}</b><span>sources</span></div>
      <div class="stat"><b>${s.feedback.up}/${s.feedback.total}</b><span>helpful</span></div>
      <div class="stat"><b>${s.lessons}</b><span>lessons</span></div>
      <div class="stat"><b>${s.aliases}</b><span>aliases</span></div>`;
  } catch {
    /* ignore */
  }
}

$('#historyClear').addEventListener('click', async () => {
  try {
    await api('/api/messages/clear', { method: 'POST', body: '{}' });
    toast('Chat history cleared.');
  } catch (err) {
    toast(err.message, true);
  }
});

/* ---------- document studio ---------- */
$('#createForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const subject = $('#docTopic').value.trim();
  if (!subject) return toast('Describe the document first.', true);
  const type = $('#docType').value;
  const format = $('#docFormat').value;
  const audience = $('#docAudience').value;
  const depth = $('#docLength').value;
  const prompt = 'Create a ' + type + ' about ' + subject + ' in ' + format + ' format. Audience: ' + audience + '. Depth: ' + depth + '. Write the complete original document, not an outline.';
  showTab('ask');
  ask(prompt);
});

/* ---------- boot ---------- */
checkHealth();
setInterval(checkHealth, 30000);
