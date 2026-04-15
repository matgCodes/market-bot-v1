import test from 'node:test';
import assert from 'node:assert/strict';

import { SubmissionBlockedError } from '../src/domain/errors.js';
import { ListingStatus } from '../src/domain/listing-status.js';
import { SubmitListingUseCase } from '../src/use-cases/submit-listing-use-case.js';

function validDraft(overrides = {}) {
  return {
    title: 'Vintage Oak Dining Chair',
    description: 'Solid wood dining chair in good used condition.',
    category: 'furniture',
    price: 85,
    needsReview: false,
    warnings: [],
    ...overrides,
  };
}

test('submits a validated draft and tracks pending confirmation', async () => {
  const useCase = new SubmitListingUseCase({
    publisherAdapter: {
      async submit() {
        return {
          externalId: 'listing-123',
          confirmationRequired: true,
          confirmationChannel: 'email',
        };
      },
    },
  });

  const result = await useCase.execute(validDraft());

  assert.equal(result.status, ListingStatus.SUBMITTED_PENDING_CONFIRMATION);
  assert.deepEqual(result.submission, {
    externalId: 'listing-123',
    confirmationRequired: true,
    confirmationChannel: 'email',
    submittedAt: null,
  });
});

test('blocks submission when a draft still requires review', async () => {
  const useCase = new SubmitListingUseCase({
    publisherAdapter: {
      async submit() {
        throw new Error('submit should not be called');
      },
    },
  });

  await assert.rejects(
    () => useCase.execute(validDraft({ needsReview: true })),
    SubmissionBlockedError,
  );
});

test('records a failed submission when the adapter errors', async () => {
  const useCase = new SubmitListingUseCase({
    publisherAdapter: {
      async submit() {
        throw new Error('Marketplace timed out');
      },
    },
  });

  const result = await useCase.execute(validDraft());

  assert.equal(result.status, ListingStatus.FAILED);
  assert.equal(result.submission, null);
  assert.equal(result.failureReason, 'Marketplace timed out');
});
