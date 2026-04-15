import { IllegalListingTransitionError, ValidationError } from './errors.js';
import { appendListingEvent, createListingEvent } from './listing-events.js';
import { ListingStatus } from './listing-status.js';

export const ListingTransitionAction = Object.freeze({
  APPROVE_DRAFT: 'approve-draft',
  REJECT_DRAFT: 'reject-draft',
  MARK_SUBMITTED: 'mark-submitted',
  MARK_CONFIRMATION_RECEIVED: 'mark-confirmation-received',
  MARK_PUBLISHED: 'mark-published',
});

export function transitionListingRecord(record, { action, payload = {}, now }) {
  switch (action) {
    case ListingTransitionAction.APPROVE_DRAFT:
      return approveDraft(record, payload, now);
    case ListingTransitionAction.REJECT_DRAFT:
      return rejectDraft(record, payload, now);
    case ListingTransitionAction.MARK_SUBMITTED:
      return markSubmitted(record, payload, now);
    case ListingTransitionAction.MARK_CONFIRMATION_RECEIVED:
      return markConfirmationReceived(record, payload, now);
    case ListingTransitionAction.MARK_PUBLISHED:
      return markPublished(record, payload, now);
    default:
      throw new ValidationError(`Unsupported listing transition action: ${action}`);
  }
}

function approveDraft(record, payload, now) {
  assertStatus(record, [ListingStatus.DRAFTED], ListingTransitionAction.APPROVE_DRAFT);
  const nextStatus = ListingStatus.READY_FOR_SUBMISSION;

  return {
    ...record,
    status: nextStatus,
    updatedAt: now,
    draft: {
      ...record.draft,
      needsReview: false,
    },
    review: {
      approvedAt: now,
      approvalNotes: normalizeOptionalText(payload.approvalNotes),
      rejectedAt: null,
      rejectionReason: null,
    },
    events: appendListingEvent(
      record.events,
      createListingEvent({
        type: 'draft.approved',
        at: now,
        fromStatus: record.status,
        toStatus: nextStatus,
        metadata: {
          approvalNotes: normalizeOptionalText(payload.approvalNotes),
        },
      }),
    ),
  };
}

function rejectDraft(record, payload, now) {
  assertStatus(
    record,
    [ListingStatus.DRAFTED, ListingStatus.READY_FOR_SUBMISSION],
    ListingTransitionAction.REJECT_DRAFT,
  );

  const rejectionReason = requireText(payload.rejectionReason, 'A rejection reason is required.');
  const nextStatus = ListingStatus.REJECTED;

  return {
    ...record,
    status: nextStatus,
    updatedAt: now,
    review: {
      approvedAt: record.review?.approvedAt ?? null,
      approvalNotes: record.review?.approvalNotes ?? null,
      rejectedAt: now,
      rejectionReason,
    },
    events: appendListingEvent(
      record.events,
      createListingEvent({
        type: 'draft.rejected',
        at: now,
        fromStatus: record.status,
        toStatus: nextStatus,
        metadata: {
          rejectionReason,
        },
      }),
    ),
  };
}

function markSubmitted(record, payload, now) {
  assertStatus(
    record,
    [ListingStatus.READY_FOR_SUBMISSION],
    ListingTransitionAction.MARK_SUBMITTED,
  );
  const externalId = normalizeOptionalText(payload.externalId);
  const confirmationChannel = normalizeOptionalText(payload.confirmationChannel) ?? 'email';
  const nextStatus = ListingStatus.SUBMITTED_PENDING_CONFIRMATION;

  return {
    ...record,
    status: nextStatus,
    updatedAt: now,
    submission: {
      externalId,
      submittedAt: now,
      confirmationChannel,
      confirmationReceivedAt: null,
      confirmationSource: null,
    },
    events: appendListingEvent(
      record.events,
      createListingEvent({
        type: 'listing.submitted',
        at: now,
        fromStatus: record.status,
        toStatus: nextStatus,
        metadata: {
          externalId,
          confirmationChannel,
        },
      }),
    ),
  };
}

function markConfirmationReceived(record, payload, now) {
  assertStatus(
    record,
    [ListingStatus.SUBMITTED_PENDING_CONFIRMATION],
    ListingTransitionAction.MARK_CONFIRMATION_RECEIVED,
  );

  if (!record.submission) {
    throw new ValidationError('Submission metadata is required before confirmation can be recorded.');
  }
  const confirmationSource = normalizeOptionalText(payload.confirmationSource) ?? 'manual';
  const nextStatus = ListingStatus.CONFIRMATION_RECEIVED;

  return {
    ...record,
    status: nextStatus,
    updatedAt: now,
    submission: {
      ...record.submission,
      confirmationReceivedAt: now,
      confirmationSource,
    },
    events: appendListingEvent(
      record.events,
      createListingEvent({
        type: 'listing.confirmation_received',
        at: now,
        fromStatus: record.status,
        toStatus: nextStatus,
        metadata: {
          confirmationSource,
        },
      }),
    ),
  };
}

function markPublished(record, payload, now) {
  assertStatus(
    record,
    [ListingStatus.CONFIRMATION_RECEIVED],
    ListingTransitionAction.MARK_PUBLISHED,
  );

  if (!record.submission) {
    throw new ValidationError('Submission metadata is required before a listing can be published.');
  }
  const listingUrl = normalizeOptionalText(payload.listingUrl);
  const nextStatus = ListingStatus.PUBLISHED;

  return {
    ...record,
    status: nextStatus,
    updatedAt: now,
    publication: {
      publishedAt: now,
      listingUrl,
    },
    events: appendListingEvent(
      record.events,
      createListingEvent({
        type: 'listing.published',
        at: now,
        fromStatus: record.status,
        toStatus: nextStatus,
        metadata: {
          listingUrl,
        },
      }),
    ),
  };
}

function assertStatus(record, allowedStatuses, action) {
  if (!allowedStatuses.includes(record.status)) {
    throw new IllegalListingTransitionError(
      `Cannot ${action} when listing status is "${record.status}".`,
    );
  }
}

function normalizeOptionalText(value) {
  if (typeof value !== 'string') {
    return value ?? null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function requireText(value, message) {
  const normalized = normalizeOptionalText(value);

  if (!normalized) {
    throw new ValidationError(message);
  }

  return normalized;
}
