import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const projectRoot = '/Users/mag_station/Library/Mobile Documents/com~apple~CloudDocs/PyCharmProjects/market-botv1';

function listingRecord(overrides = {}) {
  return {
    id: 'listing-001',
    createdAt: '2026-04-08T00:00:00.000Z',
    updatedAt: '2026-04-08T00:00:00.000Z',
    status: 'drafted',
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
    ...overrides,
  };
}

async function writeListing(tempDir, record) {
  await fs.writeFile(
    path.join(tempDir, `${record.id}.json`),
    JSON.stringify(record, null, 2),
  );
}

function runCommand(scriptName, args) {
  return spawnSync(
    'npm',
    ['run', '--silent', scriptName, '--', ...args],
    {
      cwd: projectRoot,
      encoding: 'utf8',
    },
  );
}

test('approve-draft CLI moves a draft to ready_for_submission', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-transition-'));
  await writeListing(tempDir, listingRecord());

  const commandResult = runCommand('approve-draft', [
    '--id', 'listing-001',
    '--output-dir', tempDir,
    '--approval-notes', 'Approved for posting',
  ]);

  assert.equal(commandResult.status, 0, commandResult.stderr);
  const parsed = JSON.parse(commandResult.stdout);
  assert.equal(parsed.status, 'ready_for_submission');
  assert.equal(parsed.review.approvalNotes, 'Approved for posting');
});

test('reject-draft CLI moves a listing to rejected', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-transition-'));
  await writeListing(tempDir, listingRecord({
    status: 'ready_for_submission',
    draft: {
      title: 'Oak Dining Chair',
      description: 'Solid oak dining chair in good condition.',
      category: 'furniture',
      price: 80,
      needsReview: false,
      warnings: [],
    },
  }));

  const commandResult = runCommand('reject-draft', [
    '--id', 'listing-001',
    '--output-dir', tempDir,
    '--reason', 'Photos need to be clearer',
  ]);

  assert.equal(commandResult.status, 0, commandResult.stderr);
  const parsed = JSON.parse(commandResult.stdout);
  assert.equal(parsed.status, 'rejected');
  assert.equal(parsed.review.rejectionReason, 'Photos need to be clearer');
});

test('mark-submitted CLI captures submission metadata', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-transition-'));
  await writeListing(tempDir, listingRecord({
    status: 'ready_for_submission',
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

  const commandResult = runCommand('mark-submitted', [
    '--id', 'listing-001',
    '--output-dir', tempDir,
    '--external-id', 'ext-123',
    '--confirmation-channel', 'email',
  ]);

  assert.equal(commandResult.status, 0, commandResult.stderr);
  const parsed = JSON.parse(commandResult.stdout);
  assert.equal(parsed.status, 'submitted_pending_confirmation');
  assert.equal(parsed.submission.externalId, 'ext-123');
});

test('mark-confirmation-received CLI advances the submission lifecycle', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-transition-'));
  await writeListing(tempDir, listingRecord({
    status: 'submitted_pending_confirmation',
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

  const commandResult = runCommand('mark-confirmation-received', [
    '--id', 'listing-001',
    '--output-dir', tempDir,
    '--confirmation-source', 'email-link',
  ]);

  assert.equal(commandResult.status, 0, commandResult.stderr);
  const parsed = JSON.parse(commandResult.stdout);
  assert.equal(parsed.status, 'confirmation_received');
  assert.equal(parsed.submission.confirmationSource, 'email-link');
});

test('mark-published CLI finalizes the listing', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-transition-'));
  await writeListing(tempDir, listingRecord({
    status: 'confirmation_received',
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

  const commandResult = runCommand('mark-published', [
    '--id', 'listing-001',
    '--output-dir', tempDir,
    '--listing-url', 'https://example.com/listing/123',
  ]);

  assert.equal(commandResult.status, 0, commandResult.stderr);
  const parsed = JSON.parse(commandResult.stdout);
  assert.equal(parsed.status, 'published');
  assert.equal(parsed.publication.listingUrl, 'https://example.com/listing/123');
});
