import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { once } from 'node:events';
import { inflateRawSync } from 'node:zlib';
import { sendPdf as sendProfessionalPdf, sendDocx } from '../src/document-io.js';
import { sendPdf } from '../src/documents.js';
import { countDocumentWords, splitDocumentStructure } from '../public/engine/word-count.js';

const { PDFParse } = await import('pdf-parse');

function readZipEntry(zip, wantedName) {
  let end = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  assert.notEqual(end, -1, 'DOCX ZIP end record must exist');
  const entries = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  for (let index = 0; index < entries; index++) {
    assert.equal(zip.readUInt32LE(offset), 0x02014b50, 'valid ZIP central directory entry');
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    if (name === wantedName) {
      assert.equal(zip.readUInt32LE(localOffset), 0x04034b50, 'valid ZIP local file header');
      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const localExtraLength = zip.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = zip.subarray(dataStart, dataStart + compressedSize);
      return (method === 8 ? inflateRawSync(compressed) : compressed).toString('utf8');
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error('DOCX entry not found: ' + wantedName);
}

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

// C2. Reference URLs keep their underscores (emphasis stripping must not rewrite links).
const urlContent = '# Pikachu\n\n' + BODY + '\n\n## References\n\n[1] List of Pokémon films. https://en.wikipedia.org/wiki/List_of_Pok%C3%A9mon_films';
const urlPdf = await renderPdf(sendProfessionalPdf, { title: 'Pikachu', content: urlContent });
assert.match(urlPdf.text, /List_of_/);
assert.doesNotMatch(urlPdf.text, /ListofPok/);
console.log('  ✓ reference URL underscores survive PDF rendering');

// C3. Markdown tables render as a real table, not raw pipe characters.
const tableContent = '# Pikachu\n\n' + BODY +
  '\n\n| Attribute | Value |\n| --- | --- |\n| Type | Electric |\n| Debut | 1996 |';
const tablePdf = await renderPdf(sendProfessionalPdf, { title: 'Pikachu', content: tableContent });
assert.match(tablePdf.text, /Attribute/);
assert.match(tablePdf.text, /Electric/);
assert.match(tablePdf.text, /1996/);
assert.doesNotMatch(tablePdf.text, /\|\s*---/);
console.log('  ✓ Markdown tables render as formatted PDF tables');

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

// F. All supported reference heading variants begin on a separate final DOCX page.
const referenceDocxResponse = {
  status(code) { this.statusCode = code; return this; },
  setHeader() { return this; },
  send(buffer) { this.body = buffer; return this; },
};
await sendDocx(referenceDocxResponse, {
  title: 'Pikachu',
  content: '# Pikachu\n\n' + BODY + '\n\n## References and source notes\n\n[1] Pokémon official website — https://www.pokemon.com/',
});
const documentXml = readZipEntry(referenceDocxResponse.body, 'word/document.xml');
const pageBreakPosition = documentXml.indexOf('pageBreakBefore');
const referenceHeadingPosition = documentXml.indexOf('References and source notes');
assert.ok(pageBreakPosition >= 0, 'DOCX must include a page break before the reference block');
assert.ok(referenceHeadingPosition > pageBreakPosition, 'reference heading must follow the explicit page break');
console.log('  ✓ DOCX references begin on a dedicated final page, including extended heading variants');

// G. DOCX keeps URL underscores and emits a table structure.
const structuredDocx = {
  status(code) { this.statusCode = code; return this; },
  setHeader() { return this; },
  send(buffer) { this.body = buffer; return this; },
};
await sendDocx(structuredDocx, { title: 'Pikachu', content: tableContent + '\n\n' + urlContent });
const structuredXml = readZipEntry(structuredDocx.body, 'word/document.xml');
assert.match(structuredXml, /List_of_Pok/);
assert.match(structuredXml, /<w:tbl>/);
assert.match(structuredXml, /Electric/);
console.log('  ✓ DOCX preserves URL underscores and renders tables');

console.log('All export-structure tests passed.');
