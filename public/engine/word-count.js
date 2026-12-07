/**
 * K2-X canonical word counting.
 *
 * One definition is used by generation, validation, correction, display and export:
 *   - a word is a run of Unicode letters/digits, optionally joined by apostrophes
 *     (don't, Pikachu's) or hyphens (Electric-type, well-known) — each counts once;
 *   - the document title (leading Markdown H1) is never counted;
 *   - a reference list ("## References", "## Sources", "## References and source notes")
 *     is never counted;
 *   - Markdown/HTML formatting, fenced code, bare URLs and citation markers
 *     ([S1], [2], [^1]) are not counted.
 *
 * This module has no browser or Node dependencies so the same code runs in the
 * WebLLM pipeline and on the server.
 */

export const REFERENCE_HEADING_PATTERN = /^\s*#{1,3}\s+(?:references?|bibliography|works cited|source list|sources?|source notes|references and source notes|sources and references)\s*:?\s*$/i;

export const WORD_PATTERN = /[\p{L}\p{N}]+(?:['\u2019][\p{L}\p{N}]+)*(?:-[\p{L}\p{N}]+)*/gu;

function normaliseLineEndings(value) {
  return String(value == null ? '' : value).replace(/\r\n?/g, '\n');
}

/**
 * Split Markdown into the three counted regions of a K2-X document.
 * @returns {{title: string, body: string, references: string, hasReferences: boolean}}
 */
export function splitDocumentStructure(markdown) {
  const lines = normaliseLineEndings(markdown).split('\n');
  const referenceIndex = lines.findIndex((line) => REFERENCE_HEADING_PATTERN.test(line));
  const mainLines = referenceIndex >= 0 ? lines.slice(0, referenceIndex) : lines.slice();
  const referenceLines = referenceIndex >= 0 ? lines.slice(referenceIndex) : [];
  while (mainLines.length && !mainLines[mainLines.length - 1].trim()) mainLines.pop();
  while (referenceLines.length && !referenceLines[0].trim()) referenceLines.shift();

  let title = '';
  const first = mainLines.findIndex((line) => line.trim());
  if (first >= 0) {
    const heading = /^\s*#\s+(.+?)\s*$/.exec(mainLines[first]);
    if (heading) {
      title = heading[1].replace(/[*_`]/g, '').trim();
      mainLines.splice(first, 1);
    }
  }
  return {
    title,
    body: mainLines.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    references: referenceLines.join('\n').trim(),
    hasReferences: referenceLines.length > 0,
  };
}

/** Remove the title heading (and the reference list) and return the counted body. */
export function stripReferenceSection(markdown) {
  return splitDocumentStructure(markdown).body;
}

/** Remove only the leading H1 title, keeping references untouched. */
export function stripDocumentTitle(markdown) {
  const lines = normaliseLineEndings(markdown).split('\n');
  const first = lines.findIndex((line) => line.trim());
  if (first >= 0 && /^\s*#\s+/.test(lines[first])) lines.splice(first, 1);
  return lines.join('\n').trim();
}

/** Reduce Markdown to prose tokens without counting formatting or citations. */
export function normaliseForCounting(text) {
  return normaliseLineEndings(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[S\d+\]/gi, ' ')
    .replace(/\[\^?\d{1,3}\]/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/^[ \t]*>[ \t]?/gm, '')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, '')
    .replace(/^[ \t]*(?:[-*_])(?:[ \t]*[-*_]){2,}[ \t]*$/gm, ' ')
    .replace(/[*_~`|]/g, ' ')
    .replace(/\u00a0/g, ' ');
}

/** Canonical word count for arbitrary text (no title/reference handling). */
export function countWords(text) {
  const matches = normaliseForCounting(text).match(WORD_PATTERN);
  return matches ? matches.length : 0;
}

/** Canonical word count for a complete document (title and references excluded). */
export function countDocumentWords(markdown) {
  return countWords(splitDocumentStructure(markdown).body);
}

function collectTokens(text) {
  const tokens = [];
  const re = new RegExp(WORD_PATTERN.source, 'gu');
  let match;
  while ((match = re.exec(text)) !== null) tokens.push({ start: match.index, end: match.index + match[0].length });
  return tokens;
}

function tidyTail(text) {
  let value = text.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  value = value.replace(/[\s*_~`|>#\-–—,;:]+$/, '');
  if (!value) return value;
  // Drop unbalanced inline emphasis left behind by the cut.
  for (const marker of ['**', '__', '*', '_']) {
    const occurrences = value.split(marker).length - 1;
    if (occurrences % 2 === 1) value = value.slice(0, value.lastIndexOf(marker)).trimEnd();
  }
  value = value.replace(/[\s,;:–—-]+$/, '');
  if (!/[.!?"'\u201d\u2019)\]]$/.test(value)) value += '.';
  return value;
}

/**
 * Deterministically shorten a body to an exact word count.
 * Never invents or pads text: an under-length body is reported, not fabricated.
 * @returns {{status: 'ok'|'too-short'|'invalid', text: string, wordCount: number}}
 */
export function trimToWordCount(body, targetWords) {
  const target = Number(targetWords);
  const source = normaliseLineEndings(body).trim();
  if (!Number.isInteger(target) || target < 1) {
    return { status: 'invalid', text: source, wordCount: countWords(source) };
  }
  let current = source;
  let tokens = collectTokens(current);
  if (tokens.length < target) return { status: 'too-short', text: current, wordCount: tokens.length };

  // Prefer removing whole trailing sentences so the shortened draft still reads naturally.
  const sentences = current.match(/[^.!?\n]+[.!?]+(?:["'\u201d\u2019)\]]+)?(?:\s+|$)|[^.!?\n]+$/g) || [];
  while (sentences.length > 1 && tokens.length > target) {
    const candidateSentences = sentences.slice(0, -1);
    const candidate = candidateSentences.join('').trim();
    const candidateCount = countWords(candidate);
    if (candidateCount < target) break;
    sentences.pop();
    current = candidate;
    tokens = collectTokens(current);
    if (tokens.length === target) return { status: 'ok', text: current, wordCount: target };
  }

  tokens = collectTokens(current);
  let guard = 0;
  while (tokens.length > target && guard++ < 4096) {
    const cut = tokens[target - 1] ? tokens[target - 1].end : tokens[tokens.length - 1].end;
    current = tidyTail(current.slice(0, cut));
    tokens = collectTokens(current);
  }
  const wordCount = tokens.length;
  if (wordCount === target) return { status: 'ok', text: current, wordCount };
  if (wordCount < target) return { status: 'too-short', text: current, wordCount };
  return { status: 'invalid', text: current, wordCount };
}

/**
 * Final reconciliation for an exact-length request.
 * Trims an over-length body to the requirement and reports an under-length body.
 */
export function reconcileWordCount(body, targetWords) {
  const structure = splitDocumentStructure(body);
  const trimmed = trimToWordCount(structure.body, targetWords);
  return { ...trimmed, references: structure.references };
}
