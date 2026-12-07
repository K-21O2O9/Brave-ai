import assert from 'node:assert/strict';
import {
  countWords,
  countDocumentWords,
  splitDocumentStructure,
  reconcileWordCount,
  trimToWordCount,
} from '../public/engine/word-count.js';

const BANK = (
  'Pikachu is an Electric-type Pokémon recognised by its yellow fur pointed ears and lightning-shaped tail ' +
  'It stores electricity in cheek pouches and releases powerful attacks when threatened ' +
  'Ash Ketchum travels with Pikachu across the Kanto region and beyond ' +
  'The species evolves from Pichu and can become Raichu with a Thunder Stone'
).split(/\s+/);

function bodyOf(count) {
  const words = [];
  for (let i = 0; i < count; i++) words.push(BANK[i % BANK.length]);
  return words.join(' ') + '.';
}

function report(name, count, expected) {
  assert.equal(count, expected, name + ': expected ' + expected + ' words, counted ' + count);
  console.log('  ✓ ' + name + ' → ' + count + ' words');
}

// 1. Exact word counts used by the document pipeline.
for (const length of [25, 30, 50, 100, 150, 300, 500, 650]) {
  const body = bodyOf(length);
  report(length + '-word body', countWords(body), length);
  report(length + '-word document (title excluded)', countDocumentWords('# Pikachu\n\n' + body), length);
}

// 2. Title and references are outside the requested count.
const withReferences =
  '# Pikachu\n\n' +
  bodyOf(100) +
  '\n\n## References\n\n[1] Pokémon official website. https://www.pokemon.com/\n[2] Another source. https://example.org/pikachu';
report('100-word body with title and references', countDocumentWords(withReferences), 100);
assert.equal(splitDocumentStructure(withReferences).hasReferences, true);
assert.match(splitDocumentStructure(withReferences).references, /## References/);
assert.equal(splitDocumentStructure(withReferences).title, 'Pikachu');
assert.equal(countDocumentWords('# Title only\n\n## References\n\n[1] https://example.com'), 0);

// 3. Formatting, citations, links and code are not counted as words.
report('inline [S1] citation markers excluded', countWords('Pikachu [S1] uses Thunderbolt [S2].'), 3);
report('numeric citation markers excluded', countWords('Pikachu uses Thunderbolt [1][2].'), 3);
report('Markdown emphasis and headings excluded', countWords('## **Electric** _type_\n\nA `tail` is ~yellow~.'), 6);
report('links count their text only', countWords('See [the Pokédex](https://example.com/a/b) for details.'), 5);
report('bare URLs are not words', countWords('Source https://example.com/pikachu is useful.'), 3);
report('HTML tags are not words', countWords('<p>Pikachu</p> <strong>is</strong> electric.'), 3);

// 4. Contractions, hyphenated words and Unicode letters count once.
report('contractions', countWords("Pikachu doesn't evolve without a Thunder Stone."), 7);
report('hyphenated words', countWords('Pikachu is an Electric-type, well-known Pokémon.'), 6);
report('Unicode letters and numbers', countWords('Pokémon café 東京 3D 25.'), 5);
report('em dash and punctuation', countWords('Pikachu — electric mouse.'), 3);

// 5. Deterministic reconciliation of an over-length draft (the reported 172 → 30 failure).
const overshoot = bodyOf(172);
const reconciled = reconcileWordCount(overshoot, 30);
assert.equal(reconciled.status, 'ok');
assert.equal(reconciled.wordCount, 30);
assert.equal(countWords(reconciled.text), 30);
assert.ok(reconciled.text.length > 0);
assert.match(reconciled.text, /[.!?]$/);
console.log('  ✓ 172-word draft reconciled to exactly 30 words');

for (const length of [25, 50, 100, 300, 650, 1000, 2500, 5000]) {
  const draft = bodyOf(Math.round(length * 1.6));
  const result = reconcileWordCount(draft, length);
  assert.equal(result.status, 'ok', 'reconcile ' + length + ' failed');
  assert.equal(countWords(result.text), length, 'reconcile ' + length + ' produced ' + countWords(result.text));
  console.log('  ✓ ' + Math.round(length * 1.6) + '-word draft reconciled to exactly ' + length + ' words');
}

// 6. Reconciliation never fabricates words to reach an under-length target.
const short = trimToWordCount(bodyOf(12), 30);
assert.equal(short.status, 'too-short');
assert.equal(short.wordCount, 12);
const alreadyExact = trimToWordCount(bodyOf(30), 30);
assert.equal(alreadyExact.status, 'ok');
assert.equal(alreadyExact.wordCount, 30);

// 7. Balancing markdown left by a cut stays balanced and readable.
const markdown = 'Pikachu is **an Electric-type** Pokémon with a lightning-shaped tail and cheek pouches.';
const cut = trimToWordCount(markdown, 5);
assert.equal(cut.wordCount, 5);
assert.equal((cut.text.match(/\*\*/g) || []).length % 2, 0, 'unbalanced emphasis left after trimming');

// 8. Exact reconciliation scales to the supported long-document request range.
for (const length of [1000, 2500, 5000]) {
  const draft = bodyOf(length + 120);
  const result = reconcileWordCount('# Long report\\n\\n' + draft + '\\n\\n## References\\n\\n[1] Source record.', length);
  assert.equal(result.status, 'ok');
  assert.equal(countWords(result.text), length);
  assert.match(result.references, /References/);
  console.log('  ✓ long document reconciled to exactly ' + length + ' body words; references preserved');
}

console.log('All word-count tests passed.');
