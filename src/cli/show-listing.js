import path from 'node:path';

import { FileListingRepository } from '../repositories/file-listing-repository.js';
import { GetListingByIdUseCase } from '../use-cases/get-listing-by-id-use-case.js';

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const repository = new FileListingRepository({
    dataDirectory: options.outputDirectory,
  });
  const useCase = new GetListingByIdUseCase({
    listingRepository: repository,
  });
  const listing = await useCase.execute({
    id: options.id,
  });

  process.stdout.write(`${JSON.stringify(listing, null, 2)}\n`);
}

function parseOptions(args) {
  const outputDirectoryFlagIndex = args.findIndex((arg) => arg === '--output-dir');
  const idFlagIndex = args.findIndex((arg) => arg === '--id');

  return {
    outputDirectory:
      outputDirectoryFlagIndex === -1
        ? path.resolve(process.cwd(), 'data', 'listings')
        : path.resolve(process.cwd(), args[outputDirectoryFlagIndex + 1] ?? 'data/listings'),
    id: idFlagIndex === -1 ? '' : args[idFlagIndex + 1] ?? '',
  };
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
