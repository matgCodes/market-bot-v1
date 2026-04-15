import { ValidationError } from '../domain/errors.js';
import { appendListingEvent, createListingEvent } from '../domain/listing-events.js';

export class UpdateListingDraftUseCase {
  constructor({ listingRepository, now = () => new Date().toISOString() }) {
    this.listingRepository = listingRepository;
    this.now = now;
  }

  async execute({ id, draftEdits }) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new ValidationError('Listing id is required.');
    }

    const record = await this.listingRepository.getById(id.trim());
    const normalizedEdits = normalizeDraftEdits(draftEdits);
    const nextDraft = {
      ...record.draft,
      ...normalizedEdits,
    };
    const updatedFields = collectUpdatedFields(record.draft, nextDraft);
    const timestamp = this.now();
    const updatedRecord = {
      ...record,
      updatedAt: timestamp,
      draft: nextDraft,
      events: appendListingEvent(
        record.events,
        createListingEvent({
          type: 'draft.saved',
          at: timestamp,
          fromStatus: record.status,
          toStatus: record.status,
          metadata: {
            updatedFields,
          },
        }),
      ),
    };

    await this.listingRepository.save(updatedRecord);
    return updatedRecord;
  }
}

function normalizeDraftEdits(draftEdits = {}) {
  return {
    title: normalizeRequiredText(draftEdits.title, 'Draft title is required.'),
    description: normalizeRequiredText(draftEdits.description, 'Draft description is required.'),
    category: normalizeRequiredText(draftEdits.category, 'Draft category is required.'),
    price: normalizePrice(draftEdits.price),
    warnings: normalizeWarnings(draftEdits.warnings),
  };
}

function normalizeRequiredText(value, message) {
  if (typeof value !== 'string') {
    throw new ValidationError(message);
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ValidationError(message);
  }

  return trimmed;
}

function normalizePrice(value) {
  const numericValue = typeof value === 'number' ? value : Number.parseFloat(String(value));
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    throw new ValidationError('Draft price must be a positive number.');
  }

  return Math.round(numericValue * 100) / 100;
}

function normalizeWarnings(value) {
  if (Array.isArray(value)) {
    return value
      .filter((warning) => typeof warning === 'string')
      .map((warning) => warning.trim())
      .filter(Boolean);
  }

  if (typeof value !== 'string') {
    return [];
  }

  return value
    .split(/\r?\n/)
    .map((warning) => warning.trim())
    .filter(Boolean);
}

function collectUpdatedFields(previousDraft, nextDraft) {
  const trackedFields = ['title', 'description', 'category', 'price', 'warnings'];

  return trackedFields.filter((field) => {
    if (field === 'warnings') {
      return JSON.stringify(previousDraft?.warnings ?? []) !== JSON.stringify(nextDraft?.warnings ?? []);
    }

    return previousDraft?.[field] !== nextDraft?.[field];
  });
}
