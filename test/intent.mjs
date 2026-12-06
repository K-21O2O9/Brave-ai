import assert from 'node:assert/strict';
import { understandRequest } from '../src/intent.js';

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

const normalQuestion = understandRequest('How do carrots grow?');
assert.equal(normalQuestion.isDocument, false);

const markdown = understandRequest('Write study notes about photosynthesis in markdown');
assert.equal(markdown.isDocument, true);
assert.equal(markdown.format, 'markdown');
assert.equal(markdown.topic, 'photosynthesis');

console.log('All intent tests passed.');
