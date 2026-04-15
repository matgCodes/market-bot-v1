import test from 'node:test';
import assert from 'node:assert/strict';

import { CreateAndSaveListingDraftUseCase } from '../src/use-cases/create-and-save-listing-draft-use-case.js';

test('creates a listing draft record with generated metadata and persists it', async () => {
  const savedRecords = [];
  const useCase = new CreateAndSaveListingDraftUseCase({
    draftCreator: {
      async execute(itemInput) {
        return {
          status: 'drafted',
          title: 'Oak Dining Chair',
          description: 'Solid oak dining chair in good condition.',
          category: 'furniture',
          price: 80,
          needsReview: false,
          warnings: [],
          analysis: { itemType: 'chair' },
          priceSuggestion: { suggestedPrice: 80 },
          photos: itemInput.photos,
          notes: itemInput.notes,
        };
      },
    },
    listingRepository: {
      async save(record) {
        savedRecords.push(record);
        return record;
      },
    },
    idGenerator: () => 'listing-test-001',
    now: () => '2026-04-08T12:00:00.000Z',
  });

  const record = await useCase.execute({
    photos: [{ url: 'blob://chair-photo' }],
    notes: 'Pickup in Palm Springs.',
  });

  assert.equal(record.id, 'listing-test-001');
  assert.equal(record.createdAt, '2026-04-08T12:00:00.000Z');
  assert.equal(record.updatedAt, '2026-04-08T12:00:00.000Z');
  assert.equal(record.status, 'drafted');
  assert.deepEqual(savedRecords, [record]);
  assert.equal(record.itemInput.notes, 'Pickup in Palm Springs.');
  assert.equal(record.draft.title, 'Oak Dining Chair');
  assert.deepEqual(record.events, [
    {
      type: 'listing.created',
      at: '2026-04-08T12:00:00.000Z',
      fromStatus: null,
      toStatus: 'drafted',
      metadata: {
        needsReview: false,
      },
    },
  ]);
});
