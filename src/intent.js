const FORMATS = {
  pdf: 'pdf', '.pdf': 'pdf',
  docx: 'docx', word: 'docx', 'word document': 'docx',
  md: 'markdown', markdown: 'markdown',
  txt: 'txt', text: 'txt',
  html: 'html',
};

const DOCUMENT_TYPES = [
  'report', 'essay', 'letter', 'proposal', 'summary', 'guide',
  'article', 'minutes', 'lesson plan', 'study notes', 'research paper',
  'business plan', 'email', 'resume', 'cv', 'worksheet', 'documentation',
  'document',
];

export function understandRequest(input) {
  const original = String(input || '').trim();
  const lower = original.toLowerCase();
  let format = 'markdown';
  let formatToken = '';
  for (const [token, value] of Object.entries(FORMATS).sort((a, b) => b[0].length - a[0].length)) {
    if (new RegExp(`(?:\\b|${token.startsWith('.') ? '' : '^'})${token.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}(?:\\b|$)`, 'i').test(lower)) {
      format = value;
      formatToken = token;
      break;
    }
  }

  const type = DOCUMENT_TYPES.find((item) => new RegExp(`\\b${item.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}s?\\b`, 'i').test(lower)) || '';
  const hasCreationVerb = /\\b(create|write|draft|prepare|generate|make|produce|compose|build)\\b/i.test(original);
  const isDocument = Boolean(type && hasCreationVerb) || Boolean(formatToken && hasCreationVerb);
  if (!isDocument) return { isDocument: false, format, type: '', topic: original, title: '' };

  let topic = original
    .replace(/\\b(as|in|on|into)\\s+(the\\s+)?(pdf|docx|word|markdown|md|txt|text|html)(\\s+format)?\\b/gi, ' ')
    .replace(/\\b(pdf|docx|markdown|html)\\b/gi, ' ')
    .replace(/\\b(word document|word file|text file)\\b/gi, ' ')
    .replace(/\\b(create|write|draft|prepare|generate|make|produce|compose|build)\\b/gi, ' ')
    .replace(/\\b(me|please|a|an|the|my|our|some)\\b/gi, ' ')
    .replace(/\\b(report|essay|letter|proposal|summary|guide|article|minutes|lesson plan|study notes|research paper|business plan|email|resume|cv|worksheet|documentation|document)s?\\b/gi, ' ')
    .replace(/\\b(about|on|for|regarding|concerning|based on)\\b/gi, ' ')
    .replace(/\\s+/g, ' ')
    .replace(/^[\\s:,-]+|[\\s:,-]+$/g, '')
    .trim();

  const cleanTopic = topic || original;
  const title = cleanTopic.charAt(0).toUpperCase() + cleanTopic.slice(1);
  return { isDocument: true, format, type: type || 'document', topic: cleanTopic, title: title.slice(0, 120) };
}
