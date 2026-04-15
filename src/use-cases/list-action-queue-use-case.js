export class ListActionQueueUseCase {
  constructor({ listingRepository }) {
    this.listingRepository = listingRepository;
  }

  async execute() {
    return this.listingRepository.list({ actionRequired: true });
  }
}
