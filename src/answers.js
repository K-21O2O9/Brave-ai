import { search } from './retrieval.js';
import { sentences, tokenize } from './text.js';
import { generateWithAI } from './ai.js';
import { understandRequest } from './intent.js';

const MIN_COVERAGE = 0.34;

function sourceCards(results) {
  return results.slice(0, 5).map((r, i) => ({
    n: i + 1,
    chunkId: r.chunkId,
    knowledgeId: r.knowledgeId,
    title: r.title,
    source: r.source,
    kind: r.kind,
    relevance: Math.round(r.confidence * 100),
    preview: String(r.text || '').slice(0, 240),
  }));
}

function emptyAnswer(question) {
  return {
    answer:
      `I could not find reliable information about that in the connected knowledge base.\n\n` +
      `Add a document, import a GitHub repository, or teach K2-X the relevant information.\n\n` +
      `Asked: "${String(question || '').trim()}"`,
    sources: [],
    confidence: 0,
    grounded: false,
    ai: false,
  };
}

function extractiveAnswer(question, results, maxSentences = 5) {
  if (!results.length || results[0].coverage < MIN_COVERAGE) return emptyAnswer(question);
  const qTerms = new Set(tokenize(question));
  const chosen = [];
  const seen = new Set();
  for (const result of results.slice(0, 2)) {
    const parts = sentences(String(result.text || '').replace(/^(Repository|File|Branch):.*$/gm, '').trim());
    const ranked = parts.map((sentence, index) => {
      const tokens = tokenize(sentence);
      let hits = 0;
      for (const token of tokens) if (qTerms.has(token)) hits++;
      const markup = (sentence.match(/[{}<>;=]/g) || []).length;
      return { sentence, index, score: (tokens.length ? hits / Math.sqrt(tokens.length) : 0) - Math.min(markup / Math.max(sentence.length / 45, 1), 1.1) };
    }).sort((a, b) => b.score - a.score).slice(0, 3).sort((a, b) => a.index - b.index);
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
  return {
    answer: chosen.map((s) => s.length > 450 ? s.slice(0, 447) + '...' : s).join('\n\n'),
    sources: sourceCards(results),
    confidence: Math.round(Math.min(1, results[0].confidence) * 100),
    grounded: true,
    ai: false,
    topChunkId: results[0].chunkId,
  };
}

export async function answerQuestion(db, question, { limit = 8, context = '', history = '' } = {}) {
  const intent = understandRequest(question);
  const query = intent.isDocument ? intent.topic : question;
  const found = await search(db, query, { limit: intent.isDocument ? 12 : limit, context });
  // Retrieval can return high-scoring but unrelated files because of trust/title boosts.
  // Require actual overlap with the user's subject before passing a source to the model.
  const relevant = found.filter((r) => r.coverage >= 0.18 && r.confidence >= 0.18);
  // Keep retrieval grounded without sending overlapping, oversized chunks to the model.
  const contextItems = [];
  const seenContext = new Set();
  let contextBudget = 9000;
  for (const item of relevant.slice(0, 8)) {
    if (contextItems.length >= 4 || contextBudget <= 0) break;
    const text = String(item.text || '').trim().slice(0, Math.min(2300, contextBudget));
    const signature = text.slice(0, 180).toLowerCase();
    if (!text || seenContext.has(signature)) continue;
    seenContext.add(signature);
    contextItems.push({ title: item.title, source: item.source, text });
    contextBudget -= text.length;
  }

  const generated = await generateWithAI({
    question,
    context: contextItems,
    history,
    mode: intent.isDocument ? 'document' : 'answer',
    title: intent.title || intent.type,
  });

  if (generated.text) {
    return {
      answer: generated.text,
      document: intent.isDocument,
      documentTitle: intent.title || 'K2-X Document',
      outputFormat: intent.format,
      documentType: intent.type || null,
      sources: sourceCards(relevant),
      confidence: relevant.length ? Math.round(Math.min(1, relevant[0].confidence) * 100) : 0,
      grounded: relevant.length > 0,
      ai: true,
      provider: generated.provider,
      model: generated.model,
      topChunkId: relevant[0]?.chunkId || null,
    };
  }

  // A document request must never silently fall back to pretending extracted snippets
  // are a finished original document.
  if (intent.isDocument) {
    const missing = generated.error === 'No generative model is configured.'
      ? 'Original document writing is not enabled yet. Add GEMINI_API_KEY or GROQ_API_KEY to the K2-X service environment, then restart the service.'
      : `The configured AI providers could not generate this document: ${generated.error}`;
    return {
      answer: missing,
      document: false,
      outputFormat: intent.format,
      sources: sourceCards(relevant),
      confidence: 0,
      grounded: false,
      ai: false,
      aiError: generated.error,
    };
  }

  if (relevant.length) return extractiveAnswer(question, relevant);
  return emptyAnswer(question);
}
