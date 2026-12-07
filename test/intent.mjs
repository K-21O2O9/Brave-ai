import assert from 'node:assert/strict';
import { understandRequest } from '../src/intent.js';
import { sendPdf } from '../src/documents.js';
import { sendDocx, extractDocument } from '../src/document-io.js';
import { sendPdf as sendProfessionalPdf } from '../src/document-io.js';
import { PassThrough } from 'node:stream';
import { once } from 'node:events';

const carrot = understandRequest('Create a report about carrots on pdf');
assert.equal(carrot.isDocument, true);
assert.equal(carrot.format, 'pdf');
assert.equal(carrot.type, 'report');
assert.equal(carrot.topic, 'carrots');
assert.equal(carrot.title, 'Carrots');

const createForm = understandRequest('Create a report about carrots in pdf format. Audience: general reader. Depth: detailed. Write the complete original document, not an outline.');
assert.equal(createForm.isDocument, true);
assert.equal(createForm.format, 'pdf');
assert.equal(createForm.topic, 'carrots');


const detailedStars = understandRequest('Create a detailed document about stars in pdf format. Audience: professional audience. Depth: comprehensive. Write the complete original document, not an outline.');
assert.equal(detailedStars.isDocument, true);
assert.equal(detailedStars.format, 'pdf');
assert.equal(detailedStars.topic, 'stars');
assert.equal(detailedStars.type, 'document');

const docxRequest = understandRequest('Create a comprehensive research paper about stellar evolution in DOCX format.');
assert.equal(docxRequest.isDocument, true);
assert.equal(docxRequest.format, 'docx');
assert.equal(docxRequest.topic, 'stellar evolution');

const editRequest = understandRequest('Proofread this document and correct grammar without changing its meaning.');
assert.equal(editRequest.isDocument, true);
assert.equal(editRequest.isEdit, true);

const normalQuestion = understandRequest('How do carrots grow?');
assert.equal(normalQuestion.isDocument, false);

const markdown = understandRequest('Write study notes about photosynthesis in markdown');
assert.equal(markdown.isDocument, true);
assert.equal(markdown.format, 'markdown');
assert.equal(markdown.topic, 'photosynthesis');


const extractedText = await extractDocument({
  filename: 'sample.txt',
  mimeType: 'text/plain',
  base64: Buffer.from('Original document text for K2-X.').toString('base64'),
});
assert.equal(extractedText.content, 'Original document text for K2-X.');
assert.equal(extractedText.title, 'sample');

const docxResponse = {
  status(code) { this.statusCode = code; return this; },
  setHeader(name, value) { this.headers ||= {}; this.headers[name] = value; },
  send(buffer) { this.body = buffer; return this; },
};
await sendDocx(docxResponse, { title: 'K2-X DOCX test', content: '# Heading\n\nA professional paragraph.' });
assert.equal(docxResponse.statusCode, 200);
assert.equal(docxResponse.body.subarray(0, 2).toString(), 'PK');

const response = new PassThrough();
response.status = () => response;
response.setHeader = () => response;
const chunks = [];
response.on('data', (chunk) => chunks.push(chunk));
const finished = once(response, 'end');
sendPdf(response, { title: 'Carrots', content: '# Carrots\n\n## Introduction\nCarrots are root vegetables.' });
await finished;
const pdfBytes = Buffer.concat(chunks);
assert.equal(pdfBytes.subarray(0, 4).toString(), '%PDF');

// Regression: professional PDF export must not add a footer-only page, and references
// must begin on their own final page.
const professionalResponse = new PassThrough();
professionalResponse.status = () => professionalResponse;
professionalResponse.setHeader = () => professionalResponse;
const professionalChunks = [];
professionalResponse.on('data', (chunk) => professionalChunks.push(chunk));
const professionalFinished = once(professionalResponse, 'end');
sendProfessionalPdf(professionalResponse, {
  title: 'Pikachu',
  content: '# Pikachu\n\n## Report\n\nPikachu is an Electric-type Pokémon recognised by its yellow fur, pointed ears and lightning-shaped tail. It stores electricity in cheek pouches and releases powerful electric attacks when threatened. Pikachu is best known as the companion of Ash in the Pokémon animated series and as one of the franchise’s most recognisable characters.\n\n## References\n\n[1] Pokémon official website. https://www.pokemon.com/',
});
await professionalFinished;
const professionalPdf = Buffer.concat(professionalChunks);
const { PDFParse } = await import('pdf-parse');
async function parsePdf(buffer) {
  const parser = new PDFParse({ data: buffer });
  try {
    const info = await parser.getInfo();
    const text = await parser.getText();
    return { numpages: info.total, text: text.text || '' };
  } finally {
    await parser.destroy();
  }
}
const professionalInfo = await parsePdf(professionalPdf);
assert.equal(professionalInfo.numpages, 2, 'References must use one separate final page without footer-only pages.');
assert.match(professionalInfo.text, /Pikachu is an Electric-type Pokémon/);
assert.match(professionalInfo.text, /References/);
assert.match(professionalInfo.text, /pokemon\.com/);

const noReferenceResponse = new PassThrough();
noReferenceResponse.status = () => noReferenceResponse;
noReferenceResponse.setHeader = () => noReferenceResponse;
const noReferenceChunks = [];
noReferenceResponse.on('data', (chunk) => noReferenceChunks.push(chunk));
const noReferenceFinished = once(noReferenceResponse, 'end');
sendProfessionalPdf(noReferenceResponse, {
  title: 'Single-page report',
  content: '# Single-page report\n\nThis report has enough content to verify that PDF footer pagination does not create an additional blank or footer-only page.',
});
await noReferenceFinished;
const noReferenceInfo = await parsePdf(Buffer.concat(noReferenceChunks));
assert.equal(noReferenceInfo.numpages, 1, 'A short report without references should remain one page.');

console.log('All intent, document integrity and PDF pagination tests passed.');
