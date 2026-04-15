import test from 'node:test';
import assert from 'node:assert/strict';

import { HeuristicPricer } from '../src/adapters/heuristic-pricer.js';

test('prices a known item with a tight range when confidence is high', async () => {
  const pricer = new HeuristicPricer();

  const result = await pricer.suggestPrice({
    itemInput: {
      notes: 'Solid oak dining chair with a few light scratches.',
    },
    analysis: {
      itemType: 'chair',
      condition: 'good',
      confidence: 0.92,
    },
  });

  assert.equal(result.suggestedPrice, 80);
  assert.deepEqual(result.priceRange, [68, 92]);
  assert.equal(result.confidence, 0.82);
  assert.deepEqual(result.warnings, []);
});

test('returns a conservative low-confidence range for unknown items', async () => {
  const pricer = new HeuristicPricer();

  const result = await pricer.suggestPrice({
    itemInput: {
      notes: 'Found this in the garage.',
    },
    analysis: {
      itemType: 'unknown',
      condition: 'unknown',
      confidence: 0.35,
    },
  });

  assert.equal(result.suggestedPrice, 25);
  assert.deepEqual(result.priceRange, [10, 40]);
  assert.equal(result.confidence, 0.3);
  assert.deepEqual(result.warnings, ['Pricing confidence is low because the item type is still unknown.']);
});
