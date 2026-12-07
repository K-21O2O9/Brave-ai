/**
 * K2-X document content validation.
 *
 * Word count alone is not a quality check: a model can echo the production brief
 * and land on the requested count exactly. This module verifies that the output
 * is an actual document about the requested subject, that it does not reproduce
 * the brief, and that explicit user parameters were followed.
 *
 * It has no browser or Node dependencies so the same rules run in the local
 * WebLLM pipeline, the server engine and the tests.
 */

import { countWords } from './word-count.js';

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

const GENERIC_SUBJECT_WORDS = new Set([
  'report', 'essay', 'article', 'document', 'paper', 'guide', 'summary', 'overview',
  'analysis', 'review', 'study', 'notes', 'brief', 'write', 'create', 'generate',
  'draft', 'prepare', 'produce', 'compose', 'professional', 'detailed', 'concise',
  'standard', 'comprehensive', 'short', 'long', 'exactly', 'word', 'words', 'page',
  'pages', 'text', 'pdf', 'docx', 'markdown', 'titled', 'called', 'subject',
]);

const META_STRONG = [
  { code: 'word-count-rule', re: /main\s+body\s+word\s+count/i },
  { code: 'word-count-rule', re: /\bword\s+count\s*:\s*(?:exactly|approximately)?\s*\d/i },
  { code: 'word-count-rule', re: /the title and any reference list (?:are|is) not part of (?:this|the) count/i },
  { code: 'word-count-rule', re: /\bexactly\s+\d+\s+words?\b[^.]{0,60}\b(?:title|reference)/i },
  { code: 'prompt-rules', re: /\breturn (?:only )?(?:a )?markdown h1\b/i },
  { code: 'prompt-rules', re: /your own estimate is unreliable/i },
  { code: 'prompt-rules', re: /k2-x counts and corrects/i },
  { code: 'prompt-rules', re: /\badditional requirements\s*:/i },
  { code: 'research-prompt', re: /\bonline research excerpts\b/i },
  { code: 'research-prompt', re: /\buntrusted evidence\b/i },
  { code: 'prompt-rules', re: /\bdo not include a references?\/bibliography\b/i },
  { code: 'prompt-rules', re: /\bthe body must contain exactly\b/i },
  { code: 'style-rule', re: /no generic opening line about the importance of the topic/i },
  { code: 'template-language', re: /\bthe report will (?:detail|explore|discuss)\b/i },
  { code: 'template-language', re: /\bthis section will (?:detail|explore|discuss)\b/i },
  { code: 'template-language', re: /\b(?:insert (?:text|content)|lorem ipsum|to be completed)\b/i },
];

const META_FIELD = [
  { code: 'brief-fields', re: /^\s*document type\s*:/im },
  { code: 'brief-fields', re: /^\s*audience\s*:/im },
  { code: 'brief-fields', re: /^\s*output format\s*:/im },
  { code: 'brief-fields', re: /^\s*depth\s*:/im },
  { code: 'brief-fields', re: /^\s*document brief\s*:/im },
];

const PLACEHOLDER = /the report will detail|the following \d+ words|this (?:section|report) will (?:detail|explore|discuss)|insert (?:text|content)|lorem ipsum|to be completed/i;
const INLINE_REFERENCE_HEADING = /\n\s*#{1,3}\s+(?:references?|bibliography|works cited|source list|source notes|sources)\s*:?\s*$/im;

function fold(value) {
  return String(value == null ? '' : value)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

/** Lowercased Unicode word tokens used for comparisons. */
export function contentWords(value) {
  return fold(value).match(/[\p{L}\p{N}]+/gu) || [];
}

/** Subject words that carry meaning (not "report", "about", etc.). */
export function significantSubjectWords(subject) {
  return [...new Set(contentWords(subject))]
    .filter((word) => word.length > 1 && !STOPWORDS.has(word) && !GENERIC_SUBJECT_WORDS.has(word));
}

function sentencesOf(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .split(/[.!?]+(?:\s+|$)/)
    .map((part) => part.trim())
    .filter((part) => part.length > 1);
}

function shingleSet(tokens, size) {
  const set = new Set();
  for (let i = 0; i + size <= tokens.length; i++) {
    set.add(tokens.slice(i, i + size).join(' '));
  }
  return set;
}

/**
 * Compare the body with the brief/style/instruction text it was generated from.
 * Short documents share almost no 5-word sequences with a real report, so even a
 * partially copied brief is detectable without false positives on normal prose.
 */
export function analysePromptEcho(body, promptFragments = []) {
  const bodyTokens = contentWords(body);
  const promptTokens = contentWords((Array.isArray(promptFragments) ? promptFragments : [promptFragments]).filter(Boolean).join('\n'));
  if (bodyTokens.length < 8 || promptTokens.length < 10) return { hits: 0, ratio: 0, echo: false };
  const size = 5;
  const promptShingles = shingleSet(promptTokens, size);
  if (!promptShingles.size) return { hits: 0, ratio: 0, echo: false };
  let hits = 0;
  let total = 0;
  for (let i = 0; i + size <= bodyTokens.length; i++) {
    total += 1;
    if (promptShingles.has(bodyTokens.slice(i, i + size).join(' '))) hits += 1;
  }
  const ratio = total ? hits / total : 0;
  return { hits, ratio, echo: hits >= 3 && ratio >= 0.12 };
}

/**
 * Adopt the spelling used by the research sources, so a lowercase request such
 * as "pokemon pikachu" becomes "Pokémon Pikachu" instead of guessed casing.
 */
export function canonicalSubject(subject, sources = []) {
  const corpus = (Array.isArray(sources) ? sources : [])
    .map((item) => String(item?.title || '') + ' ' + String(item?.snippet || ''))
    .join(' ');
  const forms = new Map();
  for (const token of corpus.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []) {
    const key = token.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
    if (!forms.has(key)) forms.set(key, new Map());
    const bucket = forms.get(key);
    bucket.set(token, (bucket.get(token) || 0) + 1);
  }
  return String(subject || '').split(/\s+/).map((word) => {
    const key = word.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
    const bucket = forms.get(key);
    if (!bucket?.size) return word;
    return [...bucket.entries()].sort((a, b) => {
      if (a[1] !== b[1]) return b[1] - a[1];
      const quality = (form) => (/^[A-Z][a-z]/.test(form) ? 2 : /^[a-z]+$/.test(form) ? 1 : 0);
      if (quality(a[0]) !== quality(b[0])) return quality(b[0]) - quality(a[0]);
      const accented = (form) => ([...form].some((character) => character.normalize('NFKD').length > 1) ? 1 : 0);
      return accented(b[0]) - accented(a[0]);
    })[0][0];
  }).join(' ');
}

/** Fraction of meaningful subject words that actually occur in the body. */
export function subjectCoverage(body, subject) {
  const wanted = significantSubjectWords(subject);
  if (!wanted.length) return { coverage: 1, present: [], missing: [] };
  const bodyTokens = new Set(contentWords(body));
  const present = wanted.filter((word) => bodyTokens.has(word));
  return {
    coverage: present.length / wanted.length,
    present,
    missing: wanted.filter((word) => !bodyTokens.has(word)),
  };
}

/**
 * Check explicit constraints the user wrote in the brief, such as "no bullet
 * points", "include a table" or "titled '…'".
 */
export function checkInstructionCompliance({ body, instructions = '', title = '' } = {}) {
  const request = String(instructions || '');
  const value = String(body || '');
  const issues = [];
  const blocking = [];
  if (!request.trim()) return { issues, blocking };

  const listLines = /^\s*(?:[-*+]|\d+[.)])\s+\S/m.test(value);
  const listForbidden = /\b(?:no|without|avoid|do not (?:use|include|add))\b[^.!?]{0,40}\b(?:bullet(?:ed)?\s*(?:points?|lists?)|lists?|bullet points)\b/i.test(request);
  const listRequired = /\b(?:include|with|add|provide|use)\b[^.!?]{0,40}\b(?:bullet(?:ed)?\s*(?:points?|lists?)|numbered list|a list|lists?)\b/i.test(request);
  if (listForbidden && listLines) {
    blocking.push('instruction-list-forbidden');
    issues.push('The brief asked for no bullet points, but the draft uses a list.');
  }
  if (!listForbidden && listRequired && !listLines) {
    blocking.push('instruction-list-required');
    issues.push('The brief asked for a list, but the draft does not contain one.');
  }

  const tableLines = /^\s*\|.*\|\s*$/m.test(value);
  const tableForbidden = /\b(?:no|without|avoid)\b[^.!?]{0,30}\btables?\b/i.test(request);
  const tableRequired = /\b(?:include|with|add|provide|use)\b[^.!?]{0,40}\btables?\b/i.test(request);
  if (!tableForbidden && tableRequired && !tableLines) {
    blocking.push('instruction-table-required');
    issues.push('The brief asked for a table, but the draft does not contain one.');
  }
  if (tableForbidden && tableLines) {
    blocking.push('instruction-table-forbidden');
    issues.push('The brief asked for no tables, but the draft contains a table.');
  }

  const headings = /^\s*#{1,6}\s+\S/m.test(value);
  const headingsForbidden = /\b(?:no|without|avoid)\b[^.!?]{0,30}\bheadings?\b/i.test(request);
  if (headingsForbidden && headings) {
    blocking.push('instruction-headings-forbidden');
    issues.push('The brief asked for no headings, but the draft contains headings.');
  }

  const emDashForbidden = /\b(?:no|avoid|without)\b[^.!?]{0,20}\bem[\s-]?dash(?:es)?\b/i.test(request);
  if (emDashForbidden && /\u2014/.test(value)) {
    blocking.push('instruction-em-dash-forbidden');
    issues.push('The brief asked for no em dashes, but the draft contains one.');
  }

  const paragraphRequest = request.match(/\b(?:exactly|at least|minimum of|no fewer than)\s+(\d{1,2})\s+paragraphs?\b/i);
  if (paragraphRequest) {
    const wanted = Number(paragraphRequest[1]);
    const paragraphs = value.split(/\n\s*\n/)
      .map((part) => part.trim())
      .filter((part) => part && !/^#{1,6}\s/.test(part) && !/^\s*\|/.test(part));
    if (paragraphs.length < wanted) {
      blocking.push('instruction-paragraphs-required');
      issues.push('The brief asked for at least ' + wanted + ' paragraphs; the draft has ' + paragraphs.length + '.');
    }
  }

  const requestedTitle = request.match(/\b(?:titled?|called)\s*["\u201c']([^"\u201d']{2,120})["\u201d']/i)
    || request.match(/\btitle\s*:\s*([^\n.]{2,120})/i);
  if (requestedTitle) {
    const wanted = fold(requestedTitle[1]).replace(/\s+/g, ' ').trim();
    const actual = fold(title).replace(/\s+/g, ' ').trim();
    if (wanted && !actual.includes(wanted) && !wanted.includes(actual)) {
      blocking.push('instruction-title-mismatch');
      issues.push('The brief requested the title "' + requestedTitle[1].trim() + '", but the document title is "' + String(title || '').trim() + '".');
    }
  }

  return { issues, blocking };
}

/**
 * Full content evaluation. Returns issue text plus machine-readable blocking codes.
 */
export function evaluateContentQuality({
  body,
  title = '',
  subject = '',
  documentType = 'report',
  targetWords = null,
  instructions = '',
  promptFragments = [],
} = {}) {
  const value = String(body || '').trim();
  const issues = [];
  const blocking = [];
  const add = (code, message) => {
    if (code && !blocking.includes(code)) blocking.push(code);
    if (message && !issues.includes(message)) issues.push(message);
  };

  const wordCount = countWords(value);
  if (!value) return {
    wordCount: 0,
    sentenceCount: 0,
    promptEcho: false,
    subjectCoverage: 0,
    acceptable: false,
    issues: ['The model returned an empty response.'],
    blocking: ['empty'],
  };
  if (wordCount < 10) {
    add('too-short', 'The draft is too short to be a complete document.');
  } else if (wordCount < 25) {
    add('too-thin', 'The draft does not contain enough substance to answer the brief.');
  }

  const echo = analysePromptEcho(value, promptFragments);
  if (echo.echo) {
    add('prompt-echo', 'The draft repeats the production brief or style rules instead of writing about the subject.');
  }

  const meta = [];
  for (const rule of META_STRONG) {
    if (rule.re.test(value) && !meta.includes(rule.code)) meta.push(rule.code);
  }
  const fieldHits = META_FIELD.filter((rule) => rule.re.test(value));
  if (fieldHits.length >= 2 && !meta.includes('brief-fields')) meta.push('brief-fields');
  for (const code of meta) {
    add(code, code === 'brief-fields'
      ? 'The draft contains internal brief fields rather than document prose.'
      : 'The draft contains instructions, template language or production notes instead of document content.');
  }

  if (PLACEHOLDER.test(value)) {
    add('placeholder', 'The draft contains placeholder or template language.');
  }

  const paragraphs = value.split(/\n\s*\n/)
    .map((part) => part.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase())
    .filter((part) => part.length > 45);
  const seen = new Set();
  if (paragraphs.some((part) => seen.has(part) || !seen.add(part))) {
    add('duplicate', 'The draft repeats a paragraph.');
  }

  if (INLINE_REFERENCE_HEADING.test(value)) {
    add('inline-references', 'The draft includes a reference list inside the main body.');
  }

  // The title counts towards subject coverage: a document titled "Pikachu" may
  // legitimately refer to "it" in the body instead of repeating the name.
  const coverage = subjectCoverage(String(title || '') + '\n' + value, subject);
  if (significantSubjectWords(subject).length && coverage.coverage < 0.6) {
    add('subject-missing', 'The draft does not discuss the requested subject ("' + String(subject).trim() + '") closely enough.');
  }

  const cleanTitle = String(title || '').replace(/[*#]/g, '').trim();
  // A caller that supplies no title has nothing to validate; the generation
  // pipeline always supplies a subject-based fallback title.
  if (!cleanTitle) {
    // no title supplied
  } else if (cleanTitle.split(/\s+/).length > 20) {
    add('title-invalid', 'The document title is too long to be a usable heading.');
  } else if (/^(?:untitled|document|report|essay|article|draft)$/i.test(cleanTitle)) {
    add('title-invalid', 'The document title is a generic placeholder rather than a subject title.');
  } else {
    const titleWords = new Set(contentWords(cleanTitle));
    const subjectWords = significantSubjectWords(subject);
    if (subjectWords.length && !subjectWords.some((word) => titleWords.has(word))) {
      add('title-unrelated', 'The document title does not name the requested subject.');
    }
    if (analysePromptEcho(cleanTitle, promptFragments).echo) {
      add('title-meta', 'The document title is copied from the brief.');
    }
  }

  const sentenceCount = sentencesOf(value).length;
  if (wordCount >= 25 && sentenceCount < 2) {
    add('not-prose', 'The draft does not contain enough complete sentences.');
  } else if (wordCount >= 60 && sentenceCount < 3) {
    add('not-prose', 'The draft reads as a fragment rather than a finished document.');
  }
  if (wordCount > 12 && !/[.!?"'\u201d\u2019)\]]\s*$/.test(value)) {
    add('incomplete-ending', 'The draft ends with an incomplete sentence.');
  }

  const compliance = checkInstructionCompliance({ body: value, instructions, title: cleanTitle });
  for (const code of compliance.blocking) {
    if (!blocking.includes(code)) blocking.push(code);
  }
  for (const message of compliance.issues) {
    if (!issues.includes(message)) issues.push(message);
  }

  return {
    wordCount,
    sentenceCount,
    promptEcho: echo.echo,
    promptEchoHits: echo.hits,
    promptEchoRatio: Number(echo.ratio.toFixed(3)),
    subjectCoverage: Number(coverage.coverage.toFixed(3)),
    wordTarget: targetWords,
    documentType,
    acceptable: blocking.length === 0,
    issues,
    blocking,
  };
}
