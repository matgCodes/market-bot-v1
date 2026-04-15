import fs from 'node:fs/promises';
import path from 'node:path';

import { ValidationError } from '../domain/errors.js';
import { ListingStatus } from '../domain/listing-status.js';

export class FileListingRepository {
  constructor({ dataDirectory = path.resolve(process.cwd(), 'data', 'listings') } = {}) {
    this.dataDirectory = dataDirectory;
  }

  async save(record) {
    await fs.mkdir(this.dataDirectory, { recursive: true });
    const filePath = this.#buildFilePath(record.id);
    await fs.writeFile(filePath, JSON.stringify(record, null, 2));
    return record;
  }

  async getById(id) {
    const filePath = this.#buildFilePath(id);

    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);

      if (!isListingRecord(parsed)) {
        throw new ValidationError(`Listing "${id}" is not a valid listing record.`);
      }

      return parsed;
    } catch (error) {
      if (error instanceof ValidationError) {
        throw error;
      }

      if (error.code === 'ENOENT') {
        throw new ValidationError(`Listing "${id}" was not found.`);
      }

      if (error instanceof SyntaxError) {
        throw new ValidationError(`Listing "${id}" contains invalid JSON.`);
      }

      throw error;
    }
  }

  async list(filters = {}) {
    await fs.mkdir(this.dataDirectory, { recursive: true });
    const entries = await fs.readdir(this.dataDirectory, { withFileTypes: true });
    const candidateRecords = await Promise.all(
      entries
        .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
        .map(async (entry) => {
          try {
            const raw = await fs.readFile(path.join(this.dataDirectory, entry.name), 'utf8');
            return JSON.parse(raw);
          } catch (error) {
            if (error instanceof SyntaxError) {
              return null;
            }

            throw error;
          }
        }),
    );

    return candidateRecords
      .filter(isListingRecord)
      .filter((record) => matchesFilters(record, filters))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  #buildFilePath(id) {
    return path.join(this.dataDirectory, `${id}.json`);
  }
}

function matchesFilters(record, filters) {
  if (filters.status && record.status !== filters.status) {
    return false;
  }

  if (filters.needsReview === true && record.draft?.needsReview !== true) {
    return false;
  }

  if (filters.actionRequired === true && !isActionRequired(record)) {
    return false;
  }

  return true;
}

function isListingRecord(record) {
  return Boolean(
    record &&
      typeof record === 'object' &&
      typeof record.id === 'string' &&
      typeof record.status === 'string' &&
      typeof record.updatedAt === 'string' &&
      record.draft &&
      typeof record.draft === 'object',
  );
}

function isActionRequired(record) {
  return (
    record.draft?.needsReview === true ||
    record.status === ListingStatus.READY_FOR_SUBMISSION ||
    record.status === ListingStatus.SUBMITTED_PENDING_CONFIRMATION ||
    record.status === ListingStatus.CONFIRMATION_RECEIVED ||
    record.status === ListingStatus.FAILED
  );
}
