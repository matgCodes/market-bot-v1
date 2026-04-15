import test from 'node:test';
import assert from 'node:assert/strict';

import { ValidationError } from '../src/domain/errors.js';
import { ListingStatus } from '../src/domain/listing-status.js';
import { DefaultReviewPolicy } from '../src/policies/default-review-policy.js';
import { CreateListingDraftUseCase } from '../src/use-cases/create-listing-draft-use-case.js';

function buildUseCase(overrides = {}) {
  return new CreateListingDraftUseCase({
    analyzer: {
      async analyze() {
        return {
          itemType: 'chair',
          titleHint: 'Vintage Oak Dining Chair',
          categoryHint: 'furniture',
          condition: 'good',
          confidence: 0.95,
          warnings: [],
        };
      },
    },
    pricer: {
      async suggestPrice() {
        return {
          suggestedPrice: 85,
          priceRange: [70, 95],
          confidence: 0.82,
          warnings: [],
        };
      },
    },
    draftGenerator: {
      async generate({ itemInput, analysis, priceSuggestion }) {
        return {
          title: analysis.titleHint,
          description: `Solid wood dining chair. ${itemInput.notes}`,
          category: analysis.categoryHint,
          price: priceSuggestion.suggestedPrice,
          warnings: [],
        };
      },
    },
    reviewPolicy: new DefaultReviewPolicy(),
    ...overrides,
  });
}

test('creates a draft for a clear known item', async () => {
  const useCase = buildUseCase();

  const draft = await useCase.execute({
    photos: [{ url: 'blob://chair-photo-1' }],
    notes: 'Pickup in Palm Springs.',
  });

  assert.equal(draft.status, ListingStatus.DRAFTED);
  assert.equal(draft.title, 'Vintage Oak Dining Chair');
  assert.equal(draft.category, 'furniture');
  assert.equal(draft.price, 85);
  assert.equal(draft.needsReview, false);
  assert.deepEqual(draft.warnings, []);
  assert.equal(draft.notes, 'Pickup in Palm Springs.');
  assert.match(draft.description, /Pickup in Palm Springs\./);
});

test('marks uncertain items for review and preserves warnings', async () => {
  const useCase = buildUseCase({
    analyzer: {
      async analyze() {
        return {
          itemType: 'unknown',
          titleHint: 'Possible stool or accent table',
          categoryHint: 'furniture',
          condition: 'unknown',
          confidence: 0.42,
          warnings: ['Could not confidently identify the item.'],
        };
      },
    },
    pricer: {
      async suggestPrice() {
        return {
          suggestedPrice: 30,
          priceRange: [15, 40],
          confidence: 0.39,
          warnings: ['Comparable pricing is weak.'],
        };
      },
    },
    draftGenerator: {
      async generate() {
        return {
          title: 'Accent furniture piece',
          description: 'Needs manual review before posting.',
          category: 'furniture',
          price: 30,
          warnings: ['Generated fallback title due to low confidence.'],
        };
      },
    },
  });

  const draft = await useCase.execute({
    photos: [{ url: 'blob://mystery-photo-1' }],
    notes: '',
  });

  assert.equal(draft.needsReview, true);
  assert.deepEqual(draft.warnings, [
    'Could not confidently identify the item.',
    'Comparable pricing is weak.',
    'Generated fallback title due to low confidence.',
  ]);
  assert.match(draft.reviewReasons.join(' '), /analysis confidence below threshold/);
  assert.match(draft.reviewReasons.join(' '), /pricing confidence below threshold/);
});

test('rejects item input without photos', async () => {
  const useCase = buildUseCase();

  await assert.rejects(
    () => useCase.execute({ photos: [], notes: 'No image attached.' }),
    ValidationError,
  );
});
