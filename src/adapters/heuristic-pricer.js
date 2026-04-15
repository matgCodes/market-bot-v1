const BASE_PRICE_BY_ITEM = Object.freeze({
  chair: 80,
  table: 150,
  sofa: 250,
  dresser: 140,
  lamp: 45,
  bike: 180,
  bookshelf: 90,
  unknown: 25,
});

const CONDITION_MULTIPLIERS = Object.freeze({
  excellent: 1.15,
  good: 1,
  fair: 0.75,
  poor: 0.5,
  unknown: 1,
});

export class HeuristicPricer {
  async suggestPrice({ analysis }) {
    const basePrice = BASE_PRICE_BY_ITEM[analysis.itemType] ?? BASE_PRICE_BY_ITEM.unknown;

    if (analysis.itemType === 'unknown') {
      return {
        suggestedPrice: 25,
        priceRange: [10, 40],
        confidence: 0.3,
        warnings: ['Pricing confidence is low because the item type is still unknown.'],
      };
    }

    const multiplier = CONDITION_MULTIPLIERS[analysis.condition] ?? 1;
    const suggestedPrice = roundToNearestFive(basePrice * multiplier);
    const lowerBound = roundToNearestDollar(suggestedPrice * 0.85);
    const upperBound = roundToNearestDollar(suggestedPrice * 1.15);

    return {
      suggestedPrice,
      priceRange: [lowerBound, upperBound],
      confidence: Number(Math.max(0.45, Math.min(0.85, (analysis.confidence ?? 0.5) - 0.1)).toFixed(2)),
      warnings: [],
    };
  }
}

function roundToNearestFive(value) {
  return Math.round(value / 5) * 5;
}

function roundToNearestDollar(value) {
  return Math.round(value);
}
