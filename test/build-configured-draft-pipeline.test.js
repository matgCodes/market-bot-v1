import test from 'node:test';
import assert from 'node:assert/strict';

import { ListingStatus } from '../src/domain/listing-status.js';
import { buildConfiguredDraftPipeline } from '../src/factories/build-configured-draft-pipeline.js';

test('uses the OpenAI vision analyzer in auto mode when configured and photos are compatible', async () => {
  let openAICalled = false;
  const pipeline = buildConfiguredDraftPipeline({
    analyzerMode: 'auto',
    openAIClient: {
      responses: {
        create: async () => {
          openAICalled = true;
          return {
            output_text: JSON.stringify({
              itemType: 'chair',
              categoryHint: 'furniture',
              titleHint: 'Steel Patio Chair',
              condition: 'good',
              confidence: 0.9,
              attributes: {
                materials: ['metal'],
                styles: ['patio'],
                colors: ['black'],
                brand: null,
                model: null,
                notableFeatures: ['stackable'],
              },
              warnings: [],
            }),
          };
        },
      },
    },
  });

  const draft = await pipeline.execute({
    photos: [{ url: 'https://example.com/chair.jpg' }],
    notes: 'Black metal patio chair.',
  });

  assert.equal(openAICalled, true);
  assert.equal(draft.status, ListingStatus.DRAFTED);
  assert.equal(draft.title, 'Steel Patio Chair');
  assert.equal(draft.category, 'furniture');
});

test('falls back to the heuristic analyzer in auto mode for unsupported photo sources', async () => {
  let openAICalled = false;
  const pipeline = buildConfiguredDraftPipeline({
    analyzerMode: 'auto',
    openAIClient: {
      responses: {
        create: async () => {
          openAICalled = true;
          throw new Error('client should not be called');
        },
      },
    },
  });

  const draft = await pipeline.execute({
    photos: [{ url: 'blob://chair-photo' }],
    notes: 'Solid oak dining chair with light scratches.',
  });

  assert.equal(openAICalled, false);
  assert.equal(draft.status, ListingStatus.DRAFTED);
  assert.equal(draft.title, 'Oak Dining Chair');
  assert.equal(draft.category, 'furniture');
});

test('falls back to the heuristic analyzer when OpenAI vision analysis fails in auto mode', async () => {
  const pipeline = buildConfiguredDraftPipeline({
    analyzerMode: 'auto',
    openAIClient: {
      responses: {
        create: async () => {
          throw new Error('temporary upstream failure');
        },
      },
    },
  });

  const draft = await pipeline.execute({
    photos: [{ url: 'https://example.com/chair.jpg' }],
    notes: 'Solid oak dining chair with light scratches.',
  });

  assert.equal(draft.status, ListingStatus.DRAFTED);
  assert.equal(draft.title, 'Oak Dining Chair');
  assert.equal(draft.category, 'furniture');
  assert.equal(draft.needsReview, true);
  assert.match(
    draft.warnings.find((warning) => warning.includes('OpenAI vision analysis failed')),
    /temporary upstream failure/,
  );
});
