import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { ValidationError } from '../src/domain/errors.js';
import { OpenAIVisionAnalyzer } from '../src/adapters/openai-vision-analyzer.js';

test('normalizes structured OpenAI responses and reads local photo paths', async (t) => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-vision-'));
  t.after(async () => {
    await fs.rm(tempDirectory, { recursive: true, force: true });
  });

  const localPhotoPath = path.join(tempDirectory, 'chair.jpg');
  await fs.writeFile(localPhotoPath, Buffer.from('fake-image'));

  let capturedRequest = null;
  const analyzer = new OpenAIVisionAnalyzer({
    client: {
      responses: {
        create: async (request) => {
          capturedRequest = request;
          return {
            output_text: JSON.stringify({
              itemType: ' chair ',
              categoryHint: ' furniture ',
              titleHint: ' Steel Patio Chair ',
              condition: 'mystery',
              confidence: 1.4,
              attributes: {
                materials: [' metal ', '', 9],
                styles: [' patio '],
                colors: [' black '],
                brand: '  Acme  ',
                model: '  Model 42  ',
                notableFeatures: [' stackable ', null],
              },
              warnings: [' Needs human review ', ''],
            }),
          };
        },
      },
    },
    cwd: tempDirectory,
  });

  const result = await analyzer.analyze({
    photos: [
      { path: localPhotoPath },
      { url: 'https://example.com/chair.jpg' },
      { url: 'blob://placeholder' },
    ],
    notes: 'Outdoor chair with black metal frame.',
  });

  assert.equal(capturedRequest.model, 'gpt-4o');
  assert.equal(capturedRequest.input[0].role, 'system');
  assert.equal(capturedRequest.input[1].role, 'user');
  assert.equal(capturedRequest.text.format.type, 'json_schema');

  const imageInputs = capturedRequest.input[1].content.filter((item) => item.type === 'input_image');
  assert.equal(imageInputs.length, 2);
  assert.match(imageInputs[0].image_url, /^data:image\/jpeg;base64,/);
  assert.equal(imageInputs[1].image_url, 'https://example.com/chair.jpg');

  assert.equal(result.itemType, 'chair');
  assert.equal(result.categoryHint, 'furniture');
  assert.equal(result.titleHint, 'Steel Patio Chair');
  assert.equal(result.condition, 'unknown');
  assert.equal(result.confidence, 1);
  assert.deepEqual(result.attributes.materials, ['metal']);
  assert.deepEqual(result.attributes.styles, ['patio']);
  assert.deepEqual(result.attributes.colors, ['black']);
  assert.equal(result.attributes.brand, 'Acme');
  assert.equal(result.attributes.model, 'Model 42');
  assert.deepEqual(result.attributes.notableFeatures, ['stackable']);
  assert.deepEqual(result.warnings, [
    'Needs human review',
    'Skipped 1 unsupported photo reference.',
  ]);
});

test('rejects inputs without supported photo references', async () => {
  const analyzer = new OpenAIVisionAnalyzer({
    client: {
      responses: {
        create: async () => {
          throw new Error('client should not be called');
        },
      },
    },
  });

  await assert.rejects(
    () => analyzer.analyze({
      photos: [],
      notes: 'Chair photo was not attached.',
    }),
    ValidationError,
  );
});
