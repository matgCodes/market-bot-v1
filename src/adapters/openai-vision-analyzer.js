import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import OpenAI from 'openai';

import { ValidationError } from '../domain/errors.js';

const DEFAULT_MODEL = 'gpt-4o';
const SUPPORTED_CONDITIONS = new Set(['excellent', 'good', 'fair', 'poor', 'unknown']);
const IMAGE_MIME_TYPES = new Map([
  ['.gif', 'image/gif'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);

const VISION_ANALYSIS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'itemType',
    'categoryHint',
    'titleHint',
    'condition',
    'confidence',
    'attributes',
    'warnings',
  ],
  properties: {
    itemType: { type: 'string' },
    categoryHint: { type: 'string' },
    titleHint: { type: 'string' },
    condition: {
      type: 'string',
      enum: ['excellent', 'good', 'fair', 'poor', 'unknown'],
    },
    confidence: {
      type: 'number',
      minimum: 0,
      maximum: 1,
    },
    attributes: {
      type: 'object',
      additionalProperties: false,
      required: ['materials', 'styles', 'colors', 'brand', 'model', 'notableFeatures'],
      properties: {
        materials: {
          type: 'array',
          items: { type: 'string' },
        },
        styles: {
          type: 'array',
          items: { type: 'string' },
        },
        colors: {
          type: 'array',
          items: { type: 'string' },
        },
        brand: {
          anyOf: [{ type: 'string' }, { type: 'null' }],
        },
        model: {
          anyOf: [{ type: 'string' }, { type: 'null' }],
        },
        notableFeatures: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
    },
  },
};

export class OpenAIVisionAnalyzer {
  constructor({
    apiKey,
    model = DEFAULT_MODEL,
    client,
    createClient = createDefaultClient,
    cwd = process.cwd(),
  } = {}) {
    this.apiKey = apiKey;
    this.model = model;
    this.client = client ?? null;
    this.createClient = createClient;
    this.cwd = cwd;
  }

  canAnalyze(itemInput) {
    const { compatiblePhotos } = splitCompatiblePhotos(itemInput?.photos ?? []);
    return compatiblePhotos.length > 0;
  }

  isConfigured() {
    return Boolean(this.client || this.apiKey);
  }

  async analyze(itemInput) {
    if (!this.isConfigured()) {
      throw new ValidationError('OPENAI_API_KEY is required to use the OpenAI vision analyzer.');
    }

    const { compatiblePhotos, skippedPhotoCount } = splitCompatiblePhotos(itemInput?.photos ?? []);

    if (compatiblePhotos.length === 0) {
      throw new ValidationError(
        'OpenAI vision analysis requires at least one HTTPS URL, data URL, local image path, or file ID photo source.',
      );
    }

    const imageInputs = await Promise.all(
      compatiblePhotos.map((photo) => mapPhotoToOpenAIInput(photo, { cwd: this.cwd })),
    );

    const response = await this.getClient().responses.create({
      model: this.model,
      input: [
        {
          role: 'system',
          content: [
            {
              type: 'input_text',
              text: [
                'Analyze marketplace listing photos and seller notes for a single used item.',
                'Return conservative structured item extraction only.',
                'Do not write listing prose or sales copy.',
                'Do not invent facts that are not visually supported or explicitly stated in the notes.',
                'If uncertain, lower confidence, use unknown-like values, and add warnings.',
              ].join(' '),
            },
          ],
        },
        {
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: buildUserPrompt(itemInput?.notes ?? ''),
            },
            ...imageInputs,
          ],
        },
      ],
      text: {
        format: {
          type: 'json_schema',
          name: 'marketplace_vision_analysis',
          strict: true,
          schema: VISION_ANALYSIS_SCHEMA,
        },
      },
    });

    const outputText = extractOutputText(response);

    if (!outputText) {
      throw new Error('OpenAI vision analyzer did not return structured output text.');
    }

    const parsed = JSON.parse(outputText);
    const normalized = normalizeAnalysis(parsed);

    if (skippedPhotoCount > 0) {
      normalized.warnings = [
        ...normalized.warnings,
        `Skipped ${skippedPhotoCount} unsupported photo reference${skippedPhotoCount === 1 ? '' : 's'}.`,
      ];
    }

    return normalized;
  }

  getClient() {
    if (!this.client) {
      this.client = this.createClient({
        apiKey: this.apiKey,
      });
    }

    return this.client;
  }
}

function splitCompatiblePhotos(photos) {
  const compatiblePhotos = [];
  let skippedPhotoCount = 0;

  for (const photo of photos) {
    if (isSupportedPhotoReference(photo)) {
      compatiblePhotos.push(photo);
    } else {
      skippedPhotoCount += 1;
    }
  }

  return {
    compatiblePhotos,
    skippedPhotoCount,
  };
}

async function mapPhotoToOpenAIInput(photo, { cwd }) {
  const normalizedPhoto = normalizePhotoReference(photo);

  if (normalizedPhoto?.fileId) {
    return {
      type: 'input_image',
      file_id: normalizedPhoto.fileId,
    };
  }

  const imageReference = normalizedPhoto?.dataUrl ?? normalizedPhoto?.url ?? normalizedPhoto?.path;

  if (typeof imageReference !== 'string') {
    throw new ValidationError('OpenAI vision analysis requires supported photo references.');
  }

  if (isRemoteImageUrl(imageReference) || isImageDataUrl(imageReference)) {
    return {
      type: 'input_image',
      image_url: imageReference,
    };
  }

  const localPath = resolveLocalPhotoPath(imageReference, cwd);
  const mimeType = lookupMimeType(localPath);

  if (!mimeType) {
    throw new ValidationError(`Unsupported local image file type for OpenAI vision analysis: ${localPath}`);
  }

  const fileBuffer = await fs.readFile(localPath);
  const dataUrl = `data:${mimeType};base64,${fileBuffer.toString('base64')}`;

  return {
    type: 'input_image',
    image_url: dataUrl,
  };
}

function isSupportedPhotoReference(photo) {
  const normalizedPhoto = normalizePhotoReference(photo);

  if (normalizedPhoto?.fileId) {
    return true;
  }

  const imageReference = normalizedPhoto?.dataUrl ?? normalizedPhoto?.url ?? normalizedPhoto?.path;

  if (typeof imageReference !== 'string' || imageReference.trim().length === 0) {
    return false;
  }

  if (isRemoteImageUrl(imageReference) || isImageDataUrl(imageReference)) {
    return true;
  }

  if (imageReference.startsWith('blob:') || imageReference.startsWith('blob://')) {
    return false;
  }

  return Boolean(lookupMimeType(imageReference));
}

function normalizePhotoReference(photo) {
  if (typeof photo === 'string') {
    return {
      url: photo,
    };
  }

  return photo;
}

function isRemoteImageUrl(imageUrl) {
  return imageUrl.startsWith('https://') || imageUrl.startsWith('http://');
}

function isImageDataUrl(imageUrl) {
  return imageUrl.startsWith('data:image/');
}

function resolveLocalPhotoPath(photoReference, cwd) {
  if (photoReference.startsWith('file://')) {
    return fileURLToPath(photoReference);
  }

  return path.isAbsolute(photoReference)
    ? photoReference
    : path.resolve(cwd, photoReference);
}

function lookupMimeType(photoReference) {
  const normalizedPath = photoReference.startsWith('file://')
    ? fileURLToPath(photoReference)
    : photoReference;
  const extension = path.extname(normalizedPath).toLowerCase();

  return IMAGE_MIME_TYPES.get(extension) ?? null;
}

function createDefaultClient({ apiKey }) {
  return new OpenAI({ apiKey });
}

function buildUserPrompt(notes) {
  const normalizedNotes = notes.trim().length > 0 ? notes.trim() : 'No seller notes provided.';
  return [
    'Seller notes:',
    normalizedNotes,
    '',
    'Return the item type, category hint, short title hint, overall condition, confidence, structured attributes, and warnings.',
    'Keep the output factual and conservative.',
  ].join('\n');
}

function extractOutputText(payload) {
  if (typeof payload?.output_text === 'string' && payload.output_text.trim().length > 0) {
    return payload.output_text;
  }

  const contentItems = payload?.output
    ?.flatMap((outputItem) => outputItem?.content ?? [])
    .filter(Boolean);

  const refusal = contentItems?.find((contentItem) => contentItem.type === 'refusal');
  if (refusal) {
    throw new Error('OpenAI vision analyzer refused to analyze the item input.');
  }

  const outputTextItem = contentItems?.find((contentItem) => contentItem.type === 'output_text');
  return outputTextItem?.text ?? null;
}

function normalizeAnalysis(parsed) {
  const confidence = Number.isFinite(parsed?.confidence)
    ? Math.max(0, Math.min(1, parsed.confidence))
    : 0.3;
  const condition = SUPPORTED_CONDITIONS.has(parsed?.condition) ? parsed.condition : 'unknown';

  return {
    itemType: normalizeString(parsed?.itemType, 'unknown'),
    categoryHint: normalizeString(parsed?.categoryHint, 'general'),
    titleHint: normalizeString(parsed?.titleHint, 'Unidentified item for review'),
    condition,
    confidence,
    attributes: {
      materials: normalizeStringArray(parsed?.attributes?.materials),
      styles: normalizeStringArray(parsed?.attributes?.styles),
      colors: normalizeStringArray(parsed?.attributes?.colors),
      brand: normalizeNullableString(parsed?.attributes?.brand),
      model: normalizeNullableString(parsed?.attributes?.model),
      notableFeatures: normalizeStringArray(parsed?.attributes?.notableFeatures),
    },
    warnings: normalizeStringArray(parsed?.warnings),
  };
}

function normalizeString(value, fallback) {
  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function normalizeNullableString(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeStringArray(values) {
  if (!Array.isArray(values)) {
    return [];
  }

  return values
    .filter((value) => typeof value === 'string')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}
