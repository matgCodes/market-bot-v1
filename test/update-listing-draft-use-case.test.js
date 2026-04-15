import test from 'node:test';
import assert from 'node:assert/strict';

import { UpdateListingDraftUseCase } from '../src/use-cases/update-listing-draft-use-case.js';

test('updates editable draft fields and appends an audit event', async () => {
  let savedRecord = null;
  const useCase = new UpdateListingDraftUseCase({
    listingRepository: {
      async getById(id) {
        assert.equal(id, 'listing-123');
        return {
          id: 'listing-123',
          createdAt: '2026-04-08T00:00:00.000Z',
          updatedAt: '2026-04-08T00:00:00.000Z',
          status: 'drafted',
          itemInput: {
            photos: [{ url: 'blob://chair-photo' }],
            notes: 'Solid oak dining chair.',
          },
          draft: {
            title: 'Oak Dining Chair',
            description: 'Solid oak dining chair.',
            category: 'furniture',
            price: 80,
            warnings: ['Needs review'],
            needsReview: true,
          },
          events: [],
        };
      },
      async save(record) {
        savedRecord = record;
        return record;
      },
    },
    now: () => '2026-04-14T12:00:00.000Z',
  });

  const updatedRecord = await useCase.execute({
    id: 'listing-123',
    draftEdits: {
      title: 'Refinished Oak Dining Chair',
      description: 'Refinished oak dining chair in good condition.',
      category: 'furniture',
      price: '95',
      warnings: ['Updated after manual review', 'Pickup only'],
    },
  });

  assert.equal(updatedRecord.updatedAt, '2026-04-14T12:00:00.000Z');
  assert.equal(updatedRecord.draft.title, 'Refinished Oak Dining Chair');
  assert.equal(updatedRecord.draft.price, 95);
  assert.deepEqual(updatedRecord.draft.warnings, ['Updated after manual review', 'Pickup only']);
  assert.equal(savedRecord.draft.title, 'Refinished Oak Dining Chair');
  assert.deepEqual(updatedRecord.events, [
    {
      type: 'draft.saved',
      at: '2026-04-14T12:00:00.000Z',
      fromStatus: 'drafted',
      toStatus: 'drafted',
      metadata: {
        updatedFields: ['title', 'description', 'price', 'warnings'],
      },
    },
  ]);
});
