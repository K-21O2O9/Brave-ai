const FORMAT_PATTERN = /\b(pdf|docx|word|markdown|md|txt|text)\b/i;
const DOCUMENT_TYPES = [
  'research paper', 'business plan', 'lesson plan', 'study notes', 'technical report',
  'annual report', 'progress report', 'scientific report', 'case study', 'white paper',
  'dissertation', 'thesis', 'manual', 'policy', 'procedure', 'minutes', 'resume',
  'curriculum vitae', 'cv', 'worksheet', 'presentation', 'report', 'essay', 'letter',
  'proposal', 'summary', 'guide', 'article', 'email', 'document',
];
const CREATE_VERB = /\b(create|write|draft|prepare|generate|make|produce|compose|build|develop)\b/i;
const EDIT_VERB = /\b(edit|revise|proofread|correct|rewrite|polish|improve|restructure|update|redraft|review|shorten|expand)\b/i;

function inferFormat(text) {
  const word = String(text || '').match(FORMAT_PATTERN)?.[1]?.toLowerCase() || '';
  if (word === 'word' || word === 'docx') return 'docx';
  if (word === 'md' || word === 'markdown') return 'markdown';
  if (word === 'txt' || word === 'text') return 'txt';
  return word || 'markdown';
}

function cleanTopic(original, type) {
  let topic = String(original).split(/\b(audience|depth|length|tone|style|language|instructions|requirements)\s*:/i)[0];
  topic = topic
    .replace(/\b(?:as|in|on|into|to)\s+(?:the\s+)?(?:pdf|docx|word|markdown|md|txt|text|html)(?:\s+format)?\b/gi, ' ')
    .replace(/\b(?:pdf|docx|markdown|html)\s+format\b/gi, ' ')
    .replace(/\b(?:create|write|draft|prepare|generate|make|produce|compose|build|develop)\b/gi, ' ')
    .replace(/\b(?:a|an|the|please|me|my|our|some|complete|original)\b/gi, ' ')
    .replace(new RegExp('\\b' + type + 's?\\b', 'gi'), ' ')
    .replace(/\b(?:about|on|regarding|concerning|based on|format)\b/gi, ' ')
    .replace(/\b(?:document|file|concise|standard|detailed|comprehensive|professional|academic|scientific|technical)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:,-]+|[\s:,.!?-]+$/g, '')
    .trim();
  return topic || String(original).trim();
}

export function understandRequest(input) {
  const original = String(input || '').trim();
  const lower = original.toLowerCase();
  const type = DOCUMENT_TYPES.find((item) => new RegExp('\\b' + item + '\\b', 'i').test(lower)) || '';
  const format = inferFormat(original);
  const isEdit = EDIT_VERB.test(original) && /\b(document|file|paper|report|essay|paragraph|section|text|pdf|docx|manuscript|draft)\b/i.test(original);
  const isCreate = CREATE_VERB.test(original) && Boolean(type || FORMAT_PATTERN.test(original));
  const isDocument = isEdit || isCreate;
  const topic = isCreate ? cleanTopic(original, type || 'document') : original;
  const titleText = topic.charAt(0).toUpperCase() + topic.slice(1);
  return {
    isDocument,
    isEdit,
    format,
    type: type || (isEdit ? 'document edit' : 'document'),
    topic,
    title: titleText.slice(0, 140),
  };
}
