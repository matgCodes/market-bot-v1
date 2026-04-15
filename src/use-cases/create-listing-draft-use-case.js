import { ValidationError } from '../domain/errors.js';
import { ListingStatus } from '../domain/listing-status.js';
import { DefaultReviewPolicy } from '../policies/default-review-policy.js';

export class CreateListingDraftUseCase {
  constructor({
    analyzer,
    pricer,
    draftGenerator,
    reviewPolicy = new DefaultReviewPolicy(),
  }) {
    this.analyzer = analyzer;
    this.pricer = pricer;
    this.draftGenerator = draftGenerator;
    this.reviewPolicy = reviewPolicy;
  }

  async execute(itemInput) {
    validateItemInput(itemInput);

    const analysis = await this.analyzer.analyze(itemInput);
    const priceSuggestion = await this.pricer.suggestPrice({ itemInput, analysis });
    const generatedDraft = await this.draftGenerator.generate({
      itemInput,
      analysis,
      priceSuggestion,
    });

    const warnings = [
      ...(analysis.warnings ?? []),
      ...(priceSuggestion.warnings ?? []),
      ...(generatedDraft.warnings ?? []),
    ];

    const reviewDecision = this.reviewPolicy.evaluate({
      analysis,
      priceSuggestion,
      warnings,
    });

    return {
      status: ListingStatus.DRAFTED,
      photos: itemInput.photos,
      notes: itemInput.notes ?? '',
      analysis,
      priceSuggestion,
      title: generatedDraft.title,
      description: generatedDraft.description,
      category: generatedDraft.category,
      price: generatedDraft.price ?? priceSuggestion.suggestedPrice ?? null,
      warnings,
      needsReview: reviewDecision.needsReview,
      reviewReasons: reviewDecision.reasons,
    };
  }
}

function validateItemInput(itemInput) {
  if (!itemInput || !Array.isArray(itemInput.photos) || itemInput.photos.length === 0) {
    throw new ValidationError('At least one photo is required to create a listing draft.');
  }
}
