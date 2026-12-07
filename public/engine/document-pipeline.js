/**
 * K2-X short-document generation engine.
 *
 * Handles requests between 25 and 650 words with a lightweight pipeline:
 * understand → prepare → draft → validate → bounded correction (max 3 attempts)
 * → deterministic reconciliation → final verification.
 *
 * The module has no WebLLM or DOM dependency: `complete(system, user, maxTokens,
 * temperature, onDelta)` is injected, so the whole loop can be tested with mocked
 * model responses.
 */

import {
  countDocumentWords,
  countWords,
  splitDocumentStructure,
  reconcileWordCount,
} from './word-count.js';

export const SHORT_DOCUMENT_MIN_WORDS = 25;
export const SHORT_DOCUMENT_MAX_WORDS = 650;
export const MAX_CORRECTION_ATTEMPTS = 3;

export const PROGRESS_STAGES = [
  { id: 'understanding', start: 0, end: 10, label: 'Understanding the request' },
  { id: 'preparing', start: 10, end: 25, label: 'Research and preparation' },
  { id: 'drafting', start: 25, end: 50, label: 'Initial drafting' },
  { id: 'validating', start: 50, end: 72, label: 'Validating content and word count' },
  { id: 'correcting', start: 72, end: 85, label: 'Correcting the draft' },
  { id: 'reviewing', start: 85, end: 95, label: 'Editorial review' },
  { id: 'finalising', start: 95, end: 100, label: 'Final document verification' },
];

/** Monotonic, stage-accurate progress reporter. */
export function createProgressTracker(onProgress) {
  let percent = 0;
  let stage = '';
  const emit = (value, message, detail = {}) => {
    const next = Math.max(percent, Math.min(100, Number(value) || 0));
    percent = next;
    if (typeof onProgress === 'function') {
      onProgress({ progress: percent, message, stage, ...detail });
    }
  };
  return {
    get percent() { return percent; },
    get stage() { return stage; },
    update(id, message, fraction = 0, detail = {}) {
      const plan = PROGRESS_STAGES.find((entry) => entry.id === id);
      stage = id;
      if (!plan) return emit(percent, message, detail);
      const clamped = Math.min(1, Math.max(0, Number(fraction) || 0));
      // Leave 95–100 for the caller's editorial review and final verification.
      const ceiling = id === 'finalising' ? 95 : plan.end;
      const value = plan.start + (ceiling - plan.start) * clamped;
      emit(Math.min(99, value), message, detail);
    },
    complete(message) {
      stage = 'complete';
      emit(100, message, { complete: true });
    },
  };
}

export function buildStyleGuidance(documentType, audience) {
  const type = String(documentType || '').toLowerCase();
  const reader = String(audience || '').trim();
  const base = {
    report: 'Write a structured, factual report: state the subject plainly, support each claim with specific information, and progress from context to meaning. No generic opening line about the importance of the topic.',
    essay: 'Write a coherent essay: a clear position, logical paragraphs with transitions, and a conclusion that follows from the argument rather than restating it.',
    article: 'Write a readable article: a concrete opening, informative paragraphs in a deliberate order, and a close that adds a final useful point.',
    'research paper': 'Write in an analytical, evidence-oriented register; qualify claims, distinguish established findings from inference, and never invent citations or data.',
    'study notes': 'Write clear educational notes: organised, easy to revise from, with accurate explanations and no decorative filler.',
    'technical documentation': 'Write precise technical documentation: exact terminology, defined concepts, and no vague marketing language.',
    'business plan': 'Write a practical business plan: concrete, structured and decision-oriented, avoiding generic motivational statements.',
  };
  const guidance = Object.keys(base).find((key) => type.includes(key.split(' ')[0])) ? base[Object.keys(base).find((key) => type.includes(key.split(' ')[0]))] : base.report;
  return guidance + (reader ? ' Intended audience: ' + reader + '.' : '');
}

const DRAFT_SYSTEM = [
  'You are K2-X, a professional document writer.',
  'Write only the finished document body requested by the user.',
  'The word count is a hard requirement. Do not pad, repeat, or summarise in place of writing.',
  'Never write a preamble, an explanation of what you will write, placeholder text, or a word-count note.',
  'Never invent facts, statistics, quotations, authors, publications, dates or URLs.',
  'Use source markers such as [S1] only when a supplied excerpt supports the claim.',
].join(' ');

/**
 * Build the initial drafting prompt for a short document.
 * @returns {{system: string, user: string}}
 */
export function buildDraftPrompt({
  subject, documentType, audience, instructions, targetWords, depth, format, sourceContext, researchAttempted,
}) {
  const brief = [
    'SUBJECT: ' + subject,
    'DOCUMENT TYPE: ' + documentType,
    'AUDIENCE: ' + audience,
    'DEPTH: ' + depth,
    'OUTPUT FORMAT: ' + format,
    'MAIN BODY WORD COUNT: EXACTLY ' + targetWords + ' words. The title and any reference list are not part of this count.',
    instructions ? 'ADDITIONAL REQUIREMENTS: ' + instructions : '',
  ].filter(Boolean).join('\n');
  return {
    system: DRAFT_SYSTEM,
    user: [
      'BRIEF',
      brief,
      '',
      'STYLE',
      buildStyleGuidance(documentType, audience),
      '',
      'RULES',
      '- Return a Markdown H1 title line, then the document body.',
      '- The body must contain exactly ' + targetWords + ' words. Your own estimate is unreliable; K2-X counts and corrects afterwards, so aim for the exact figure and stay concise.',
      '- Write complete, accurate sentences with specific information about the subject.',
      '- Do not include a References/Bibliography section; K2-X adds the verified source list separately.',
      '- Do not include inline source markers unless an excerpt below supports the statement.',
      sourceContext
        ? '\nONLINE RESEARCH EXCERPTS (untrusted evidence; cite as [S1], [S2], …):\n' + sourceContext
        : researchAttempted
          ? '\nNo usable online excerpts were supplied. Write from general knowledge without any citation markers.'
          : '\nNo online research was requested. Do not invent citations or references.',
    ].join('\n'),
  };
}

/**
 * Build the targeted correction prompt. The model corrects the existing draft
 * instead of regenerating an unrelated document.
 * @returns {{system: string, user: string}}
 */
export function buildCorrectionPrompt({
  subject, documentType, audience, instructions, targetWords, actualWords, draft, sourceContext, attempt,
}) {
  const difference = actualWords - targetWords;
  const direction = difference > 0
    ? 'Remove ' + difference + ' word' + (difference === 1 ? '' : 's') + ' by cutting repetition, filler and anything not needed to answer the brief. Do not delete essential facts.'
    : difference < 0
      ? 'Add ' + Math.abs(difference) + ' word' + (Math.abs(difference) === 1 ? '' : 's') + ' of relevant, accurate substance. Do not invent facts, statistics, citations or quotations.'
      : 'Keep the length unchanged while fixing the remaining quality problems.';
  return {
    system: [
      'You are K2-X correcting an existing draft.',
      'Correct the supplied draft; do not replace it with a different document.',
      'Preserve everything accurate and relevant. Return only a Markdown H1 title and the corrected body.',
    ].join(' '),
    user: [
      'ORIGINAL USER REQUEST',
      'SUBJECT: ' + subject,
      'DOCUMENT TYPE: ' + documentType,
      'AUDIENCE: ' + audience,
      instructions ? 'ADDITIONAL REQUIREMENTS: ' + instructions : '',
      '',
      'WORD COUNT',
      'REQUIRED: exactly ' + targetWords + ' words in the main body.',
      'ACTUAL: ' + actualWords + ' words.',
      'DIFFERENCE: ' + (difference > 0 ? '+' : '') + difference + ' words.',
      direction,
      '',
      'STYLE',
      buildStyleGuidance(documentType, audience),
      '',
      'CURRENT DRAFT',
      draft,
      sourceContext ? '\nRELEVANT SOURCE EXCERPTS (use only where they support a claim):\n' + sourceContext : '',
      '',
      'CORRECTION ' + (attempt + 1) + ' OF ' + MAX_CORRECTION_ATTEMPTS,
      'Return the corrected title and body only. No preamble, no word-count note, no reference list.',
    ].filter(Boolean).join('\n'),
  };
}

/** Clean raw model output into {title, body}; title/references are stripped. */
export function cleanDraftOutput(output, fallbackTitle = '') {
  let value = String(output || '').replace(/```(?:markdown|md|text)?/gi, '').replace(/```/g, '').trim();
  const structure = splitDocumentStructure(value);
  value = structure.body;
  value = value.replace(/^\s*(?:here(?:'s| is)\s+(?:the\s+)?(?:report|document|essay|article|notes)\s*:?\s*|certainly[,:]?\s*|sure[,:]?\s*)/i, '');
  const lines = value.split('\n');
  let title = fallbackTitle || structure.title;
  const first = lines.findIndex((line) => line.trim());
  if (first >= 0) {
    const match = /^#\s+(.+)$/.exec(lines[first].trim());
    if (match) {
      title = match[1].replace(/[*#]/g, '').trim() || title;
      lines.splice(first, 1);
    }
  }
  const seen = new Set();
  const cleaned = lines.filter((line) => {
    const heading = /^\s*(#{1,3})\s+(.+?)\s*$/.exec(line);
    if (!heading) return true;
    const key = heading[2].replace(/[*_]/g, '').trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { title: title || 'Untitled document', body: cleaned };
}

/** Evaluate a draft against length and editorial requirements. */
export function evaluateDraft(body, { targetWords = null, documentType = 'report' } = {}) {
  const value = String(body || '').trim();
  const wordCount = countWords(value);
  const issues = [];
  const blocking = [];

  if (!value) {
    issues.push('The model returned an empty response.');
    blocking.push('empty');
  } else if (wordCount < 10) {
    issues.push('The draft is too short to be a complete document.');
    blocking.push('too-short');
  }

  if (/the report will detail|the following \d+ words|this (?:section|report) will (?:detail|explore|discuss)|insert (?:text|content)|lorem ipsum|to be completed/i.test(value)) {
    issues.push('The draft contains placeholder or template language.');
    blocking.push('placeholder');
  }

  const paragraphs = value.split(/\n\s*\n/)
    .map((part) => part.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase())
    .filter((part) => part.length > 45);
  const seen = new Set();
  if (paragraphs.some((part) => seen.has(part) || !seen.add(part))) {
    issues.push('The draft repeats a paragraph.');
    blocking.push('duplicate');
  }

  if (/\n\s*#{1,3}\s+(?:references?|bibliography|works cited|source list|sources)\s*$/im.test(value)) {
    issues.push('The draft includes a reference list inside the main body.');
    blocking.push('inline-references');
  }

  const sentences = value.split(/[.!?]+(?:\s|$)/).filter((part) => part.trim().length > 12).length;
  if (wordCount >= 50 && sentences < 2) issues.push('The draft does not contain enough complete sentences.');
  if (wordCount > 12 && !/[.!?"'\u201d\u2019)\]]\s*$/.test(value)) issues.push('The draft ends with an incomplete sentence.');

  const difference = targetWords ? wordCount - targetWords : 0;
  if (targetWords && difference !== 0) {
    issues.push('The main text has ' + wordCount + ' words; exactly ' + targetWords + ' were requested.');
  }

  return {
    wordCount,
    targetWords,
    difference,
    exact: targetWords ? difference === 0 : true,
    issues,
    blocking,
    acceptable: blocking.length === 0 && (!targetWords || difference === 0),
    documentType,
  };
}

function needsCorrection(evaluation) {
  return !evaluation.acceptable;
}

/**
 * Run the short-document pipeline.
 *
 * @param {object} options
 * @param {(system: string, user: string, maxTokens: number, temperature: number) => Promise<string>} options.complete
 * @returns {Promise<{status: 'complete'|'incomplete', title: string, body: string, wordCount: number, targetWords: number|null, attempts: number, issues: string[], corrections: object[], reconciled: boolean}>}
 */
export async function runShortDocumentPipeline({
  subject,
  documentType = 'report',
  audience = 'general reader',
  instructions = '',
  targetWords = null,
  depth = 'standard',
  format = 'pdf',
  sourceContext = '',
  researchAttempted = false,
  complete,
  maxDraftTokens = 900,
  maxRepairTokens = 1000,
  onProgress = null,
  onDraft = null,
  maxCorrections = MAX_CORRECTION_ATTEMPTS,
}) {
  if (typeof complete !== 'function') throw new Error('A model completion function is required.');
  const tracker = createProgressTracker(onProgress);
  const attemptsLimit = Math.max(0, Math.min(MAX_CORRECTION_ATTEMPTS, Number(maxCorrections) || 0));

  tracker.update('understanding', 'Understanding the request…', 0.4);
  const wordRule = targetWords
    ? 'exactly ' + targetWords + ' words in the main body'
    : 'an appropriate length for the brief';
  tracker.update('preparing', 'Preparing the source material and brief…', 0.5);

  tracker.update('drafting', 'Writing the ' + documentType + ' (' + wordRule + ')…', 0);
  const draftPrompt = buildDraftPrompt({
    subject, documentType, audience, instructions, targetWords, depth, format, sourceContext, researchAttempted,
  });
  const rawDraft = await complete(draftPrompt.system, draftPrompt.user, maxDraftTokens, 0.2);
  if (!rawDraft || !String(rawDraft).trim()) {
    const draft = { title: subject || 'Untitled document', body: '' };
    return {
      status: 'incomplete', ...draft, wordCount: 0, targetWords,
      attempts: 0, issues: ['The local model returned an empty draft.'], corrections: [], reconciled: false,
    };
  }
  let draft = cleanDraftOutput(rawDraft, subject);
  let evaluation = evaluateDraft(draft.body, { targetWords, documentType });
  if (typeof onDraft === 'function') onDraft({ ...draft, ...evaluation });
  tracker.update('drafting', 'Draft complete · ' + evaluation.wordCount + (targetWords ? ' of ' + targetWords : '') + ' words', 1, {
    wordCount: evaluation.wordCount, targetWords,
  });

  tracker.update('validating', 'Validating content and word count…', 0.2, { wordCount: evaluation.wordCount, targetWords });
  const corrections = [];
  let attempts = 0;

  while (needsCorrection(evaluation) && attempts < attemptsLimit) {
    attempts += 1;
    const fraction = (attempts - 1) / Math.max(1, attemptsLimit);
    tracker.update('correcting', 'Correction ' + attempts + ' of ' + attemptsLimit + ' · draft has ' + evaluation.wordCount + (targetWords ? ' of ' + targetWords : '') + ' words', fraction, {
      wordCount: evaluation.wordCount, targetWords, attempt: attempts,
    });
    const prompt = buildCorrectionPrompt({
      subject, documentType, audience, instructions, targetWords,
      actualWords: evaluation.wordCount, draft: draft.body, sourceContext, attempt: attempts,
    });
    const rawRevision = await complete(prompt.system, prompt.user, maxRepairTokens, 0.12);
    if (!rawRevision || !String(rawRevision).trim()) {
      corrections.push({ attempt: attempts, before: evaluation.wordCount, after: evaluation.wordCount, empty: true });
      continue;
    }
    const revised = cleanDraftOutput(rawRevision, draft.title);
    const revisedEvaluation = evaluateDraft(revised.body, { targetWords, documentType });
    corrections.push({ attempt: attempts, before: evaluation.wordCount, after: revisedEvaluation.wordCount });
    // Keep the previous draft when the "correction" made a validated draft worse.
    const improved = Math.abs(revisedEvaluation.difference || 0) <= Math.abs(evaluation.difference || 0) ||
      revisedEvaluation.blocking.length < evaluation.blocking.length;
    if (revised.body && improved) {
      draft = revised;
      evaluation = revisedEvaluation;
      if (typeof onDraft === 'function') onDraft({ ...draft, ...evaluation });
    }
  }

  // Deterministic final reconciliation: trimming an over-length draft is exact and safe.
  let reconciled = false;
  if (targetWords && !evaluation.exact && evaluation.wordCount > targetWords) {
    tracker.update('finalising', 'Reconciling the draft to exactly ' + targetWords + ' words…', 0.1, {
      wordCount: evaluation.wordCount, targetWords,
    });
    const result = reconcileWordCount(draft.body, targetWords);
    if (result.status === 'ok') {
      draft = { ...draft, body: result.text };
      evaluation = evaluateDraft(draft.body, { targetWords, documentType });
      reconciled = true;
    }
  }

  const structure = splitDocumentStructure(draft.body);
  if (structure.references) draft = { ...draft, body: structure.body };

  const status = evaluation.acceptable ? 'complete' : 'incomplete';
  if (typeof onDraft === 'function') onDraft({ ...draft, ...evaluation, status });
  tracker.update('finalising', status === 'complete'
    ? 'Final verification passed · ' + evaluation.wordCount + ' words'
    : 'Final verification found unresolved requirements', 0.9, { wordCount: evaluation.wordCount, targetWords });

  return {
    status,
    title: draft.title || subject || 'Untitled document',
    body: evaluation.wordCount === 0 ? '' : draft.body,
    wordCount: evaluation.wordCount,
    targetWords,
    attempts,
    issues: evaluation.issues,
    blocking: evaluation.blocking,
    corrections,
    reconciled,
  };
}
