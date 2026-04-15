import path from 'node:path';

import { FileListingRepository } from '../repositories/file-listing-repository.js';
import { ListActionQueueUseCase } from '../use-cases/list-action-queue-use-case.js';
import { ListListingsUseCase } from '../use-cases/list-listings-use-case.js';

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const repository = new FileListingRepository({
    dataDirectory: options.outputDirectory,
  });

  const records = options.actionRequired
    ? await new ListActionQueueUseCase({ listingRepository: repository }).execute()
    : await new ListListingsUseCase({ listingRepository: repository }).execute({
        status: options.status,
        needsReview: options.needsReview,
      });

  process.stdout.write(`${JSON.stringify(records, null, 2)}\n`);
}

function parseOptions(args) {
  const outputDirectoryFlagIndex = args.findIndex((arg) => arg === '--output-dir');
  const statusFlagIndex = args.findIndex((arg) => arg === '--status');

  return {
    outputDirectory:
      outputDirectoryFlagIndex === -1
        ? path.resolve(process.cwd(), 'data', 'listings')
        : path.resolve(process.cwd(), args[outputDirectoryFlagIndex + 1] ?? 'data/listings'),
    status: statusFlagIndex === -1 ? undefined : args[statusFlagIndex + 1] ?? undefined,
    needsReview: args.includes('--needs-review'),
    actionRequired: args.includes('--action-required'),
  };
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
