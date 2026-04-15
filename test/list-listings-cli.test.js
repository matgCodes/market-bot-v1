import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const projectRoot = '/Users/mag_station/Library/Mobile Documents/com~apple~CloudDocs/PyCharmProjects/market-botv1';

test('CLI lists saved records filtered to the action queue', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-list-cli-'));

  await fs.writeFile(
    path.join(tempDir, 'listing-review.json'),
    JSON.stringify({
      id: 'listing-review',
      createdAt: '2026-04-08T00:00:00.000Z',
      updatedAt: '2026-04-08T00:00:00.000Z',
      status: 'drafted',
      draft: { title: 'Needs Review', needsReview: true },
    }, null, 2),
  );
  await fs.writeFile(
    path.join(tempDir, 'listing-ready.json'),
    JSON.stringify({
      id: 'listing-ready',
      createdAt: '2026-04-08T01:00:00.000Z',
      updatedAt: '2026-04-08T01:00:00.000Z',
      status: 'drafted',
      draft: { title: 'Ready Draft', needsReview: false },
    }, null, 2),
  );

  const commandResult = spawnSync(
    'node',
    [
      'src/cli/list-listings.js',
      '--output-dir',
      tempDir,
      '--action-required',
    ],
    {
      cwd: projectRoot,
      encoding: 'utf8',
    },
  );

  assert.equal(commandResult.status, 0, commandResult.stderr);

  const parsed = JSON.parse(commandResult.stdout);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'listing-review');
});
