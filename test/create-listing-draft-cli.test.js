import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const projectRoot = '/Users/mag_station/Library/Mobile Documents/com~apple~CloudDocs/PyCharmProjects/market-botv1';

test('CLI generates a draft JSON document from fixture input', () => {
  const commandResult = spawnSync(
    'node',
    [
      'src/cli/create-listing-draft.js',
      '--input',
      path.join(projectRoot, 'fixtures', 'chair-item-input.json'),
    ],
    {
      cwd: projectRoot,
      encoding: 'utf8',
    },
  );

  assert.equal(commandResult.status, 0, commandResult.stderr);

  const parsed = JSON.parse(commandResult.stdout);

  assert.equal(parsed.title, 'Oak Dining Chair');
  assert.equal(parsed.category, 'furniture');
  assert.equal(parsed.status, 'drafted');
});

test('CLI saves a listing record when save mode is enabled', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-cli-'));
  const commandResult = spawnSync(
    'node',
    [
      'src/cli/create-listing-draft.js',
      '--input',
      path.join(projectRoot, 'fixtures', 'chair-item-input.json'),
      '--save',
      '--output-dir',
      tempDir,
    ],
    {
      cwd: projectRoot,
      encoding: 'utf8',
    },
  );

  assert.equal(commandResult.status, 0, commandResult.stderr);

  const parsed = JSON.parse(commandResult.stdout);
  assert.ok(parsed.id);
  assert.equal(parsed.status, 'drafted');
  assert.equal(parsed.draft.title, 'Oak Dining Chair');

  const savedFile = path.join(tempDir, `${parsed.id}.json`);
  const savedContent = JSON.parse(await fs.readFile(savedFile, 'utf8'));
  assert.equal(savedContent.id, parsed.id);
  assert.equal(savedContent.draft.title, 'Oak Dining Chair');
});
