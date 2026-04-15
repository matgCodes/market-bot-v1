import { randomUUID } from 'node:crypto';

import { createListingEvent } from '../domain/listing-events.js';

export class CreateAndSaveListingDraftUseCase {
  constructor({
    draftCreator,
    listingRepository,
    idGenerator = () => randomUUID(),
    now = () => new Date().toISOString(),
  }) {
    this.draftCreator = draftCreator;
    this.listingRepository = listingRepository;
    this.idGenerator = idGenerator;
    this.now = now;
  }

  async execute(itemInput) {
    const draft = await this.draftCreator.execute(itemInput);
    const timestamp = this.now();
    const record = {
      id: this.idGenerator(),
      createdAt: timestamp,
      updatedAt: timestamp,
      status: draft.status,
      itemInput,
      draft,
      events: [
        createListingEvent({
          type: 'listing.created',
          at: timestamp,
          fromStatus: null,
          toStatus: draft.status,
          metadata: {
            needsReview: Boolean(draft.needsReview),
          },
        }),
      ],
    };

    await this.listingRepository.save(record);
    return record;
  }
}
