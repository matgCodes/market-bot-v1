import test from 'node:test';
import assert from 'node:assert/strict';

import { ValidationError } from '../src/domain/errors.js';
import { GetListingByIdUseCase } from '../src/use-cases/get-listing-by-id-use-case.js';

test('returns a listing record by id', async () => {
  const useCase = new GetListingByIdUseCase({
    listingRepository: {
      async getById(id) {
        assert.equal(id, 'listing-123');
        return {
          id: 'listing-123',
          status: 'drafted',
          draft: {
            title: 'Oak Dining Chair',
          },
        };
      },
    },
  });

  const record = await useCase.execute({ id: 'listing-123' });

  assert.equal(record.id, 'listing-123');
  assert.equal(record.draft.title, 'Oak Dining Chair');
});

test('requires an id when fetching a listing', async () => {
  const useCase = new GetListingByIdUseCase({
    listingRepository: {
      async getById() {
        throw new Error('should not be called');
      },
    },
  });

  await assert.rejects(
    () => useCase.execute({ id: '   ' }),
    ValidationError,
  );
});
