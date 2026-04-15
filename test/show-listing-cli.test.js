import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const projectRoot = '/Users/mag_station/Library/Mobile Documents/com~apple~CloudDocs/PyCharmProjects/market-botv1';

test('CLI shows full listing detail by id', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-show-cli-'));

  await fs.writeFile(
    path.join(tempDir, 'listing-123.json'),
    JSON.stringify({
      id: 'listing-123',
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
        needsReview: false,
        warnings: [],
      },
      events: [
        {
          type: 'listing.created',
          at: '2026-04-08T00:00:00.000Z',
          fromStatus: null,
          toStatus: 'drafted',
          metadata: {
            needsReview: false,
          },
        },
      ],
    }, null, 2),
  );

  const commandResult = spawnSync(
    'npm',
    ['run', '--silent', 'show-listing', '--', '--id', 'listing-123', '--output-dir', tempDir],
    {
      cwd: projectRoot,
      encoding: 'utf8',
    },
  );

  assert.equal(commandResult.status, 0, commandResult.stderr);

  const parsed = JSON.parse(commandResult.stdout);
  assert.equal(parsed.id, 'listing-123');
  assert.equal(parsed.draft.title, 'Oak Dining Chair');
  assert.equal(parsed.events[0].type, 'listing.created');
});
