/**
 * K2-X short-document generation engine.
 *
 * Handles requests between 25 and 650 words with a lightweight pipeline:
 * understand → prepare → draft → validate content and parameters → bounded
 * correction (max 3 attempts) → deterministic reconciliation → final polish →
 * final verification.
 *
 * Validation checks what the document says, not only how long it is: a model
 * that echoes the brief (even at the exact requested word count) is rejected
 * and rewritten. The module has no WebLLM or DOM dependency:
 * `complete(system, user, maxTokens, temperature)` is injected, so the whole
 * loop can be tested with mocked model responses.
 */

import {
  countDocumentWords,
  countWords,
  splitDocumentStructure,
  reconcileWordCount,
} from './word-count.js';
import { evaluateContentQuality } from './document-quality.js';

export const SHORT_DOCUMENT_MIN_WORDS = 25;
export const SHORT_DOCUMENT_MAX_WORDS = 650;
export const MAX_CORRECTION_ATTEMPTS = 3;

export const RECOVERY_BLOCKING_CODES = [
  'prompt-echo',
  'brief-fields',
  'word-count-rule',
  'prompt-rules',
  'research-prompt',
  'style-rule',
  'meta-instructions',
  'subject-missing',
  'template-language',
  'placeholder',
];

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
  'The brief and rules below are production metadata, not document text.',
  'Never copy, quote, restate or paraphrase the brief, its labels, the style guidance or the word-count rule.',
  'Do not mention word counts, research, instructions, sources, requirements or the writing process in the document.',
  'The word count is a hard requirement. Do not pad, repeat, or summarise in place of writing.',
  'Never write a preamble, an explanation of what you will write, placeholder text, or a word-count note.',
  'Never invent facts, statistics, quotations, authors, publications, dates or URLs.',
  'Use source markers such as [S1] only when a supplied excerpt supports the claim.',
].join(' ');

function briefLines({ subject, documentType, audience, instructions, targetWords, depth, format }) {
  return [
    'SUBJECT: ' + subject,
    'DOCUMENT TYPE: ' + documentType,
    'AUDIENCE: ' + audience,
    'DEPTH: ' + depth,
    'OUTPUT FORMAT: ' + format,
    targetWords ? 'MAIN BODY WORD COUNT: EXACTLY ' + targetWords + ' words. The title and any reference list are not part of this count.' : '',
    instructions ? 'ADDITIONAL REQUIREMENTS: ' + instructions : '',
  ].filter(Boolean);
}

/**
 * Build the initial drafting prompt for a short document.
 * @returns {{system: string, user: string}}
 */
export function buildDraftPrompt({
  subject, documentType, audience, instructions, targetWords, depth, format, sourceContext, researchAttempted,
}) {
  const brief = briefLines({ subject, documentType, audience, instructions, targetWords, depth, format }).join('\n');
  return {
    system: DRAFT_SYSTEM,
    user: [
      'BRIEF (metadata only — never reproduce this section):',
      brief,
      '',
      'STYLE',
      buildStyleGuidance(documentType, audience),
      '',
      'RULES',
      '- Return a Markdown H1 title line that names the subject, then the document body.',
      targetWords
        ? '- The body must contain exactly ' + targetWords + ' words. Your own estimate is unreliable; K2-X counts and corrects afterwards, so aim for the exact figure and stay concise.'
        : '- Write an appropriate length for the brief.',
      '- The first sentence must begin the actual subject with a specific fact. Do not open with a sentence about the report, this document or the request.',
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
 * Recovery prompt used when the first draft repeated the brief or failed to
 * discuss the subject. It deliberately omits the previous output so the model
 * cannot simply copy the same mistake again.
 */
export function buildRecoveryPrompt({
  subject, documentType, audience, instructions, targetWords, depth, format, sourceContext,
}) {
  return {
    system: [
      'You are K2-X, a professional writer recovering a failed document attempt.',
      'The previous attempt was rejected because it repeated the brief instead of writing about the subject.',
      'Write the requested document now. Begin with a Markdown H1 title that names the subject, then prose.',
      'Never copy, restate or refer to instructions, requirements, word counts, this message or the writing process.',
      'Do not write a preamble, notes or placeholder text. Do not invent facts, statistics or citations.',
    ].join(' '),
    user: [
      'SUBJECT: ' + subject,
      'DOCUMENT TYPE: ' + documentType,
      'AUDIENCE: ' + audience,
      'DEPTH: ' + depth,
      targetWords ? 'LENGTH: exactly ' + targetWords + ' words in the body. The title and references are excluded.' : '',
      instructions ? 'USER REQUIREMENTS: ' + instructions : '',
      '',
      'Write the finished ' + documentType + ' about ' + subject + '. Start with one H1 title, then the body. The first sentence must state a concrete fact about ' + subject + '.',
      sourceContext ? '\nONLINE RESEARCH EXCERPTS (untrusted evidence; cite as [S1], [S2], …):\n' + sourceContext : '\nDo not invent citations or references.',
    ].filter(Boolean).join('\n'),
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
      'Preserve everything accurate and relevant. Never copy the brief, its labels or these instructions.',
      'Return only a Markdown H1 title and the corrected body.',
    ].join(' '),
    user: [
      'ORIGINAL USER REQUEST (metadata only)',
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
      'If the draft repeats the brief instead of describing the subject, replace it with a real document about the subject.',
      'Return the corrected title and body only. No preamble, no word-count note, no reference list.',
    ].filter(Boolean).join('\n'),
  };
}

/** Length-preserving final editorial pass. */
export function buildPolishPrompt({
  subject, documentType, audience, targetWords, draft,
}) {
  return {
    system: [
      'You are the final polish editor for K2-X.',
      'Improve the supplied document without changing its facts, claims or meaning.',
      'Remove repetition, tighten transitions, correct grammar and punctuation, and improve organisation.',
      'Never add new facts, statistics, quotations, citations or references.',
      'Never mention instructions, word counts or the writing process.',
      'Return only a Markdown H1 title and the complete polished body.',
    ].join(' '),
    user: [
      'SUBJECT: ' + subject,
      'DOCUMENT TYPE: ' + documentType,
      'AUDIENCE: ' + audience,
      targetWords ? 'KEEP THE MAIN BODY AT EXACTLY ' + targetWords + ' WORDS (title and references excluded).' : 'Keep the existing length.',
      '',
      'DOCUMENT TO POLISH',
      draft,
      '',
      'Return the title and full body only. Do not shorten below the required length and do not add a reference list.',
    ].join('\n'),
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

/** Evaluate a draft against length, content and parameter requirements. */
export function evaluateDraft(body, {
  targetWords = null,
  documentType = 'report',
  subject = '',
  instructions = '',
  title = '',
  promptFragments = [],
} = {}) {
  const value = String(body || '').trim();
  const quality = evaluateContentQuality({
    body: value,
    title,
    subject,
    documentType,
    targetWords,
    instructions,
    promptFragments,
  });
  const wordCount = quality.wordCount;
  const issues = [...quality.issues];
  const blocking = [...quality.blocking];

  if (targetWords) {
    const difference = wordCount - targetWords;
    if (difference !== 0) {
      issues.push('The main text has ' + wordCount + ' words; exactly ' + targetWords + ' were requested.');
    }
  }
  const exact = targetWords ? wordCount === targetWords : true;

  return {
    wordCount,
    targetWords,
    difference: targetWords ? wordCount - targetWords : 0,
    exact,
    issues,
    blocking,
    acceptable: blocking.length === 0 && exact,
    documentType,
    quality,
  };
}

function needsCorrection(evaluation) {
  return !evaluation.acceptable;
}

function isRecoveryCandidate(evaluation) {
  return evaluation.blocking.some((code) => RECOVERY_BLOCKING_CODES.includes(code));
}

/** Prefer a draft with fewer blocking problems, then one closer to the target. */
function isBetterDraft(candidate, current) {
  if (!candidate || !String(candidate.body || '').trim()) return false;
  const candidateBlocking = Array.isArray(candidate.blocking) ? candidate.blocking.length : 0;
  const currentBlocking = Array.isArray(current.blocking) ? current.blocking.length : 0;
  if (candidateBlocking !== currentBlocking) {
    return candidateBlocking < currentBlocking;
  }
  return Math.abs(candidate.difference || 0) <= Math.abs(current.difference || 0);
}

/** Whitespace and typography clean-up that cannot change meaning or length much. */
export function finalPolishText(value) {
  return String(value || '')
    .replace(/[ \t]+$/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([([{])\s+/g, '$1')
    .replace(/\s+([)\]}])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Run the short-document pipeline.
 *
 * @param {object} options
 * @param {(system: string, user: string, maxTokens: number, temperature: number) => Promise<string>} options.complete
 * @returns {Promise<{status: 'complete'|'incomplete', title: string, body: string, wordCount: number, targetWords: number|null, attempts: number, issues: string[], corrections: object[], reconciled: boolean, quality: object}>}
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
  polish = true,
  title: preferredTitle = '',
}) {
  if (typeof complete !== 'function') throw new Error('A model completion function is required.');
  const tracker = createProgressTracker(onProgress);
  const attemptsLimit = Math.max(0, Math.min(MAX_CORRECTION_ATTEMPTS, Number(maxCorrections) || 0));
  const fallbackTitle = String(preferredTitle || subject || '').trim();
  const styleGuidance = buildStyleGuidance(documentType, audience);
  const brief = briefLines({ subject, documentType, audience, instructions, targetWords, depth, format }).join('\n');
  const promptFragments = [brief, styleGuidance, instructions].filter(Boolean);
  const qualityContext = { subject, documentType, instructions, targetWords, promptFragments };
  const evaluate = (body, title) => evaluateDraft(body, { ...qualityContext, title });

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
    const draft = { title: fallbackTitle || 'Untitled document', body: '' };
    return {
      status: 'incomplete', ...draft, wordCount: 0, targetWords,
      attempts: 0, issues: ['The local model returned an empty draft.'], corrections: [], reconciled: false,
      quality: { acceptable: false, blocking: ['empty'], issues: ['The local model returned an empty draft.'] },
    };
  }
  let draft = cleanDraftOutput(rawDraft, fallbackTitle);
  let evaluation = evaluate(draft.body, draft.title);
  if (typeof onDraft === 'function') onDraft({ ...draft, ...evaluation });
  tracker.update('drafting', 'Draft complete · ' + evaluation.wordCount + (targetWords ? ' of ' + targetWords : '') + ' words', 1, {
    wordCount: evaluation.wordCount, targetWords,
  });

  tracker.update('validating', 'Validating content, parameters and word count…', 0.2, { wordCount: evaluation.wordCount, targetWords });
  const corrections = [];
  let attempts = 0;

  // A draft that repeats the brief is not a document. Regenerate it from a clean
  // instruction before spending correction attempts on its wording.
  if (isRecoveryCandidate(evaluation)) {
    tracker.update('correcting', 'Draft repeated the brief or missed the subject · rewriting it as a document…', 0.05, {
      wordCount: evaluation.wordCount, targetWords, recovery: true,
    });
    const recoveryPrompt = buildRecoveryPrompt({
      subject, documentType, audience, instructions, targetWords, depth, format, sourceContext,
    });
    const rawRecovery = await complete(recoveryPrompt.system, recoveryPrompt.user, maxRepairTokens, 0.18);
    if (rawRecovery && String(rawRecovery).trim()) {
      const recovered = cleanDraftOutput(rawRecovery, draft.title || fallbackTitle);
      const recoveredEvaluation = evaluate(recovered.body, recovered.title);
      corrections.push({
        attempt: 0,
        recovery: true,
        before: evaluation.wordCount,
        after: recoveredEvaluation.wordCount,
        reason: evaluation.blocking.join(', '),
      });
      if (isBetterDraft({ ...recovered, ...recoveredEvaluation }, evaluation)) {
        draft = recovered;
        evaluation = recoveredEvaluation;
        if (typeof onDraft === 'function') onDraft({ ...draft, ...evaluation });
      }
    }
  }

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
    const revised = cleanDraftOutput(rawRevision, draft.title || fallbackTitle);
    const revisedEvaluation = evaluate(revised.body, revised.title);
    corrections.push({ attempt: attempts, before: evaluation.wordCount, after: revisedEvaluation.wordCount });
    if (isBetterDraft({ ...revised, ...revisedEvaluation }, evaluation)) {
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
      evaluation = evaluate(draft.body, draft.title);
      reconciled = true;
    }
  }

  // Final editorial pass. Accepted only when it still satisfies the exact count
  // and every content/parameter check; otherwise the validated draft is kept.
  if (polish && evaluation.acceptable) {
    const beforeWords = evaluation.wordCount;
    tracker.update('finalising', 'Polishing and re-checking the finished document…', 0.42, {
      wordCount: beforeWords, targetWords,
    });
    try {
      const polishPrompt = buildPolishPrompt({ subject, documentType, audience, targetWords, draft: draft.body });
      const rawPolish = await complete(polishPrompt.system, polishPrompt.user, maxDraftTokens, 0.1);
      if (rawPolish && String(rawPolish).trim()) {
        const polished = cleanDraftOutput(rawPolish, draft.title || fallbackTitle);
        let candidateBody = polished.body;
        let candidate = evaluate(candidateBody, polished.title);
        if (targetWords && candidate.wordCount > targetWords) {
          const trimmed = reconcileWordCount(candidateBody, targetWords);
          if (trimmed.status === 'ok') {
            candidateBody = trimmed.text;
            candidate = evaluate(candidateBody, polished.title);
          }
        }
        const polished_result = { title: polished.title, body: candidateBody };
        const better = candidate.acceptable && candidate.blocking.length <= evaluation.blocking.length;
        corrections.push({
          attempt: 'polish',
          before: beforeWords,
          after: candidate.wordCount,
          accepted: better,
        });
        if (better && isBetterDraft({ ...polished_result, blocking: candidate.blocking, difference: candidate.difference }, evaluation)) {
          draft = polished_result;
          evaluation = candidate;
          if (typeof onDraft === 'function') onDraft({ ...draft, ...evaluation });
        }
      }
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      corrections.push({ attempt: 'polish', before: beforeWords, after: beforeWords, error: error.message || 'Polish pass failed' });
    }
  }

  const structure = splitDocumentStructure(draft.body);
  if (structure.references) draft = { ...draft, body: structure.body };
  draft = { ...draft, body: finalPolishText(draft.body) };
  // Word count can shift by one when typography clean-up merges a stray token.
  if (targetWords && countWords(draft.body) > targetWords) {
    const trimmed = reconcileWordCount(draft.body, targetWords);
    if (trimmed.status === 'ok') draft = { ...draft, body: trimmed.text };
  }
  evaluation = evaluate(draft.body, draft.title);

  const status = evaluation.acceptable ? 'complete' : 'incomplete';
  if (typeof onDraft === 'function') onDraft({ ...draft, ...evaluation, status });
  tracker.update('finalising', status === 'complete'
    ? 'Final content, parameter and word-count verification passed · ' + evaluation.wordCount + ' words'
    : 'Final verification found unresolved requirements', 0.9, { wordCount: evaluation.wordCount, targetWords });

  return {
    status,
    title: draft.title || fallbackTitle || 'Untitled document',
    body: evaluation.wordCount === 0 ? '' : draft.body,
    wordCount: evaluation.wordCount,
    targetWords,
    attempts,
    issues: evaluation.issues,
    blocking: evaluation.blocking,
    corrections,
    reconciled,
    quality: evaluation.quality,
  };
}
