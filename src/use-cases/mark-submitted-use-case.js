import { ValidationError } from '../domain/errors.js';
import { ListingTransitionAction, transitionListingRecord } from '../domain/listing-transitions.js';

export class MarkSubmittedUseCase {
  constructor({ listingRepository, now = () => new Date().toISOString() }) {
    this.listingRepository = listingRepository;
    this.now = now;
  }

  async execute({ id, externalId, confirmationChannel }) {
    if (!id) {
      throw new ValidationError('Listing id is required.');
    }

    const record = await this.listingRepository.getById(id);
    const updatedRecord = transitionListingRecord(record, {
      action: ListingTransitionAction.MARK_SUBMITTED,
      payload: { externalId, confirmationChannel },
      now: this.now(),
    });

    await this.listingRepository.save(updatedRecord);
    return updatedRecord;
  }
}
