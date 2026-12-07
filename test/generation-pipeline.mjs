import assert from 'node:assert/strict';
import {
  MAX_CORRECTION_ATTEMPTS,
  runShortDocumentPipeline,
  buildDraftPrompt,
  buildCorrectionPrompt,
  evaluateDraft,
  createProgressTracker,
} from '../public/engine/document-pipeline.js';
import { countWords } from '../public/engine/word-count.js';

const BANK = (
  'Pikachu is an Electric-type Pokémon recognised by its yellow fur pointed ears and lightning-shaped tail ' +
  'It stores electricity in cheek pouches and releases powerful attacks when threatened ' +
  'Ash Ketchum travels with Pikachu across the Kanto region and beyond'
).split(/\s+/);

function bodyOf(count) {
  const words = [];
  for (let i = 0; i < count; i++) {
    words.push(BANK[i % BANK.length] + ((i + 1) % 12 === 0 && i < count - 1 ? '.' : ''));
  }
  return words.join(' ') + '.';
}

function documentOf(count) {
  return '# Pikachu\n\n' + bodyOf(count);
}

/** Deterministic mock model: drafts and corrections follow a scripted word-count plan. */
function mockModel({ drafts = [], corrections = [], polish = [] } = {}) {
  const calls = [];
  let draftIndex = 0;
  let correctionIndex = 0;
  let polishIndex = 0;
  const complete = async (system, user, maxTokens, temperature) => {
    calls.push({ system, user, maxTokens, temperature });
    const isCorrection = /CURRENT DRAFT/.test(user);
    const isPolish = /DOCUMENT TO POLISH/.test(user);
    if (isPolish && polish.length) {
      const step = polish[Math.min(polishIndex, polish.length - 1)];
      polishIndex += 1;
      return typeof step === 'function' ? step(user) : step;
    }
    if (isCorrection) {
      const step = corrections[Math.min(correctionIndex, corrections.length - 1)];
      correctionIndex += 1;
      return typeof step === 'function' ? step(user) : step;
    }
    const step = drafts[Math.min(draftIndex, drafts.length - 1)];
    draftIndex += 1;
    return typeof step === 'function' ? step(user) : step;
  };
  complete.calls = calls;
  complete.correctionCalls = () => calls.filter((call) => /CURRENT DRAFT/.test(call.user));
  return complete;
}

const baseOptions = {
  subject: 'Pikachu',
  documentType: 'report',
  audience: 'general reader',
  instructions: '',
  targetWords: 30,
  depth: 'standard',
  format: 'pdf',
  sourceContext: '[S1] Pokémon official Pokédex | pokemon.com\nURL: https://www.pokemon.com/pikachu\nEXCERPT: Pikachu is an Electric-type Pokémon.',
  researchAttempted: true,
};

async function pipeline(options, extra = {}) {
  return runShortDocumentPipeline({ ...baseOptions, ...options, ...extra });
}

// A. Exact first draft: no correction, exact count, complete.
{
  const complete = mockModel({ drafts: [documentOf(30)], corrections: [documentOf(30)] });
  const result = await pipeline({}, { complete, maxDraftTokens: 500, maxRepairTokens: 500 });
  assert.equal(result.status, 'complete');
  assert.equal(result.wordCount, 30);
  assert.equal(result.attempts, 0);
  assert.equal(result.reconciled, false);
  assert.equal(complete.correctionCalls().length, 0);
  console.log('  ✓ exact first draft accepted without corrections');
}

// B. Overshoot (the reported 30 → 172 failure) is corrected from the existing draft.
{
  const complete = mockModel({ drafts: [documentOf(172)], corrections: [documentOf(30)] });
  const result = await pipeline({}, { complete, maxDraftTokens: 900, maxRepairTokens: 900 });
  assert.equal(result.status, 'complete');
  assert.equal(result.wordCount, 30);
  assert.equal(result.attempts, 1);
  const [correctionCall] = complete.correctionCalls();
  assert.ok(correctionCall, 'a correction request must be sent');
  assert.match(correctionCall.user, /REQUIRED: exactly 30 words/);
  assert.match(correctionCall.user, /ACTUAL: 172 words/);
  assert.match(correctionCall.user, /DIFFERENCE: \+142 words/);
  assert.match(correctionCall.user, /Remove 142 words/);
  assert.match(correctionCall.user, /CURRENT DRAFT/);
  assert.match(correctionCall.user, /Pikachu/);
  assert.match(correctionCall.user, /ONLINE RESEARCH EXCERPTS|SOURCE EXCERPTS/);
  assert.match(correctionCall.user, /report|factual/);
  assert.doesNotMatch(correctionCall.system, /start over|new document/i);
  console.log('  ✓ 172-word draft corrected to exactly 30 words');
}

// C. Repeated overshoot: bounded corrections, then deterministic reconciliation.
{
  const complete = mockModel({ drafts: [documentOf(50)], corrections: [documentOf(50)] });
  const result = await pipeline({}, { complete, maxDraftTokens: 900, maxRepairTokens: 900 });
  assert.equal(result.status, 'complete');
  assert.equal(result.wordCount, 30);
  assert.equal(result.attempts, MAX_CORRECTION_ATTEMPTS);
  assert.equal(result.reconciled, true);
  assert.equal(complete.correctionCalls().length, MAX_CORRECTION_ATTEMPTS);
  console.log('  ✓ bounded to ' + MAX_CORRECTION_ATTEMPTS + ' corrections, then reconciled to 30 words');
}

// D. Under-length draft cannot be padded: best draft preserved, reported incomplete.
{
  const complete = mockModel({ drafts: [documentOf(12)], corrections: [documentOf(12)] });
  const result = await pipeline({}, { complete });
  assert.equal(result.status, 'incomplete');
  assert.equal(result.wordCount, 12);
  assert.ok(result.body.includes('Pikachu'), 'the best available draft is preserved');
  assert.equal(result.attempts, MAX_CORRECTION_ATTEMPTS);
  assert.ok(result.issues.some((issue) => /exactly 30/.test(issue)));
  console.log('  ✓ under-length draft preserved and reported incomplete (no fabrication)');
}

// E. Empty drafts and empty corrections are handled without crashing.
{
  const complete = mockModel({ drafts: [''], corrections: [''] });
  const result = await pipeline({}, { complete });
  assert.equal(result.status, 'incomplete');
  assert.equal(result.attempts, 0);
  assert.ok(result.issues.length > 0);
  console.log('  ✓ empty model response reported as incomplete');

  const emptyCorrection = mockModel({ drafts: [documentOf(60)], corrections: [''] });
  const preserved = await pipeline({}, { complete: emptyCorrection });
  assert.equal(preserved.status, 'complete');
  assert.equal(preserved.wordCount, 30, 'the original draft is trimmed deterministically, never lost');
  assert.equal(preserved.reconciled, true);
  assert.ok(preserved.corrections.filter((entry) => entry.attempt !== 'polish').every((entry) => entry.empty === true));
  console.log('  ✓ empty correction keeps the previous draft and reconciles it');
}

// F. Quality problems trigger correction: placeholders, duplicated paragraphs, incomplete sentence.
{
  const placeholder = mockModel({
    drafts: ['# Pikachu\n\nThis section will discuss Pikachu in detail and explain what the report will detail about the subject with useful facts.'],
    corrections: [documentOf(30)],
  });
  const result = await pipeline({}, { complete: placeholder });
  assert.equal(result.status, 'complete');
  assert.equal(result.wordCount, 30);
  assert.ok(result.corrections.some((entry) => entry.recovery), 'placeholder draft is rewritten, not exported');
  console.log('  ✓ placeholder language corrected');

  const duplicate = 'Pikachu stores electricity in its cheek pouches and releases powerful electric attacks when threatened by danger. '.repeat(2);
  const duplicated = mockModel({ drafts: ['# Pikachu\n\n' + duplicate], corrections: [documentOf(30)] });
  const duplicateResult = await pipeline({}, { complete: duplicated });
  assert.equal(duplicateResult.status, 'complete');
  assert.ok(duplicateResult.corrections.length >= 1);
  console.log('  ✓ duplicated paragraph corrected');

  const truncated = mockModel({
    drafts: ['# Pikachu\n\nPikachu is an Electric-type Pokémon that stores electricity in its cheek pouches and releases'],
    corrections: [documentOf(30)],
  });
  const truncatedResult = await pipeline({}, { complete: truncated });
  assert.equal(truncatedResult.status, 'complete');
  assert.equal(truncatedResult.wordCount, 30);
  console.log('  ✓ incomplete sentence corrected');
}

// G. Titles and references never count towards the requested length.
{
  const withReferences = documentOf(30) + '\n\n## References\n\n[1] Pokémon official website. https://www.pokemon.com/pikachu';
  const complete = mockModel({ drafts: [withReferences] });
  const result = await pipeline({}, { complete });
  assert.equal(result.status, 'complete');
  assert.equal(result.wordCount, 30);
  assert.doesNotMatch(result.body, /## References/);
  assert.equal(complete.correctionCalls().length, 0);
  console.log('  ✓ title and reference list excluded from the count');
}

// H. Progress is monotonic, stage-accurate and never stuck.
{
  const updates = [];
  const complete = mockModel({ drafts: [documentOf(172)], corrections: [documentOf(50), documentOf(40), documentOf(30)] });
  const result = await pipeline({}, {
    complete,
    onProgress: (update) => updates.push(update),
  });
  assert.equal(result.status, 'complete');
  assert.ok(updates.length > 6);
  for (let i = 1; i < updates.length; i++) {
    assert.ok(updates[i].progress >= updates[i - 1].progress, 'progress must never go backwards');
  }
  const stages = new Set(updates.map((update) => update.stage));
  for (const stage of ['drafting', 'validating', 'correcting', 'finalising']) {
    assert.ok(stages.has(stage), 'missing progress stage: ' + stage);
  }
  const correcting = updates.filter((update) => update.stage === 'correcting');
  assert.ok(correcting.length >= 2, 'correction passes are reported');
  assert.ok(correcting.every((update) => update.progress >= 72 && update.progress <= 85));
  assert.ok(updates.filter((update) => update.stage !== 'complete').every((update) => update.progress <= 99));
  console.log('  ✓ progress is monotonic, reaches the correction stage and never sticks at 72%');
}

// I. Cancellation and model failures propagate without being reported as quality failures.
{
  const cancelled = async () => {
    const error = new Error('Stopped by user.');
    error.name = 'AbortError';
    throw error;
  };
  await assert.rejects(pipeline({}, { complete: cancelled }), (error) => error.name === 'AbortError');
  console.log('  ✓ cancellation propagates as AbortError');

  const failing = async () => { throw new Error('Model timeout after 30000 ms'); };
  await assert.rejects(pipeline({}, { complete: failing }), /Model timeout/);
  console.log('  ✓ model timeout propagates');
}

// J. Every supported length and document type uses the same rules and ends exact.
{
  for (const length of [25, 30, 50, 100, 150, 300, 500, 650]) {
    const complete = mockModel({ drafts: [documentOf(length)] });
    const result = await pipeline({ targetWords: length }, { complete });
    assert.equal(result.status, 'complete', length + '-word document should be accepted');
    assert.equal(result.wordCount, length);
  }
  console.log('  ✓ 25/30/50/100/150/300/500/650-word documents all validate exactly');

  for (const documentType of ['report', 'essay', 'article', 'research paper', 'study notes', 'technical documentation']) {
    const complete = mockModel({ drafts: [documentOf(100)] });
    const result = await pipeline({ targetWords: 100, documentType }, { complete });
    assert.equal(result.status, 'complete', documentType + ' should complete');
    assert.equal(result.wordCount, 100);
    const prompt = buildDraftPrompt({ ...baseOptions, targetWords: 100, documentType, sourceContext: '' });
    assert.match(prompt.user, /STYLE/);
  }
  console.log('  ✓ report, essay, article, research paper, study notes and technical documentation');
}

// K. No-research generation still works and forbids invented citations.
{
  const complete = mockModel({ drafts: [documentOf(30)] });
  const result = await pipeline({ researchAttempted: false, sourceContext: '' }, { complete });
  assert.equal(result.status, 'complete');
  const prompt = complete.calls[0];
  assert.match(prompt.user, /Do not invent citations or references/);
  assert.doesNotMatch(prompt.user, /ONLINE RESEARCH EXCERPTS/);
  console.log('  ✓ generation continues when online research is unavailable');
}

// L. Model-specific token budgets are respected.
{
  const tokenBudgets = { lite: 720, standard: 1000, pro: 1400 };
  for (const [tier, budget] of Object.entries(tokenBudgets)) {
    const complete = mockModel({ drafts: [documentOf(30)] });
    await pipeline({}, { complete, maxDraftTokens: budget, maxRepairTokens: budget + 100 });
    assert.equal(complete.calls[0].maxTokens, budget, tier + ' draft budget must be passed through');
  }
  console.log('  ✓ Lite, Standard and Pro token budgets are respected');
}

// M. Prompt construction includes the required hard constraints.
{
  const prompt = buildDraftPrompt({ ...baseOptions, targetWords: 30 });
  assert.match(prompt.user, /MAIN BODY WORD COUNT: EXACTLY 30 words/);
  assert.match(prompt.user, /Pikachu/);
  assert.match(prompt.user, /References\/Bibliography/);
  const correction = buildCorrectionPrompt({ ...baseOptions, actualWords: 38, draft: 'Draft text here.', attempt: 1 });
  assert.match(correction.user, /DIFFERENCE: \+8 words/);
  assert.match(correction.user, /CORRECTION 2 OF 3/);
  console.log('  ✓ draft and correction prompts carry the brief, count and difference');
}

// N. Evaluation itself is deterministic and shared with validation.
{
  const exact = evaluateDraft(bodyOf(30), { targetWords: 30 });
  assert.equal(exact.acceptable, true);
  const over = evaluateDraft(bodyOf(45), { targetWords: 30 });
  assert.equal(over.acceptable, false);
  assert.equal(over.difference, 15);
  assert.equal(countWords(bodyOf(45)), over.wordCount);
  const tracker = createProgressTracker(() => {});
  tracker.update('drafting', 'a', 1);
  tracker.update('validating', 'b', 0);
  assert.ok(tracker.percent >= 50);
  console.log('  ✓ validation uses the canonical counter');
}

// O. The reported failure: a 50-word draft that echoes the brief is not accepted.
const REPORTED_ECHO =
  'MAIN BODY WORD COUNT: EXACTLY 50 words. The title and any reference list are not part of this count. ' +
  'Write a structured, factual report: state the subject plainly, support each claim with specific information, ' +
  'and progress from context to meaning. No generic opening line about the importance of the topic.';
{
  const recovered = mockModel({ drafts: [REPORTED_ECHO, documentOf(50)], corrections: [documentOf(50)] });
  const result = await pipeline({ targetWords: 50 }, { complete: recovered });
  assert.equal(result.status, 'complete');
  assert.equal(result.wordCount, 50);
  assert.ok(result.corrections.some((entry) => entry.recovery && /prompt-echo/.test(entry.reason || '')), 'the echoed draft is recovered');
  assert.match(result.body, /Pikachu/);
  assert.doesNotMatch(result.body, /MAIN BODY WORD COUNT|generic opening line/);
  console.log('  ✓ exact-length prompt echo is rejected and rewritten');
}

// P. If recovery also fails, the echo is never reported as complete.
{
  const stuck = mockModel({ drafts: [REPORTED_ECHO], corrections: [REPORTED_ECHO] });
  const result = await pipeline({ targetWords: 50 }, { complete: stuck });
  assert.equal(result.status, 'incomplete');
  assert.ok(result.blocking.includes('prompt-echo'));
  console.log('  ✓ an unrecovered prompt echo is reported incomplete, never exported as complete');
}

// Q. The final polish pass is accepted only when it still passes every check.
{
  const accepted = mockModel({ drafts: [documentOf(30)], polish: [documentOf(30)] });
  const result = await pipeline({}, { complete: accepted, polish: true });
  assert.equal(result.status, 'complete');
  const polishEntry = result.corrections.find((entry) => entry.attempt === 'polish');
  assert.ok(polishEntry && polishEntry.accepted === true, 'polish pass should be accepted');

  const rejected = mockModel({ drafts: [documentOf(30)], polish: [REPORTED_ECHO] });
  const kept = await pipeline({ targetWords: 30 }, { complete: rejected, polish: true });
  assert.equal(kept.status, 'complete');
  const rejectedEntry = kept.corrections.find((entry) => entry.attempt === 'polish');
  assert.equal(rejectedEntry.accepted, false);
  assert.match(kept.body, /Pikachu/);
  console.log('  ✓ final polish is guarded by the same content and word-count checks');
}

// R. Explicit user parameters are enforced in the real pipeline loop.
{
  const bulleted = documentOf(30) + '\n\n- Yellow fur\n- Electric attacks';
  const complete = mockModel({ drafts: [bulleted, documentOf(30)], corrections: [documentOf(30)] });
  const result = await pipeline({ targetWords: null, instructions: 'Do not use bullet points.' }, { complete });
  assert.equal(result.status, 'complete');
  assert.ok(result.corrections.some((entry) => entry.recovery || entry.attempt > 0), 'a parameter violation triggers a rewrite or correction');
  assert.doesNotMatch(result.body, /^- /m);
  console.log('  ✓ a forbidden bullet list is corrected before completion');
}

console.log('All generation-pipeline tests passed.');
