import { search } from './retrieval.js';
import { sentences, tokenize } from './text.js';

const MIN_COVERAGE = 0.34;

function emptyAnswer(question) {
  return {
    answer:
      `I could not find that in my knowledge base, so I will not guess.\n\n` +
      `Add a document on the Knowledge tab, import a GitHub repository, or use ` +
      `"Teach K2-X" to store the correct answer. Next time I will answer from it.\n\n` +
      `Asked: "${String(question || '').trim()}"`,
    sources: [],
    confidence: 0,
    grounded: false,
    suggestions: [
      'Add a document to Knowledge',
      'Import a GitHub repository',
      'Teach K2-X this answer directly',
    ],
  };
}

/**
 * Build an extractive answer that only uses retrieved text (no invented facts).
 */
export async function answerQuestion(db, question, { limit = 6, maxSentences = 5, context = '' } = {}) {
  const documentIntent = /\b(create|write|draft|prepare|generate|make)\b.{0,45}\b(documents?|reports?|letters?|essays?|proposals?|summaries|guides?|articles?|minutes)\b|\b(documents?|reports?|letters?|essays?|proposals?|summaries|guides?|articles?|minutes)\b.{0,35}\b(about|on|for)\b/i.test(question);
  const topic = documentIntent
    ? question
        .replace(/\b(create|write|draft|prepare|generate|make|me|a|an|the|documents?|reports?|letters?|essays?|proposals?|summaries|guides?|articles?|minutes|about|on|for|based on)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim() || question
    : question;
  const results = await search(db, topic, { limit: documentIntent ? 10 : limit, context });
  if (!results.length) return emptyAnswer(question);

  const best = results[0];

  // Document mode builds a structured draft only from passages K2-X actually retrieved.
  // It does not pretend to be a generative model or invent missing facts.
  if (documentIntent) {
    const sections = [];
    const used = new Set();
    for (const result of results.slice(0, 6)) {
      const lines = sentences(String(result.text || '')
        .replace(/^(Repository|File|Branch):.*$/gm, '')
        .replace(/\s+/g, ' ')
        .trim());
      const selected = lines
        .filter((line) => line.length > 35 && !used.has(line.toLowerCase()))
        .slice(0, 3);
      for (const line of selected) used.add(line.toLowerCase());
      if (selected.length) sections.push({ title: result.title || 'Reference material', lines: selected });
    }
    if (!sections.length) return emptyAnswer(question);
    const heading = topic.replace(/[.!?]+$/, '').replace(/^./, (c) => c.toUpperCase()).slice(0, 100) || 'Knowledge-based document';
    const document = [
      `# ${heading}`,
      '',
      '## Introduction',
      `This draft was assembled from the information currently stored in the K2-X knowledge base about ${topic}.`,
      '',
      ...sections.flatMap((section) => [`## ${section.title.replace(/^.*\//, '').replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')}`, ...section.lines.map((line) => `- ${line}`), '']),
      '## References',
      ...results.slice(0, 6).map((r, i) => `${i + 1}. ${r.title} — ${r.source}`),
    ].join('\n');
    return {
      answer: document,
      document: true,
      documentTitle: heading,
      sources: results.slice(0, 6).map((r, i) => ({
        n: i + 1, chunkId: r.chunkId, knowledgeId: r.knowledgeId,
        title: r.title, source: r.source, kind: r.kind,
        relevance: Math.round(r.confidence * 100), preview: r.text.slice(0, 240),
      })),
      confidence: Math.round(Math.min(1, best.confidence) * 100),
      grounded: true,
      topChunkId: best.chunkId,
    };
  }
  if (best.coverage < MIN_COVERAGE) return emptyAnswer(question);

  const qTerms = new Set(tokenize(question));
  const chosen = [];
  const seen = new Set();

  const isFileQuestion = /\b(files?|structure|tree|folders?)\b/i.test(question);
  // For "what files" questions, answer from docs rather than dumping source code.
  const docResults = isFileQuestion ? results.filter((r) => /readme|\.mdx?$/i.test(r.title || '')) : results;
  const pool = docResults.length ? docResults : results;

  for (const result of pool.slice(0, 2)) {
    // Secondary sources only join when they are close in relevance to the best one.
    if (result !== best && result.score < 0.6) continue;
    const text = String(result.text || '')
      .replace(/^(Repository|File|Branch):.*$/gm, '')
      .trim();
    const parts = sentences(text);
    if (!parts.length) continue;

    const ranked = parts
      .map((sentence, index) => {
        const tokens = tokenize(sentence);
        let hits = 0;
        for (const t of tokens) if (qTerms.has(t)) hits += 1;
        const density = tokens.length ? hits / Math.sqrt(tokens.length) : 0;
        // Prefer readable prose over raw markup when both are available.
        const markup = (sentence.match(/[{}<>;=]/g) || []).length;
        const markupPenalty = Math.min(markup / Math.max(sentence.length / 45, 1), 1.1);
        return { sentence, index, score: density + (index === 0 ? 0.2 : 0) - markupPenalty };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .sort((a, b) => a.index - b.index);

    for (const item of ranked) {
      const key = item.sentence.toLowerCase().slice(0, 140);
      if (seen.has(key)) continue;
      seen.add(key);
      chosen.push(item.sentence);
      if (chosen.length >= maxSentences) break;
    }
    if (chosen.length >= maxSentences) break;
  }

  if (!chosen.length) return emptyAnswer(question);

  const tidy = (sentence) => {
    let s = sentence.trim();
    if (s.length > 320) {
      s = s.slice(0, 320);
      const cut = s.lastIndexOf(' ');
      if (cut > 120) s = s.slice(0, cut);
      s = s.trim() + '...';
    }
    return /[.!?]$/.test(s) ? s : s + '.';
  };

  let body = chosen.map(tidy).join(' ');

  // "What files are in this repo?" is answered from the indexed file list directly.
  if (isFileQuestion && best.kind === 'code') {
    const repoPrefix = best.source.split('/').slice(0, 2).join('/');
    const fileRows = await db.query('SELECT title FROM knowledge WHERE source LIKE $1 ORDER BY title', [`${repoPrefix}/%`]);
    const files = fileRows.rows.map((row) => row.title.split('/').slice(1).join('/')).filter(Boolean);
    if (files.length) {
      body += `\n\nIndexed files in ${repoPrefix.replace('github:', '')}: ${files.join(', ')}`;
    }
  }

  const sources = results.slice(0, 3).map((r, i) => ({
    n: i + 1,
    chunkId: r.chunkId,
    knowledgeId: r.knowledgeId,
    title: r.title,
    source: r.source,
    kind: r.kind,
    relevance: Math.round(r.confidence * 100),
    preview: r.text.slice(0, 240),
  }));

  const confidence = Math.round(Math.min(1, best.confidence) * 100);

  return {
    answer: body,
    sources,
    confidence,
    grounded: true,
    topChunkId: best.chunkId,
  };
      }
