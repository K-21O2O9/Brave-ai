// Text utilities for Brave AI. No external models, no API keys: plain deterministic NLP.

const STOPWORDS = new Set(
  `a an the and or but if then else of in on at to for with without from by as is are was were be
   been being do does did doing have has had having i me my we our you your he she it its they them
   their this that these those what which who whom when where why how can could should would will
   shall may might must not no yes so than too very just about into over under again also any some
   all each few more most other such only own same up down out off done get got make made like want
   need please tell know let us`
    .split(/\s+/)
    .filter(Boolean)
);

export function tokenize(text, { keepStopwords = false } = {}) {
  return String(text || '')
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, ' codeblock ')
    .replace(/[^a-z0-9+#._\-\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^[-_.]+$/.test(w))
    .filter((w) => keepStopwords || !STOPWORDS.has(w))
    .map(stem)
    .filter((w) => w.length > 0);
}

export function stem(word) {
  let w = String(word || '').toLowerCase();
  if (w.length <= 3) return w;
  if (/ies$/.test(w) && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(sses|shes|ches|xes)$/.test(w)) return w.slice(0, -2);
  if (/(ing|edly)$/.test(w) && w.length > 5) w = w.replace(/(edly|ing)$/, '');
  else if (/ed$/.test(w) && w.length > 5) w = w.slice(0, -2);
  else if (/s$/.test(w) && !/ss$/.test(w) && w.length > 3) w = w.slice(0, -1);
  return w;
}

export function sentences(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(\[])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
}

function hardSplit(chunk, size) {
  const out = [];
  for (let i = 0; i < chunk.length; i += size) out.push(chunk.slice(i, i + size));
  return out;
}

/** Keep only whole trailing sentences of the previous chunk as overlap. */
function tailSentences(text, maxChars) {
  if (maxChars <= 0) return '';
  const parts = sentences(text);
  let out = '';
  for (let i = parts.length - 1; i >= 0; i--) {
    const candidate = out ? parts[i] + ' ' + out : parts[i];
    if (candidate.length > maxChars && out) break;
    out = candidate;
  }
  return out.length > maxChars ? out.slice(-maxChars) : out;
}

function splitLongParagraph(paragraph, size) {
  const parts = [];
  let buffer = '';
  for (const sentence of sentences(paragraph)) {
    if (sentence.length > size) {
      if (buffer) {
        parts.push(buffer);
        buffer = '';
      }
      parts.push(...hardSplit(sentence, size));
      continue;
    }
    if ((buffer + ' ' + sentence).length > size) {
      if (buffer) parts.push(buffer);
      buffer = sentence;
    } else {
      buffer = buffer ? buffer + ' ' + sentence : sentence;
    }
  }
  if (buffer) parts.push(buffer);
  return parts;
}

/**
 * Split a document into overlapping chunks that fit the retrieval window.
 */
export function chunkText(text, size = 900, overlap = 150) {
  const clean = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const chunks = [];
  let buffer = '';

  for (const paragraph of clean.split(/\n{2,}/)) {
    const para = paragraph.trim();
    if (!para) continue;

    if (para.length > size) {
      if (buffer) {
        chunks.push(buffer);
        buffer = '';
      }
      chunks.push(...splitLongParagraph(para, size));
      continue;
    }

    if ((buffer + '\n\n' + para).length > size) {
      chunks.push(buffer);
      buffer = para;
    } else {
      buffer = buffer ? buffer + '\n\n' + para : para;
    }
  }
  if (buffer) chunks.push(buffer);

  return chunks
    .map((chunk, i) => (i === 0 || overlap <= 0 ? chunk : (tailSentences(chunks[i - 1], overlap) + '\n' + chunk).trim()))
    .filter(Boolean);
}

export function normalizeForMatch(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const item of a) if (b.has(item)) shared++;
  return shared / (a.size + b.size - shared);
}
