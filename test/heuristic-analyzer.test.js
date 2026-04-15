import test from 'node:test';
import assert from 'node:assert/strict';

import { HeuristicAnalyzer } from '../src/adapters/heuristic-analyzer.js';

test('infers a chair listing from descriptive notes', async () => {
  const analyzer = new HeuristicAnalyzer();

  const result = await analyzer.analyze({
    photos: [{ url: 'blob://chair-1' }],
    notes: 'Solid oak dining chair with a few light scratches.',
  });

  assert.equal(result.itemType, 'chair');
  assert.equal(result.categoryHint, 'furniture');
  assert.equal(result.titleHint, 'Oak Dining Chair');
  assert.equal(result.condition, 'good');
  assert.ok(result.confidence >= 0.85);
  assert.deepEqual(result.attributes.materials, ['oak']);
});

test('falls back to unknown item when notes are too vague', async () => {
  const analyzer = new HeuristicAnalyzer();

  const result = await analyzer.analyze({
    photos: [{ url: 'blob://mystery-1' }],
    notes: 'Found this in the garage.',
  });

  assert.equal(result.itemType, 'unknown');
  assert.equal(result.categoryHint, 'general');
  assert.match(result.titleHint, /Unidentified item/);
  assert.equal(result.condition, 'unknown');
  assert.ok(result.confidence < 0.8);
  assert.deepEqual(result.warnings, ['Unable to confidently identify the item from the provided notes.']);
});
