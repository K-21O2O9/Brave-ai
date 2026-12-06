import assert from 'node:assert/strict';
import { understandRequest } from '../src/intent.js';
import { sendPdf } from '../src/documents.js';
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
\nconst normalQuestion = understandRequest('How do carrots grow?');
assert.equal(normalQuestion.isDocument, false);

const markdown = understandRequest('Write study notes about photosynthesis in markdown');
assert.equal(markdown.isDocument, true);
assert.equal(markdown.format, 'markdown');
assert.equal(markdown.topic, 'photosynthesis');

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

console.log('All intent and PDF export tests passed.');
