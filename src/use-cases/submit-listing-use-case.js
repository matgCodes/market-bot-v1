import { SubmissionBlockedError, ValidationError } from '../domain/errors.js';
import { ListingStatus } from '../domain/listing-status.js';

export class SubmitListingUseCase {
  constructor({ publisherAdapter }) {
    this.publisherAdapter = publisherAdapter;
  }

  async execute(draft) {
    validateDraft(draft);

    if (draft.needsReview) {
      throw new SubmissionBlockedError('Draft requires review before submission.');
    }

    try {
      const submission = await this.publisherAdapter.submit(draft);

      return {
        ...draft,
        status: submission.confirmationRequired
          ? ListingStatus.SUBMITTED_PENDING_CONFIRMATION
          : ListingStatus.PUBLISHED,
        submission: {
          externalId: submission.externalId ?? null,
          confirmationRequired: Boolean(submission.confirmationRequired),
          confirmationChannel: submission.confirmationChannel ?? null,
          submittedAt: submission.submittedAt ?? null,
        },
      };
    } catch (error) {
      return {
        ...draft,
        status: ListingStatus.FAILED,
        submission: null,
        failureReason: error.message,
      };
    }
  }
}

function validateDraft(draft) {
  if (!draft) {
    throw new ValidationError('Draft is required for submission.');
  }

  if (!draft.title || !draft.description || !draft.category) {
    throw new ValidationError('Draft must include title, description, and category.');
  }

  if (typeof draft.price !== 'number' || draft.price <= 0) {
    throw new ValidationError('Draft must include a positive numeric price.');
  }
}
