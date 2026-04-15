export class ListListingsUseCase {
  constructor({ listingRepository }) {
    this.listingRepository = listingRepository;
  }

  async execute(filters = {}) {
    return this.listingRepository.list(filters);
  }
}
