import path from 'node:path';

import { ApproveDraftUseCase } from '../use-cases/approve-draft-use-case.js';
import { MarkConfirmationReceivedUseCase } from '../use-cases/mark-confirmation-received-use-case.js';
import { MarkPublishedUseCase } from '../use-cases/mark-published-use-case.js';
import { MarkSubmittedUseCase } from '../use-cases/mark-submitted-use-case.js';
import { RejectDraftUseCase } from '../use-cases/reject-draft-use-case.js';
import { FileListingRepository } from '../repositories/file-listing-repository.js';

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const repository = new FileListingRepository({
    dataDirectory: options.outputDirectory,
  });
  const useCase = buildUseCase(options.action, repository);
  const result = await useCase.execute(buildPayload(options));

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

function parseOptions(args) {
  return {
    action: getArgValue(args, '--action'),
    id: getArgValue(args, '--id'),
    outputDirectory: path.resolve(
      process.cwd(),
      getArgValue(args, '--output-dir') ?? 'data/listings',
    ),
    approvalNotes: getArgValue(args, '--approval-notes'),
    rejectionReason: getArgValue(args, '--reason'),
    externalId: getArgValue(args, '--external-id'),
    confirmationChannel: getArgValue(args, '--confirmation-channel'),
    confirmationSource: getArgValue(args, '--confirmation-source'),
    listingUrl: getArgValue(args, '--listing-url'),
  };
}

function buildUseCase(action, listingRepository) {
  switch (action) {
    case 'approve-draft':
      return new ApproveDraftUseCase({ listingRepository });
    case 'reject-draft':
      return new RejectDraftUseCase({ listingRepository });
    case 'mark-submitted':
      return new MarkSubmittedUseCase({ listingRepository });
    case 'mark-confirmation-received':
      return new MarkConfirmationReceivedUseCase({ listingRepository });
    case 'mark-published':
      return new MarkPublishedUseCase({ listingRepository });
    default:
      throw new Error(`Unsupported action: ${action}`);
  }
}

function buildPayload(options) {
  return {
    id: options.id,
    approvalNotes: options.approvalNotes,
    rejectionReason: options.rejectionReason,
    externalId: options.externalId,
    confirmationChannel: options.confirmationChannel,
    confirmationSource: options.confirmationSource,
    listingUrl: options.listingUrl,
  };
}

function getArgValue(args, flag) {
  const flagIndex = args.findIndex((arg) => arg === flag);
  if (flagIndex === -1) {
    return undefined;
  }

  return args[flagIndex + 1] ?? undefined;
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
