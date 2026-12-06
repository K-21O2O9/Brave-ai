import { jaccard, normalizeForMatch, tokenize } from './text.js';

// In-memory index over the chunks table. Bumped whenever knowledge changes.
let stamp = 0;
let cache = null;

export function invalidateIndex() {
  stamp += 1;
}

function buildIndex(db) {
  const rows = db
    .prepare(
      `SELECT c.id, c.knowledge_id, c.ord, c.text, c.tokens, c.len, c.hits,
              k.title, k.source, k.kind, k.trust, k.boost
       FROM chunks c JOIN knowledge k ON k.id = c.knowledge_id`
    )
    .all();

  const df = new Map();
  let totalLen = 0;

  const chunks = rows.map((row) => {
    const toks = row.tokens ? row.tokens.split(' ').filter(Boolean) : tokenize(row.text);
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
    totalLen += toks.length;
    return { ...row, tf, len: toks.length || 1 };
  });

  return {
    chunks,
    df,
    N: chunks.length,
    avgdl: chunks.length ? totalLen / chunks.length : 1,
  };
}

function getIndex(db) {
  if (!cache || cache.stamp !== stamp) {
    cache = { stamp, ...buildIndex(db) };
  }
  return cache;
}

/**
 * Hybrid search:
 *  - BM25 term relevance
 *  - exact-phrase bonus
 *  - title/source term bonus
 *  - trust + learned boost + helpful-hit reinforcement
 *  - learned query aliases (user-taught synonyms)
 *  - lessons from past thumbs-up / thumbs-down on similar questions
 *  - previous question context for follow-ups
 */
export function search(db, question, { limit = 8, context = '' } = {}) {
  const index = getIndex(db);
  const { chunks, df, N, avgdl } = index;

  const qPrimary = [...new Set(tokenize(question))];
  if (!qPrimary.length || !chunks.length) return [];

  const qContext = [...new Set(tokenize(context))].filter((t) => !qPrimary.includes(t));

  const aliases = db.prepare('SELECT term, expansion FROM aliases').all();
  const expanded = new Set(qPrimary);
  for (const alias of aliases) {
    const termTokens = tokenize(alias.term);
    if (termTokens.length && termTokens.every((t) => qPrimary.includes(t))) {
      for (const t of tokenize(alias.expansion)) expanded.add(t);
    }
  }
  const qAll = [...expanded];
  const expansionOnly = qAll.filter((t) => !qPrimary.includes(t));

  const idf = (term) => Math.log(1 + (N - (df.get(term) || 0) + 0.5) / ((df.get(term) || 0) + 0.5));

  const lessons = db
    .prepare('SELECT tokens, chunk_id, weight FROM lessons ORDER BY id DESC LIMIT 400')
    .all()
    .map((l) => ({ ...l, tokens: new Set(l.tokens.split(' ').filter(Boolean)) }));

  const primarySet = new Set(qPrimary);
  const phrase = normalizeForMatch(question);
  const k1 = 1.4;
  const b = 0.75;

  const scored = [];

  for (const chunk of chunks) {
    const saturate = (term) => {
      const f = chunk.tf.get(term) || 0;
      if (!f) return 0;
      return (idf(term) * (f * (k1 + 1))) / (f + k1 * (1 - b + (b * chunk.len) / avgdl));
    };

    let score = 0;
    for (const term of qAll) score += saturate(term);
    for (const term of qContext) score += 0.3 * saturate(term);

    if (phrase.length > 8 && normalizeForMatch(chunk.text).includes(phrase)) score += 3;

    const titleText = normalizeForMatch(`${chunk.title || ''} ${chunk.source || ''}`);
    let titleHits = 0;
    for (const term of qPrimary) if (titleText.includes(term)) titleHits += 1;
    score += titleHits * 0.7;

    score += Math.min(Math.max(chunk.trust ?? 1, 0), 3) * 0.35;
    score += Math.max(Math.min(chunk.boost || 0, 4), -2);
    score += Math.min(chunk.hits || 0, 10) * 0.05;

    // Learned lessons: the same (or a very similar) question was rated before.
    for (const lesson of lessons) {
      if (lesson.chunk_id !== chunk.id) continue;
      const overlap = jaccard(primarySet, lesson.tokens);
      if (overlap >= 0.5) score += 0.9 * overlap * lesson.weight;
    }

    // Query coverage: how many of the asked terms this chunk actually contains.
    let covered = 0;
    for (const term of qPrimary) if (chunk.tf.has(term) || titleText.includes(term)) covered += 1;
    const primaryCoverage = qPrimary.length ? covered / qPrimary.length : 0;

    // Aliases count as partial coverage, so taught wording still grounds an answer.
    let aliasCovered = 0;
    for (const term of expansionOnly) if (chunk.tf.has(term) || titleText.includes(term)) aliasCovered += 1;
    const aliasCoverage = expansionOnly.length ? (aliasCovered / expansionOnly.length) * 0.8 : 0;
    const coverage = Math.max(primaryCoverage, aliasCoverage);

    if (coverage === 0 && score < 1.5) continue;

    scored.push({
      chunkId: chunk.id,
      knowledgeId: chunk.knowledge_id,
      title: chunk.title,
      source: chunk.source,
      kind: chunk.kind,
      text: chunk.text,
      trust: chunk.trust,
      boost: chunk.boost,
      rawScore: score,
      coverage,
      matchedTerms: qPrimary.filter((t) => chunk.tf.has(t)),
    });
  }

  if (!scored.length) return [];
  scored.sort((a, b2) => b2.rawScore - a.rawScore);
  const top = scored[0].rawScore || 1;

  return scored.slice(0, limit).map((r) => ({
    ...r,
    score: Math.max(0, Math.min(1, r.rawScore / top)),
    confidence: Math.max(0, Math.min(1, r.coverage * 0.65 + (r.rawScore / top) * 0.35)),
  }));
}
