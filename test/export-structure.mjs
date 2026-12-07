import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { once } from 'node:events';
import { sendPdf as sendProfessionalPdf, sendDocx } from '../src/document-io.js';
import { sendPdf } from '../src/documents.js';
import { countDocumentWords, splitDocumentStructure } from '../public/engine/word-count.js';

const { PDFParse } = await import('pdf-parse');

async function renderPdf(send, { title, content }) {
  const stream = new PassThrough();
  stream.status = () => stream;
  stream.setHeader = () => stream;
  const chunks = [];
  stream.on('data', (chunk) => chunks.push(chunk));
  const finished = once(stream, 'end');
  send(stream, { title, content });
  await finished;
  const buffer = Buffer.concat(chunks);
  const parser = new PDFParse({ data: buffer });
  try {
    const info = await parser.getInfo();
    const text = await parser.getText();
    return { pages: info.total, text: text.text || '', size: buffer.length };
  } finally {
    await parser.destroy();
  }
}

const BODY = 'Pikachu is an Electric-type Pokémon recognised by its yellow fur, pointed ears and lightning-shaped tail. It stores electricity in cheek pouches and releases powerful electric attacks when threatened. Pikachu is best known as Ash Ketchum’s companion in the Pokémon animated series.';
const bodyWords = countDocumentWords(BODY);
assert.ok(bodyWords > 30, 'fixture body should be a realistic report');

// A. References use a separate final page and never enter the word count.
const withReferences = '# Pikachu\n\n' + BODY + '\n\n## References\n\n[1] Pokémon official website. https://www.pokemon.com/\n[2] Bulbapedia. https://bulbapedia.bulbagarden.net/';
assert.equal(countDocumentWords(withReferences), bodyWords);
const referencePdf = await renderPdf(sendProfessionalPdf, { title: 'Pikachu', content: withReferences });
assert.equal(referencePdf.pages, 2, 'references must occupy one separate final page');
assert.match(referencePdf.text, /Pikachu is an Electric-type/);
assert.match(referencePdf.text, /References/);
assert.match(referencePdf.text, /pokemon\.com/);
console.log('  ✓ references exported on a separate final PDF page');

// B. "References and source notes" is recognised as a reference section too.
const engineStyle = '# Pikachu\n\n' + BODY + '\n\n## References and source notes\n\n[1] Pokémon official website. https://www.pokemon.com/';
assert.equal(countDocumentWords(engineStyle), bodyWords);
const engineStylePdf = await renderPdf(sendProfessionalPdf, { title: 'Pikachu', content: engineStyle });
assert.equal(engineStylePdf.pages, 2);
assert.match(engineStylePdf.text, /References and source notes/);
console.log('  ✓ "References and source notes" heading treated as references');

// C. No empty reference page when there are no references.
const noReferences = '# Single-page report\n\n' + BODY;
assert.equal(splitDocumentStructure(noReferences).hasReferences, false);
const plainPdf = await renderPdf(sendProfessionalPdf, { title: 'Single-page report', content: noReferences });
assert.equal(plainPdf.pages, 1, 'a document without references must not gain a reference page');
console.log('  ✓ no empty references page when none exist');

// D. The basic PDF export still produces a valid PDF.
const basicPdf = await renderPdf(sendPdf, { title: 'Carrots', content: '# Carrots\n\n## Introduction\nCarrots are root vegetables.' });
assert.ok(basicPdf.size > 500);
assert.match(basicPdf.text, /Carrots are root vegetables/);
console.log('  ✓ basic PDF export intact');

// E. DOCX export still works.
const docxResponse = {
  status(code) { this.statusCode = code; return this; },
  setHeader() { return this; },
  send(buffer) { this.body = buffer; return this; },
};
await sendDocx(docxResponse, { title: 'K2-X DOCX test', content: '# Heading\n\nA professional paragraph.' });
assert.equal(docxResponse.statusCode, 200);
assert.equal(docxResponse.body.subarray(0, 2).toString(), 'PK');
console.log('  ✓ DOCX export intact');

console.log('All export-structure tests passed.');
