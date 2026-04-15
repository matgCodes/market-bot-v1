import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { ValidationError } from '../src/domain/errors.js';
import { FileListingRepository } from '../src/repositories/file-listing-repository.js';

test('saves and reloads a listing record from disk', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-records-'));
  const repository = new FileListingRepository({ dataDirectory: tempDir });
  const record = {
    id: 'listing-123',
    status: 'drafted',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T00:00:00.000Z',
    draft: {
      title: 'Oak Dining Chair',
      category: 'furniture',
      price: 80,
    },
  };

  await repository.save(record);
  const loaded = await repository.getById('listing-123');

  assert.deepEqual(loaded, record);
});

test('updates an existing listing record when the same id is saved again', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-records-'));
  const repository = new FileListingRepository({ dataDirectory: tempDir });

  await repository.save({
    id: 'listing-123',
    status: 'drafted',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T00:00:00.000Z',
    draft: { title: 'Original Draft' },
  });
  await repository.save({
    id: 'listing-123',
    status: 'ready_for_submission',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T01:00:00.000Z',
    draft: { title: 'Updated Draft' },
  });

  const loaded = await repository.getById('listing-123');

  assert.equal(loaded.status, 'ready_for_submission');
  assert.equal(loaded.draft.title, 'Updated Draft');
});

test('lists saved listing records in updated order', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-records-'));
  const repository = new FileListingRepository({ dataDirectory: tempDir });

  await repository.save({
    id: 'listing-older',
    status: 'drafted',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T00:00:00.000Z',
    draft: { title: 'Older Draft' },
  });
  await repository.save({
    id: 'listing-newer',
    status: 'drafted',
    createdAt: '2026-04-08T01:00:00.000Z',
    updatedAt: '2026-04-08T01:00:00.000Z',
    draft: { title: 'Newer Draft' },
  });

  const records = await repository.list();

  assert.deepEqual(records.map((record) => record.id), ['listing-newer', 'listing-older']);
});

test('filters listing records by status and review requirements', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-records-'));
  const repository = new FileListingRepository({ dataDirectory: tempDir });

  await repository.save({
    id: 'listing-review',
    status: 'drafted',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T00:00:00.000Z',
    draft: { needsReview: true, title: 'Needs Review' },
  });
  await repository.save({
    id: 'listing-published',
    status: 'published',
    createdAt: '2026-04-08T01:00:00.000Z',
    updatedAt: '2026-04-08T01:00:00.000Z',
    draft: { needsReview: false, title: 'Published Item' },
  });
  await repository.save({
    id: 'listing-pending-confirmation',
    status: 'submitted_pending_confirmation',
    createdAt: '2026-04-08T02:00:00.000Z',
    updatedAt: '2026-04-08T02:00:00.000Z',
    draft: { needsReview: false, title: 'Pending Confirmation' },
  });

  const reviewItems = await repository.list({ needsReview: true });
  const publishedItems = await repository.list({ status: 'published' });

  assert.deepEqual(reviewItems.map((record) => record.id), ['listing-review']);
  assert.deepEqual(publishedItems.map((record) => record.id), ['listing-published']);
});

test('filters listing records for action-required queue', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-records-'));
  const repository = new FileListingRepository({ dataDirectory: tempDir });

  await repository.save({
    id: 'listing-ready',
    status: 'ready_for_submission',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T00:00:00.000Z',
    draft: { needsReview: false, title: 'Ready Draft' },
  });
  await repository.save({
    id: 'listing-review',
    status: 'drafted',
    createdAt: '2026-04-08T01:00:00.000Z',
    updatedAt: '2026-04-08T01:00:00.000Z',
    draft: { needsReview: true, title: 'Needs Review' },
  });
  await repository.save({
    id: 'listing-failed',
    status: 'failed',
    createdAt: '2026-04-08T02:00:00.000Z',
    updatedAt: '2026-04-08T02:00:00.000Z',
    draft: { needsReview: false, title: 'Failed Submission' },
  });
  await repository.save({
    id: 'listing-confirmation',
    status: 'submitted_pending_confirmation',
    createdAt: '2026-04-08T03:00:00.000Z',
    updatedAt: '2026-04-08T03:00:00.000Z',
    draft: { needsReview: false, title: 'Pending Confirmation' },
  });
  await repository.save({
    id: 'listing-confirmed',
    status: 'confirmation_received',
    createdAt: '2026-04-08T04:00:00.000Z',
    updatedAt: '2026-04-08T04:00:00.000Z',
    draft: { needsReview: false, title: 'Confirmed Listing' },
  });

  const actionQueue = await repository.list({ actionRequired: true });

  assert.deepEqual(actionQueue.map((record) => record.id), [
    'listing-confirmed',
    'listing-confirmation',
    'listing-failed',
    'listing-review',
    'listing-ready',
  ]);
});

test('ignores unrelated json files that are not listing records', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-records-'));
  const repository = new FileListingRepository({ dataDirectory: tempDir });

  await repository.save({
    id: 'listing-review',
    status: 'drafted',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T00:00:00.000Z',
    draft: { needsReview: true, title: 'Needs Review' },
  });

  await fs.writeFile(
    path.join(tempDir, 'item-input.json'),
    JSON.stringify({
      photos: [{ url: 'blob://chair-photo' }],
      notes: 'This is just raw input.',
    }, null, 2),
  );

  const records = await repository.list();

  assert.deepEqual(records.map((record) => record.id), ['listing-review']);
});

test('ignores invalid json files when listing records', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-records-'));
  const repository = new FileListingRepository({ dataDirectory: tempDir });

  await repository.save({
    id: 'listing-review',
    status: 'drafted',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T00:00:00.000Z',
    draft: { needsReview: true, title: 'Needs Review' },
  });
  await fs.writeFile(path.join(tempDir, 'broken.json'), '{not valid json');

  const records = await repository.list();

  assert.deepEqual(records.map((record) => record.id), ['listing-review']);
});

test('getById throws a validation error for a missing listing', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-records-'));
  const repository = new FileListingRepository({ dataDirectory: tempDir });

  await assert.rejects(
    () => repository.getById('missing-listing'),
    ValidationError,
  );
});

test('getById throws a validation error for invalid json', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-records-'));
  const repository = new FileListingRepository({ dataDirectory: tempDir });

  await fs.writeFile(path.join(tempDir, 'listing-broken.json'), '{not valid json');

  await assert.rejects(
    () => repository.getById('listing-broken'),
    ValidationError,
  );
});
