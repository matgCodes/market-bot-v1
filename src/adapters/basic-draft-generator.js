export class BasicDraftGenerator {
  async generate({ itemInput, analysis, priceSuggestion }) {
    const notes = normalizeSentence(itemInput.notes);
    const conditionSentence = buildConditionSentence(analysis);
    const pricingSentence = buildPricingSentence(priceSuggestion);

    return {
      title: analysis.titleHint,
      description: [conditionSentence, notes, pricingSentence]
        .filter(Boolean)
        .join(' ')
        .trim(),
      category: analysis.categoryHint,
      price: priceSuggestion.suggestedPrice,
      warnings: [],
    };
  }
}

function buildConditionSentence(analysis) {
  if (analysis.condition === 'unknown') {
    return `Item appears to be a ${analysis.itemType} and should be reviewed before publishing.`;
  }

  return `Item appears to be a ${analysis.condition} condition ${analysis.itemType}.`;
}

function buildPricingSentence(priceSuggestion) {
  if (!Array.isArray(priceSuggestion.priceRange)) {
    return '';
  }

  const [low, high] = priceSuggestion.priceRange;
  return `Suggested list price is $${priceSuggestion.suggestedPrice} based on a $${low}-$${high} range.`;
}

function normalizeSentence(text = '') {
  const trimmed = text.trim();

  if (!trimmed) {
    return '';
  }

  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
