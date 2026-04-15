import test from 'node:test';
import assert from 'node:assert/strict';

import { ListActionQueueUseCase } from '../src/use-cases/list-action-queue-use-case.js';

test('returns only listings that still need human attention', async () => {
  const useCase = new ListActionQueueUseCase({
    listingRepository: {
      async list(filters) {
        assert.deepEqual(filters, { actionRequired: true });
        return [
          { id: 'listing-confirmation', status: 'submitted_pending_confirmation' },
          { id: 'listing-review', status: 'drafted', draft: { needsReview: true } },
        ];
      },
    },
  });

  const queue = await useCase.execute();

  assert.deepEqual(queue.map((record) => record.id), [
    'listing-confirmation',
    'listing-review',
  ]);
});
