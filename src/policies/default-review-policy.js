export class DefaultReviewPolicy {
  constructor({
    analysisThreshold = 0.8,
    pricingThreshold = 0.65,
  } = {}) {
    this.analysisThreshold = analysisThreshold;
    this.pricingThreshold = pricingThreshold;
  }

  evaluate({ analysis, priceSuggestion, warnings }) {
    const reasons = [];

    if ((analysis.confidence ?? 0) < this.analysisThreshold) {
      reasons.push('analysis confidence below threshold');
    }

    if ((priceSuggestion.confidence ?? 0) < this.pricingThreshold) {
      reasons.push('pricing confidence below threshold');
    }

    if (warnings.length > 0) {
      reasons.push('draft has warnings');
    }

    return {
      needsReview: reasons.length > 0,
      reasons,
    };
  }
}
