import test from 'node:test';
import assert from 'node:assert/strict';

import { ListingStatus } from '../src/domain/listing-status.js';
import { buildLocalDraftPipeline } from '../src/factories/build-local-draft-pipeline.js';

test('builds a runnable local draft pipeline', async () => {
  const pipeline = buildLocalDraftPipeline();

  const draft = await pipeline.execute({
    photos: [{ url: 'blob://chair-photo' }],
    notes: 'Vintage oak dining chair in good condition. Pickup in Palm Springs.',
  });

  assert.equal(draft.status, ListingStatus.DRAFTED);
  assert.equal(draft.title, 'Oak Dining Chair');
  assert.equal(draft.category, 'furniture');
  assert.equal(draft.price, 80);
  assert.equal(draft.needsReview, false);
  assert.match(draft.description, /Pickup in Palm Springs\./);
});
