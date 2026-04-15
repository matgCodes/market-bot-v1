const ITEM_PATTERNS = [
  { itemType: 'chair', categoryHint: 'furniture', keywords: ['chair', 'stool'] },
  { itemType: 'table', categoryHint: 'furniture', keywords: ['table', 'desk'] },
  { itemType: 'sofa', categoryHint: 'furniture', keywords: ['sofa', 'couch', 'loveseat'] },
  { itemType: 'dresser', categoryHint: 'furniture', keywords: ['dresser', 'nightstand'] },
  { itemType: 'lamp', categoryHint: 'household', keywords: ['lamp', 'light'] },
  { itemType: 'bike', categoryHint: 'bicycles', keywords: ['bike', 'bicycle'] },
  { itemType: 'bookshelf', categoryHint: 'furniture', keywords: ['bookshelf', 'shelf', 'bookcase'] },
];

const MATERIAL_KEYWORDS = ['oak', 'wood', 'metal', 'glass', 'leather', 'wicker'];
const STYLE_KEYWORDS = ['dining', 'office', 'patio', 'vintage'];

export class HeuristicAnalyzer {
  async analyze(itemInput) {
    const notes = itemInput.notes ?? '';
    const normalizedNotes = notes.toLowerCase();
    const itemMatch = ITEM_PATTERNS.find(({ keywords }) =>
      keywords.some((keyword) => normalizedNotes.includes(keyword)),
    );

    if (!itemMatch) {
      return {
        itemType: 'unknown',
        categoryHint: 'general',
        titleHint: 'Unidentified item for review',
        condition: 'unknown',
        confidence: 0.4,
        attributes: {
          materials: extractKeywords(normalizedNotes, MATERIAL_KEYWORDS),
          styles: extractKeywords(normalizedNotes, STYLE_KEYWORDS),
        },
        warnings: ['Unable to confidently identify the item from the provided notes.'],
      };
    }

    const materials = extractKeywords(normalizedNotes, MATERIAL_KEYWORDS);
    const styles = extractKeywords(normalizedNotes, STYLE_KEYWORDS);
    const condition = inferCondition(normalizedNotes);
    const confidence = 0.9 + (styles.length > 0 ? 0.02 : 0);

    return {
      itemType: itemMatch.itemType,
      categoryHint: itemMatch.categoryHint,
      titleHint: buildTitle({ itemType: itemMatch.itemType, materials, styles }),
      condition,
      confidence: Math.min(confidence, 0.97),
      attributes: {
        materials,
        styles,
      },
      warnings: [],
    };
  }
}

function extractKeywords(text, keywords) {
  return keywords.filter((keyword) => text.includes(keyword));
}

function inferCondition(text) {
  if (text.includes('like new') || text.includes('excellent')) {
    return 'excellent';
  }

  if (
    text.includes('good') ||
    text.includes('light scratch') ||
    text.includes('light scratches') ||
    text.includes('minor wear')
  ) {
    return 'good';
  }

  if (text.includes('fair') || text.includes('worn')) {
    return 'fair';
  }

  if (text.includes('broken') || text.includes('damaged') || text.includes('poor')) {
    return 'poor';
  }

  return 'unknown';
}

function buildTitle({ itemType, materials, styles }) {
  const titleParts = [];

  if (materials.includes('oak')) {
    titleParts.push('Oak');
  } else if (materials.includes('wood')) {
    titleParts.push('Wood');
  } else if (materials.includes('metal')) {
    titleParts.push('Metal');
  } else if (materials.includes('glass')) {
    titleParts.push('Glass');
  } else if (materials.includes('leather')) {
    titleParts.push('Leather');
  }

  if (styles.includes('dining')) {
    titleParts.push('Dining');
  } else if (styles.includes('office')) {
    titleParts.push('Office');
  } else if (styles.includes('patio')) {
    titleParts.push('Patio');
  }

  titleParts.push(itemTypeToTitle(itemType));

  return titleParts.join(' ').replace(/\s+/g, ' ').trim();
}

function itemTypeToTitle(itemType) {
  switch (itemType) {
    case 'chair':
      return 'Chair';
    case 'table':
      return 'Table';
    case 'sofa':
      return 'Sofa';
    case 'dresser':
      return 'Dresser';
    case 'lamp':
      return 'Lamp';
    case 'bike':
      return 'Bike';
    case 'bookshelf':
      return 'Bookshelf';
    default:
      return 'Item';
  }
}
