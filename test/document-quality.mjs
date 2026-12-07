import assert from 'node:assert/strict';
import {
  evaluateContentQuality,
  analysePromptEcho,
  subjectCoverage,
  canonicalSubject,
} from '../public/engine/document-quality.js';
import { evaluateDraft, buildDraftPrompt } from '../public/engine/document-pipeline.js';
import { countWords } from '../public/engine/word-count.js';

// The exact document returned for the reported "50 word report on Pokémon Pikachu"
// request. It reproduces the brief and the style guide, and happens to be exactly
// 50 words, which the old validator accepted as complete.
const REPORTED_FAILURE =
  'MAIN BODY WORD COUNT: EXACTLY 50 words. The title and any reference list are not part of this count. ' +
  'Write a structured, factual report: state the subject plainly, support each claim with specific information, ' +
  'and progress from context to meaning. No generic opening line about the importance of the topic.';

const brief = buildDraftPrompt({
  subject: 'pokemon pikachu',
  documentType: 'report',
  audience: 'general reader',
  targetWords: 50,
  depth: 'standard',
  format: 'pdf',
  sourceContext: '',
  researchAttempted: false,
});
const promptFragments = [brief.user, brief.system];

// A. The reported failure is exactly 50 words and must still be rejected.
assert.equal(countWords(REPORTED_FAILURE), 50, 'regression fixture must stay at 50 words');
const echo = evaluateContentQuality({
  body: REPORTED_FAILURE,
  title: 'pokemon pikachu',
  subject: 'pokemon pikachu',
  targetWords: 50,
  promptFragments,
});
assert.equal(echo.promptEcho, true);
assert.ok(echo.blocking.includes('prompt-echo'));
assert.equal(echo.acceptable, false);
assert.equal(analysePromptEcho(REPORTED_FAILURE, promptFragments).echo, true);
console.log('  ✓ the reported exact-50-word prompt echo is rejected');

// B. A real 50-word report about the subject passes the same checks.
const REAL_REPORT =
  'Pikachu is an Electric-type Pokémon introduced in the 1996 Pokémon games. ' +
  'It stores electricity in cheek pouches and releases it through attacks such as Thunderbolt. ' +
  'Pikachu became the franchise mascot in the animated series with Ash Ketchum. ' +
  'The species evolves from Pichu and can become Raichu with a Thunder Stone.';
assert.equal(countWords(REAL_REPORT), 50, 'real report fixture must be exactly 50 words');
const realBody = evaluateContentQuality({
  body: REAL_REPORT,
  title: 'Pikachu',
  subject: 'pokemon pikachu',
  targetWords: 50,
  promptFragments,
});
assert.equal(realBody.promptEcho, false);
assert.equal(realBody.blocking.length, 0, realBody.issues.join(' '));
assert.equal(realBody.acceptable, true);
const realPipeline = evaluateDraft(REAL_REPORT, {
  targetWords: 50,
  subject: 'pokemon pikachu',
  title: 'Pikachu',
  promptFragments,
});
assert.equal(realPipeline.acceptable, true);
console.log('  ✓ a genuine 50-word report passes content, title and word-count checks');

// C. Content that ignores the subject is rejected even when the word count is exact.
const wrongSubject = evaluateContentQuality({
  body: REAL_REPORT.replace(/Pikachu/g, 'Voltorb').replace(/Pichu/g, 'Voltorb'),
  title: 'Voltorb',
  subject: 'pokemon pikachu',
  targetWords: 50,
});
assert.ok(wrongSubject.blocking.includes('subject-missing'));
assert.equal(subjectCoverage(wrongSubject, 'pokemon pikachu').coverage, 0);
console.log('  ✓ content about the wrong subject is rejected');

// D. Titles copied from the brief or unrelated to the subject are rejected.
const copiedTitle = evaluateContentQuality({
  body: REAL_REPORT,
  title: 'MAIN BODY WORD COUNT: EXACTLY 50 words. The title and any reference list are not part of this count',
  subject: 'pokemon pikachu',
});
assert.ok(copiedTitle.blocking.some((code) => code.startsWith('title-')));
const unrelatedTitle = evaluateContentQuality({
  body: REAL_REPORT,
  title: 'Quarterly Financial Summary',
  subject: 'pokemon pikachu',
});
assert.ok(unrelatedTitle.blocking.includes('title-unrelated'));
console.log('  ✓ prompt-derived and unrelated titles are rejected');

// E. Explicit user parameters are enforced.
const bulletDraft = REAL_REPORT + '\n\n- Yellow fur\n- Electric attacks';
const bulletBan = evaluateContentQuality({
  body: bulletDraft,
  title: 'Pikachu',
  subject: 'pokemon pikachu',
  instructions: 'Do not use bullet points.',
});
assert.ok(bulletBan.blocking.includes('instruction-list-forbidden'));

const listRequest = evaluateContentQuality({
  body: REAL_REPORT,
  title: 'Pikachu',
  subject: 'pokemon pikachu',
  instructions: 'Include a bulleted list of key facts.',
});
assert.ok(listRequest.blocking.includes('instruction-list-required'));

const tableRequest = evaluateContentQuality({
  body: REAL_REPORT,
  title: 'Pikachu',
  subject: 'pokemon pikachu',
  instructions: 'Include a table of key statistics.',
});
assert.ok(tableRequest.blocking.includes('instruction-table-required'));

const titleRequest = evaluateContentQuality({
  body: REAL_REPORT,
  title: 'Pikachu',
  subject: 'pokemon pikachu',
  instructions: 'Create a report titled "Electric Icon".',
});
assert.ok(titleRequest.blocking.includes('instruction-title-mismatch'));
console.log('  ✓ bullet, list, table and requested-title parameters are checked');

// F. Instruction compliance passes when the explicit parameter is met.
const tableDraft = REAL_REPORT + '\n\n| Attribute | Value |\n| --- | --- |\n| Type | Electric |\n| Debut | 1996 |';
const tableMet = evaluateContentQuality({
  body: tableDraft,
  title: 'Pikachu',
  subject: 'pokemon pikachu',
  instructions: 'Include a table of key statistics.',
});
assert.equal(tableMet.blocking.includes('instruction-table-required'), false);
console.log('  ✓ a requested table satisfies the parameter check');

// G. Non-English subjects are not rejected just because of casing or accents.
const accented = evaluateContentQuality({
  body: REAL_REPORT,
  title: 'Pikachu',
  subject: 'Pokémon Pikachu',
});
assert.equal(accented.subjectCoverage, 1);
console.log('  ✓ accent and casing differences do not hide the subject');

// H. Research sources supply the authoritative spelling for the title.
assert.equal(
  canonicalSubject('pokemon pikachu', [{
    title: 'Pikachu',
    snippet: 'Pikachu is an Electric-type Pokémon introduced in Generation I. Pokémon is the franchise name.',
  }]),
  'Pokémon Pikachu'
);
assert.equal(canonicalSubject('iphone battery', [{ title: 'iPhone battery', snippet: 'The iPhone battery lasts.' }]), 'iPhone battery');
console.log('  ✓ research-sourced spelling produces a professional subject and title');

console.log('All document-quality tests passed.');
