import fs from 'node:fs/promises';
import path from 'node:path';

import { buildConfiguredDraftPipeline } from '../factories/build-configured-draft-pipeline.js';
import { FileListingRepository } from '../repositories/file-listing-repository.js';
import { CreateAndSaveListingDraftUseCase } from '../use-cases/create-and-save-listing-draft-use-case.js';

async function main() {
  const options = parseOptions(process.argv.slice(2));

  if (!options.inputPath) {
    throw new Error('Usage: node src/cli/create-listing-draft.js --input <path-to-item-input.json>');
  }

  const rawInput = await fs.readFile(options.inputPath, 'utf8');
  const itemInput = JSON.parse(rawInput);
  const pipeline = buildConfiguredDraftPipeline({
    analyzerMode: options.analyzerMode,
  });
  const result = options.save
    ? await new CreateAndSaveListingDraftUseCase({
        draftCreator: pipeline,
        listingRepository: new FileListingRepository({
          dataDirectory: options.outputDirectory,
        }),
      }).execute(itemInput)
    : await pipeline.execute(itemInput);

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

function parseOptions(args) {
  const inputFlagIndex = args.findIndex((arg) => arg === '--input');
  const outputDirectoryFlagIndex = args.findIndex((arg) => arg === '--output-dir');
  const analyzerFlagIndex = args.findIndex((arg) => arg === '--analyzer');

  return {
    inputPath: inputFlagIndex === -1 ? null : args[inputFlagIndex + 1] ?? null,
    save: args.includes('--save'),
    analyzerMode:
      analyzerFlagIndex === -1
        ? process.env.LISTING_ANALYZER_MODE ?? 'auto'
        : args[analyzerFlagIndex + 1] ?? 'auto',
    outputDirectory:
      outputDirectoryFlagIndex === -1
        ? path.resolve(process.cwd(), 'data', 'listings')
        : path.resolve(process.cwd(), args[outputDirectoryFlagIndex + 1] ?? 'data/listings'),
  };
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
