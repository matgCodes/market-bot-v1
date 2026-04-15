export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class SubmissionBlockedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SubmissionBlockedError';
  }
}

export class IllegalListingTransitionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'IllegalListingTransitionError';
  }
}
