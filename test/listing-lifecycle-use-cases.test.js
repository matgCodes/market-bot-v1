import test from 'node:test';
import assert from 'node:assert/strict';

import { IllegalListingTransitionError, ValidationError } from '../src/domain/errors.js';
import { ListingStatus } from '../src/domain/listing-status.js';
import { ApproveDraftUseCase } from '../src/use-cases/approve-draft-use-case.js';
import { MarkConfirmationReceivedUseCase } from '../src/use-cases/mark-confirmation-received-use-case.js';
import { MarkPublishedUseCase } from '../src/use-cases/mark-published-use-case.js';
import { MarkSubmittedUseCase } from '../src/use-cases/mark-submitted-use-case.js';
import { RejectDraftUseCase } from '../src/use-cases/reject-draft-use-case.js';

function buildListingRecord(overrides = {}) {
  return {
    id: 'listing-001',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T00:00:00.000Z',
    status: ListingStatus.DRAFTED,
    itemInput: {
      photos: [{ url: 'blob://chair-photo' }],
      notes: 'Solid oak dining chair in good condition.',
    },
    draft: {
      title: 'Oak Dining Chair',
      description: 'Solid oak dining chair in good condition.',
      category: 'furniture',
      price: 80,
      needsReview: true,
      warnings: [],
    },
    events: [],
    ...overrides,
  };
}

function buildRepository(record) {
  let currentRecord = record;

  return {
    async getById(id) {
      assert.equal(id, currentRecord.id);
      return currentRecord;
    },
    async save(updatedRecord) {
      currentRecord = updatedRecord;
      return updatedRecord;
    },
    get currentRecord() {
      return currentRecord;
    },
  };
}

test('approves a draft and makes it ready for submission', async () => {
  const repository = buildRepository(buildListingRecord());
  const useCase = new ApproveDraftUseCase({
    listingRepository: repository,
    now: () => '2026-04-08T12:00:00.000Z',
  });

  const result = await useCase.execute({
    id: 'listing-001',
    approvalNotes: 'Looks good to publish.',
  });

  assert.equal(result.status, ListingStatus.READY_FOR_SUBMISSION);
  assert.equal(result.updatedAt, '2026-04-08T12:00:00.000Z');
  assert.equal(result.draft.needsReview, false);
  assert.deepEqual(result.review, {
    approvedAt: '2026-04-08T12:00:00.000Z',
    approvalNotes: 'Looks good to publish.',
    rejectedAt: null,
    rejectionReason: null,
  });
  assert.deepEqual(result.events, [
    {
      type: 'draft.approved',
      at: '2026-04-08T12:00:00.000Z',
      fromStatus: 'drafted',
      toStatus: 'ready_for_submission',
      metadata: {
        approvalNotes: 'Looks good to publish.',
      },
    },
  ]);
});

test('rejects a draft with a required rejection reason', async () => {
  const repository = buildRepository(buildListingRecord({
    status: ListingStatus.READY_FOR_SUBMISSION,
    draft: {
      title: 'Oak Dining Chair',
      description: 'Solid oak dining chair in good condition.',
      category: 'furniture',
      price: 80,
      needsReview: false,
      warnings: [],
    },
  }));
  const useCase = new RejectDraftUseCase({
    listingRepository: repository,
    now: () => '2026-04-08T12:00:00.000Z',
  });

  const result = await useCase.execute({
    id: 'listing-001',
    rejectionReason: 'Condition notes need work.',
  });

  assert.equal(result.status, ListingStatus.REJECTED);
  assert.equal(result.review.rejectedAt, '2026-04-08T12:00:00.000Z');
  assert.equal(result.review.rejectionReason, 'Condition notes need work.');
  assert.deepEqual(result.events, [
    {
      type: 'draft.rejected',
      at: '2026-04-08T12:00:00.000Z',
      fromStatus: 'ready_for_submission',
      toStatus: 'rejected',
      metadata: {
        rejectionReason: 'Condition notes need work.',
      },
    },
  ]);
});

test('mark submitted captures submission metadata and pending confirmation state', async () => {
  const repository = buildRepository(buildListingRecord({
    status: ListingStatus.READY_FOR_SUBMISSION,
    draft: {
      title: 'Oak Dining Chair',
      description: 'Solid oak dining chair in good condition.',
      category: 'furniture',
      price: 80,
      needsReview: false,
      warnings: [],
    },
    review: {
      approvedAt: '2026-04-08T10:00:00.000Z',
      approvalNotes: 'Ready',
      rejectedAt: null,
      rejectionReason: null,
    },
  }));
  const useCase = new MarkSubmittedUseCase({
    listingRepository: repository,
    now: () => '2026-04-08T12:00:00.000Z',
  });

  const result = await useCase.execute({
    id: 'listing-001',
    externalId: 'ext-123',
    confirmationChannel: 'email',
  });

  assert.equal(result.status, ListingStatus.SUBMITTED_PENDING_CONFIRMATION);
  assert.deepEqual(result.submission, {
    externalId: 'ext-123',
    submittedAt: '2026-04-08T12:00:00.000Z',
    confirmationChannel: 'email',
    confirmationReceivedAt: null,
    confirmationSource: null,
  });
  assert.deepEqual(result.events, [
    {
      type: 'listing.submitted',
      at: '2026-04-08T12:00:00.000Z',
      fromStatus: 'ready_for_submission',
      toStatus: 'submitted_pending_confirmation',
      metadata: {
        externalId: 'ext-123',
        confirmationChannel: 'email',
      },
    },
  ]);
});

test('mark confirmation received advances a submitted listing', async () => {
  const repository = buildRepository(buildListingRecord({
    status: ListingStatus.SUBMITTED_PENDING_CONFIRMATION,
    draft: {
      title: 'Oak Dining Chair',
      description: 'Solid oak dining chair in good condition.',
      category: 'furniture',
      price: 80,
      needsReview: false,
      warnings: [],
    },
    submission: {
      externalId: 'ext-123',
      submittedAt: '2026-04-08T11:00:00.000Z',
      confirmationChannel: 'email',
      confirmationReceivedAt: null,
      confirmationSource: null,
    },
  }));
  const useCase = new MarkConfirmationReceivedUseCase({
    listingRepository: repository,
    now: () => '2026-04-08T12:00:00.000Z',
  });

  const result = await useCase.execute({
    id: 'listing-001',
    confirmationSource: 'email-link',
  });

  assert.equal(result.status, ListingStatus.CONFIRMATION_RECEIVED);
  assert.equal(result.submission.confirmationReceivedAt, '2026-04-08T12:00:00.000Z');
  assert.equal(result.submission.confirmationSource, 'email-link');
  assert.deepEqual(result.events, [
    {
      type: 'listing.confirmation_received',
      at: '2026-04-08T12:00:00.000Z',
      fromStatus: 'submitted_pending_confirmation',
      toStatus: 'confirmation_received',
      metadata: {
        confirmationSource: 'email-link',
      },
    },
  ]);
});

test('mark published finalizes a confirmed listing', async () => {
  const repository = buildRepository(buildListingRecord({
    status: ListingStatus.CONFIRMATION_RECEIVED,
    draft: {
      title: 'Oak Dining Chair',
      description: 'Solid oak dining chair in good condition.',
      category: 'furniture',
      price: 80,
      needsReview: false,
      warnings: [],
    },
    submission: {
      externalId: 'ext-123',
      submittedAt: '2026-04-08T11:00:00.000Z',
      confirmationChannel: 'email',
      confirmationReceivedAt: '2026-04-08T11:30:00.000Z',
      confirmationSource: 'email-link',
    },
  }));
  const useCase = new MarkPublishedUseCase({
    listingRepository: repository,
    now: () => '2026-04-08T12:00:00.000Z',
  });

  const result = await useCase.execute({
    id: 'listing-001',
    listingUrl: 'https://example.com/listing/123',
  });

  assert.equal(result.status, ListingStatus.PUBLISHED);
  assert.deepEqual(result.publication, {
    publishedAt: '2026-04-08T12:00:00.000Z',
    listingUrl: 'https://example.com/listing/123',
  });
  assert.deepEqual(result.events, [
    {
      type: 'listing.published',
      at: '2026-04-08T12:00:00.000Z',
      fromStatus: 'confirmation_received',
      toStatus: 'published',
      metadata: {
        listingUrl: 'https://example.com/listing/123',
      },
    },
  ]);
});

test('blocks approving a draft after it has already been submitted', async () => {
  const repository = buildRepository(buildListingRecord({
    status: ListingStatus.SUBMITTED_PENDING_CONFIRMATION,
    draft: {
      title: 'Oak Dining Chair',
      description: 'Solid oak dining chair in good condition.',
      category: 'furniture',
      price: 80,
      needsReview: false,
      warnings: [],
    },
  }));
  const useCase = new ApproveDraftUseCase({ listingRepository: repository });

  await assert.rejects(
    () => useCase.execute({ id: 'listing-001' }),
    IllegalListingTransitionError,
  );
});

test('blocks submission when the listing is not approved first', async () => {
  const repository = buildRepository(buildListingRecord());
  const useCase = new MarkSubmittedUseCase({ listingRepository: repository });

  await assert.rejects(
    () => useCase.execute({ id: 'listing-001', externalId: 'ext-123' }),
    IllegalListingTransitionError,
  );
});

test('blocks confirmation receipt before submission metadata exists', async () => {
  const repository = buildRepository(buildListingRecord({
    status: ListingStatus.SUBMITTED_PENDING_CONFIRMATION,
    submission: null,
  }));
  const useCase = new MarkConfirmationReceivedUseCase({ listingRepository: repository });

  await assert.rejects(
    () => useCase.execute({ id: 'listing-001', confirmationSource: 'email-link' }),
    ValidationError,
  );
});

test('blocks publishing before confirmation is received', async () => {
  const repository = buildRepository(buildListingRecord({
    status: ListingStatus.SUBMITTED_PENDING_CONFIRMATION,
    draft: {
      title: 'Oak Dining Chair',
      description: 'Solid oak dining chair in good condition.',
      category: 'furniture',
      price: 80,
      needsReview: false,
      warnings: [],
    },
  }));
  const useCase = new MarkPublishedUseCase({ listingRepository: repository });

  await assert.rejects(
    () => useCase.execute({ id: 'listing-001' }),
    IllegalListingTransitionError,
  );
});

test('requires a rejection reason when rejecting a draft', async () => {
  const repository = buildRepository(buildListingRecord());
  const useCase = new RejectDraftUseCase({ listingRepository: repository });

  await assert.rejects(
    () => useCase.execute({ id: 'listing-001', rejectionReason: '   ' }),
    ValidationError,
  );
});
