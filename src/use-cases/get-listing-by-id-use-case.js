import { ValidationError } from '../domain/errors.js';

export class GetListingByIdUseCase {
  constructor({ listingRepository }) {
    this.listingRepository = listingRepository;
  }

  async execute({ id }) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new ValidationError('Listing id is required.');
    }

    return this.listingRepository.getById(id.trim());
  }
}
