const FORMAT_PATTERN = /\b(pdf|markdown|md|txt|text)\b/i;
const DOCUMENT_TYPES = [
  'research paper', 'business plan', 'lesson plan', 'study notes',
  'report', 'essay', 'letter', 'proposal', 'summary', 'guide',
  'article', 'minutes', 'email', 'resume', 'cv', 'worksheet', 'document',
];

export function understandRequest(input) {
  const original = String(input || '').trim();
  const formatMatch = original.match(FORMAT_PATTERN);
  const formatWord = (formatMatch?.[1] || '').toLowerCase();
  const format = ['word', 'docx'].includes(formatWord) ? 'docx'
    : ['md', 'markdown'].includes(formatWord) ? 'markdown'
    : ['txt', 'text'].includes(formatWord) ? 'txt'
    : formatWord || 'markdown';
  const lower = original.toLowerCase();
  const type = DOCUMENT_TYPES.find((item) => lower.includes(item)) || '';
  const hasCreationVerb = /\b(create|write|draft|prepare|generate|make|produce|compose|build)\b/i.test(original);
  const isDocument = Boolean(hasCreationVerb && (type || formatMatch));
  if (!isDocument) return { isDocument: false, format, type: '', topic: original, title: '' };

  const topic = original.split(/\b(audience|depth)\b/i)[0]
    .replace(/\b(as|in|on|into)\s+(the\s+)?(pdf|docx|word|markdown|md|txt|text|html)(\s+format)?\b/gi, ' ')
    .replace(/\b(word document|word file|text file)\b/gi, ' ')
    .replace(/\b(pdf|markdown|html)\b/gi, ' ')
    .replace(/\b(create|write|draft|prepare|generate|make|produce|compose|build)\b/gi, ' ')
    .replace(/\b(me|please|a|an|the|my|our|some)\b/gi, ' ')
    .replace(/\b(research paper|business plan|lesson plan|study notes|report|essay|letter|proposal|summary|guide|article|minutes|email|resume|cv|worksheet|documentation|document)s?\b/gi, ' ')
    .replace(/\b(about|on|for|regarding|concerning|based on|format)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:,-]+|[\s:,.!?-]+$/g, '')
    .trim();
  const cleanTopic = topic || original;
  const title = cleanTopic.charAt(0).toUpperCase() + cleanTopic.slice(1);
  return { isDocument: true, format, type: type || 'document', topic: cleanTopic, title: title.slice(0, 120) };
}
