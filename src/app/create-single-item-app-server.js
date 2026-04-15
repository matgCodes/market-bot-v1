import http from 'node:http';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import { buildConfiguredDraftPipeline } from '../factories/build-configured-draft-pipeline.js';
import { FileListingRepository } from '../repositories/file-listing-repository.js';
import { ApproveDraftUseCase } from '../use-cases/approve-draft-use-case.js';
import { CreateAndSaveListingDraftUseCase } from '../use-cases/create-and-save-listing-draft-use-case.js';
import { GetListingByIdUseCase } from '../use-cases/get-listing-by-id-use-case.js';
import { MarkConfirmationReceivedUseCase } from '../use-cases/mark-confirmation-received-use-case.js';
import { MarkPublishedUseCase } from '../use-cases/mark-published-use-case.js';
import { MarkSubmittedUseCase } from '../use-cases/mark-submitted-use-case.js';
import { RejectDraftUseCase } from '../use-cases/reject-draft-use-case.js';
import { UpdateListingDraftUseCase } from '../use-cases/update-listing-draft-use-case.js';

const EDITABLE_STATUSES = new Set(['drafted', 'ready_for_submission', 'rejected']);
const IMAGE_EXTENSION_BY_CONTENT_TYPE = new Map([
  ['image/gif', '.gif'],
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

export function createSingleItemAppServer({
  dataDirectory = path.resolve(process.cwd(), 'data', 'listings'),
  analyzerMode = process.env.APP_LISTING_ANALYZER_MODE ?? 'heuristic',
} = {}) {
  return http.createServer(createSingleItemAppHandler({
    dataDirectory,
    analyzerMode,
  }));
}

export function createSingleItemAppHandler({
  dataDirectory = path.resolve(process.cwd(), 'data', 'listings'),
  analyzerMode = process.env.APP_LISTING_ANALYZER_MODE ?? 'heuristic',
} = {}) {
  const repository = new FileListingRepository({ dataDirectory });
  const draftCreator = buildConfiguredDraftPipeline({ analyzerMode });
  const services = {
    createAndSaveDraft: new CreateAndSaveListingDraftUseCase({
      draftCreator,
      listingRepository: repository,
    }),
    getListingById: new GetListingByIdUseCase({
      listingRepository: repository,
    }),
    updateDraft: new UpdateListingDraftUseCase({
      listingRepository: repository,
    }),
    approveDraft: new ApproveDraftUseCase({
      listingRepository: repository,
    }),
    rejectDraft: new RejectDraftUseCase({
      listingRepository: repository,
    }),
    markSubmitted: new MarkSubmittedUseCase({
      listingRepository: repository,
    }),
    markConfirmationReceived: new MarkConfirmationReceivedUseCase({
      listingRepository: repository,
    }),
    markPublished: new MarkPublishedUseCase({
      listingRepository: repository,
    }),
  };

  return async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');

      if (request.method === 'GET' && url.pathname === '/') {
        return renderHtml(response, renderCreatePage(), 200);
      }

      if (request.method === 'POST' && url.pathname === '/drafts') {
        const form = await parseForm(request);
        const record = await services.createAndSaveDraft.execute(await buildItemInput(form, {
          uploadDirectory: path.join(dataDirectory, 'uploads'),
        }));
        return redirect(response, `/review?id=${encodeURIComponent(record.id)}`);
      }

      if (request.method === 'GET' && url.pathname === '/review') {
        const record = await services.getListingById.execute({
          id: url.searchParams.get('id') ?? '',
        });
        return renderHtml(response, renderReviewPage(record), 200);
      }

      if (request.method === 'POST' && url.pathname === '/review') {
        const form = await parseForm(request);
        const updatedRecord = await services.updateDraft.execute({
          id: form.get('id') ?? '',
          draftEdits: {
            title: form.get('title'),
            description: form.get('description'),
            category: form.get('category'),
            price: form.get('price'),
            warnings: form.get('warnings'),
          },
        });

        const draftAction = form.get('draftAction');
        let finalRecord = updatedRecord;

        if (draftAction === 'approve') {
          finalRecord = await services.approveDraft.execute({
            id: updatedRecord.id,
            approvalNotes: form.get('approvalNotes') ?? '',
          });
        } else if (draftAction === 'reject') {
          finalRecord = await services.rejectDraft.execute({
            id: updatedRecord.id,
            rejectionReason: form.get('rejectionReason') ?? '',
          });
        }

        return redirect(response, `/result?id=${encodeURIComponent(finalRecord.id)}`);
      }

      if (request.method === 'GET' && url.pathname === '/result') {
        const record = await services.getListingById.execute({
          id: url.searchParams.get('id') ?? '',
        });
        return renderHtml(response, renderResultPage(record), 200);
      }

      if (request.method === 'POST' && url.pathname === '/result') {
        const form = await parseForm(request);
        const action = form.get('resultAction');
        const id = form.get('id') ?? '';

        if (action === 'mark-submitted') {
          await services.markSubmitted.execute({
            id,
            externalId: form.get('externalId') ?? '',
            confirmationChannel: form.get('confirmationChannel') ?? '',
          });
        } else if (action === 'mark-confirmation-received') {
          await services.markConfirmationReceived.execute({
            id,
            confirmationSource: form.get('confirmationSource') ?? '',
          });
        } else if (action === 'mark-published') {
          await services.markPublished.execute({
            id,
            listingUrl: form.get('listingUrl') ?? '',
          });
        }

        return redirect(response, `/result?id=${encodeURIComponent(id)}`);
      }

      renderHtml(response, renderNotFoundPage(), 404);
    } catch (error) {
      const statusCode = error.name === 'ValidationError' ? 400 : 500;
      renderHtml(response, renderErrorPage(error), statusCode);
    }
  };
}

async function parseForm(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }

  const body = Buffer.concat(chunks);
  const contentType = request.headers?.['content-type'] ?? request.headers?.['Content-Type'] ?? '';

  if (contentType.startsWith('multipart/form-data')) {
    return parseMultipartForm(body, contentType);
  }

  return createParsedForm({
    fields: new Map(new URLSearchParams(body.toString('utf8')).entries()),
  });
}

async function buildItemInput(form, { uploadDirectory }) {
  const itemSummary = normalizeText(form.get('itemSummary'));
  const itemNotes = normalizeText(form.get('itemNotes'));
  const uploadedPhoto = form.getFile('photoUpload');
  const photoReference = normalizeText(form.get('photoReference'));

  const photos = [];

  if (uploadedPhoto) {
    photos.push(await saveUploadedPhoto(uploadedPhoto, { uploadDirectory }));
  } else if (photoReference) {
    photos.push({
      url: photoReference,
    });
  }

  return {
    summary: itemSummary,
    notes: [itemSummary, itemNotes].filter(Boolean).join('. '),
    photos,
  };
}

function renderCreatePage() {
  return renderDocument({
    title: 'Create Listing Draft',
    eyebrow: 'Single Item Flow',
    body: `
      <section class="panel hero">
        <div>
          <p class="kicker">Create Listing Draft</p>
          <h1>Start one item, finish one item.</h1>
          <p class="lede">This flow is optimized for a single listing from first notes through review and lifecycle updates.</p>
        </div>
      </section>

      <section class="panel">
        <form method="post" action="/drafts" enctype="multipart/form-data" class="stack">
          <label class="field">
            <span>Simple Item Input</span>
            <input type="text" name="itemSummary" placeholder="Oak dining chair" required />
          </label>

          <label class="field">
            <span>Item Notes</span>
            <textarea name="itemNotes" rows="6" placeholder="Condition, pickup details, defects, dimensions, brand clues..."></textarea>
          </label>

          <label class="field">
            <span>Item Photo</span>
            <input type="file" name="photoUpload" accept="image/*" required />
          </label>

          <p class="field-hint">Upload one clear photo to start. The analyzer will read the saved local image directly.</p>

          <button type="submit" class="primary">Create Draft</button>
        </form>
      </section>
    `,
  });
}

function renderReviewPage(record) {
  const draft = record.draft ?? {};
  const analysis = draft.analysis ?? record.analysis ?? {};
  const priceSuggestion = draft.priceSuggestion ?? record.priceSuggestion ?? {};
  const warnings = Array.isArray(draft.warnings) ? draft.warnings.join('\n') : '';
  const canEdit = EDITABLE_STATUSES.has(record.status);

  return renderDocument({
    title: 'Review Draft',
    eyebrow: 'Review Draft',
    body: `
      <section class="panel hero split">
        <div>
          <p class="kicker">Review Draft</p>
          <h1>${escapeHtml(draft.title ?? 'Untitled Draft')}</h1>
          <p class="lede">Check the extracted facts, tune the listing copy, and decide whether to save, approve, or reject.</p>
        </div>
        <div class="stat-card">
          <div><span class="label">Listing ID</span><strong>${escapeHtml(record.id)}</strong></div>
          <div><span class="label">Status</span><strong>${escapeHtml(record.status)}</strong></div>
          <div><span class="label">Confidence</span><strong>${escapeHtml(formatConfidence(analysis.confidence))}</strong></div>
        </div>
      </section>

      <section class="grid">
        <article class="panel">
          <h2>Extracted Facts</h2>
          <dl class="facts">
            <div><dt>Item Type</dt><dd>${escapeHtml(analysis.itemType ?? 'unknown')}</dd></div>
            <div><dt>Condition</dt><dd>${escapeHtml(analysis.condition ?? 'unknown')}</dd></div>
            <div><dt>Category Hint</dt><dd>${escapeHtml(analysis.categoryHint ?? draft.category ?? 'general')}</dd></div>
            <div><dt>Title Hint</dt><dd>${escapeHtml(analysis.titleHint ?? draft.title ?? 'Untitled')}</dd></div>
            <div><dt>Price Suggestion</dt><dd>${escapeHtml(formatPriceSuggestion(priceSuggestion))}</dd></div>
            <div><dt>Attributes</dt><dd>${escapeHtml(formatAttributes(analysis.attributes))}</dd></div>
          </dl>
        </article>

        <article class="panel">
          <h2>Editable Draft</h2>
          <form method="post" action="/review" class="stack">
            <input type="hidden" name="id" value="${escapeAttribute(record.id)}" />

            <label class="field">
              <span>Title</span>
              <input type="text" name="title" value="${escapeAttribute(draft.title ?? '')}" ${canEdit ? '' : 'disabled'} required />
            </label>

            <label class="field">
              <span>Description</span>
              <textarea name="description" rows="8" ${canEdit ? '' : 'disabled'}>${escapeHtml(draft.description ?? '')}</textarea>
            </label>

            <label class="field">
              <span>Category</span>
              <input type="text" name="category" value="${escapeAttribute(draft.category ?? '')}" ${canEdit ? '' : 'disabled'} required />
            </label>

            <label class="field">
              <span>Price</span>
              <input type="number" min="1" step="0.01" name="price" value="${escapeAttribute(String(draft.price ?? ''))}" ${canEdit ? '' : 'disabled'} required />
            </label>

            <label class="field">
              <span>Warnings</span>
              <textarea name="warnings" rows="4" ${canEdit ? '' : 'disabled'}>${escapeHtml(warnings)}</textarea>
            </label>

            <label class="field">
              <span>Approval Notes</span>
              <input type="text" name="approvalNotes" placeholder="Optional approval note" ${canEdit ? '' : 'disabled'} />
            </label>

            <label class="field">
              <span>Rejection Reason</span>
              <input type="text" name="rejectionReason" placeholder="Required only for reject" ${canEdit ? '' : 'disabled'} />
            </label>

            <div class="actions">
              <button type="submit" name="draftAction" value="save" ${canEdit ? '' : 'disabled'}>Save Draft</button>
              <button type="submit" name="draftAction" value="approve" class="primary" ${canEdit ? '' : 'disabled'}>Approve Draft</button>
              <button type="submit" name="draftAction" value="reject" class="danger" ${canEdit ? '' : 'disabled'}>Reject Draft</button>
            </div>
          </form>
        </article>
      </section>

      <section class="panel">
        <a href="/result?id=${encodeURIComponent(record.id)}" class="inline-link">Skip to Draft Result</a>
      </section>
    `,
  });
}

function renderResultPage(record) {
  const draft = record.draft ?? {};
  const events = Array.isArray(record.events) ? record.events : [];
  const lifecyclePanel = renderLifecyclePanel(record);

  return renderDocument({
    title: 'Draft Result',
    eyebrow: 'Draft Result',
    body: `
      <section class="panel hero split">
        <div>
          <p class="kicker">Draft Result</p>
          <h1>${escapeHtml(draft.title ?? 'Untitled Draft')}</h1>
          <p class="lede">Saved record details, lifecycle status, and the next single-item action.</p>
        </div>
        <div class="stat-card">
          <div><span class="label">ID</span><strong>${escapeHtml(record.id)}</strong></div>
          <div><span class="label">Status</span><strong>${escapeHtml(record.status)}</strong></div>
          <div><span class="label">Created</span><strong>${escapeHtml(record.createdAt)}</strong></div>
          <div><span class="label">Updated</span><strong>${escapeHtml(record.updatedAt)}</strong></div>
        </div>
      </section>

      <section class="grid">
        <article class="panel">
          <h2>Saved Record</h2>
          <dl class="facts">
            <div><dt>Category</dt><dd>${escapeHtml(draft.category ?? 'general')}</dd></div>
            <div><dt>Price</dt><dd>${escapeHtml(formatCurrency(draft.price))}</dd></div>
            <div><dt>Needs Review</dt><dd>${escapeHtml(String(Boolean(draft.needsReview)))}</dd></div>
            <div><dt>Description</dt><dd>${escapeHtml(draft.description ?? '')}</dd></div>
          </dl>
          ${EDITABLE_STATUSES.has(record.status) ? `<p><a href="/review?id=${encodeURIComponent(record.id)}" class="inline-link">Back to Review Draft</a></p>` : ''}
        </article>

        <article class="panel">
          <h2>Lifecycle Actions</h2>
          ${lifecyclePanel}
        </article>
      </section>

      <section class="panel">
        <h2>Audit Trail</h2>
        <ol class="timeline">
          ${events.map((event) => `
            <li>
              <strong>${escapeHtml(event.type)}</strong>
              <span>${escapeHtml(event.at)}</span>
              <p>${escapeHtml(`${event.fromStatus ?? 'none'} -> ${event.toStatus ?? 'none'}`)}</p>
              <pre>${escapeHtml(JSON.stringify(event.metadata ?? {}, null, 2))}</pre>
            </li>
          `).join('')}
        </ol>
      </section>
    `,
  });
}

function renderLifecyclePanel(record) {
  switch (record.status) {
    case 'ready_for_submission':
      return `
        <form method="post" action="/result" class="stack">
          <input type="hidden" name="id" value="${escapeAttribute(record.id)}" />
          <input type="hidden" name="resultAction" value="mark-submitted" />
          <label class="field">
            <span>External ID</span>
            <input type="text" name="externalId" placeholder="ext-123" />
          </label>
          <label class="field">
            <span>Confirmation Channel</span>
            <input type="text" name="confirmationChannel" value="email" />
          </label>
          <button type="submit" class="primary">Mark Submitted</button>
        </form>
      `;
    case 'submitted_pending_confirmation':
      return `
        <form method="post" action="/result" class="stack">
          <input type="hidden" name="id" value="${escapeAttribute(record.id)}" />
          <input type="hidden" name="resultAction" value="mark-confirmation-received" />
          <label class="field">
            <span>Confirmation Source</span>
            <input type="text" name="confirmationSource" value="email-link" />
          </label>
          <button type="submit" class="primary">Mark Confirmation Received</button>
        </form>
      `;
    case 'confirmation_received':
      return `
        <form method="post" action="/result" class="stack">
          <input type="hidden" name="id" value="${escapeAttribute(record.id)}" />
          <input type="hidden" name="resultAction" value="mark-published" />
          <label class="field">
            <span>Listing URL</span>
            <input type="url" name="listingUrl" placeholder="https://example.com/listing/123" />
          </label>
          <button type="submit" class="primary">Mark Published</button>
        </form>
      `;
    default:
      return `<p class="muted">No lifecycle action is needed from this page right now.</p>`;
  }
}

function renderNotFoundPage() {
  return renderDocument({
    title: 'Not Found',
    eyebrow: 'Not Found',
    body: `
      <section class="panel hero">
        <div>
          <p class="kicker">Not Found</p>
          <h1>This single-item page does not exist.</h1>
          <p class="lede">Head back to the start of the listing flow.</p>
          <a href="/" class="inline-link">Create a Listing Draft</a>
        </div>
      </section>
    `,
  });
}

function renderErrorPage(error) {
  return renderDocument({
    title: 'Error',
    eyebrow: 'Something Went Wrong',
    body: `
      <section class="panel hero">
        <div>
          <p class="kicker">Something Went Wrong</p>
          <h1>${escapeHtml(error.message || 'Unexpected error')}</h1>
          <p class="lede">The single-item flow hit a problem. You can go back and try again.</p>
          <a href="/" class="inline-link">Return to Create Listing Draft</a>
        </div>
      </section>
    `,
  });
}

function renderDocument({ title, eyebrow, body }) {
  return `<!DOCTYPE html>
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${escapeHtml(title)}</title>
      <style>
        :root {
          --bg: #f3ece0;
          --panel: #fffaf1;
          --ink: #24311f;
          --muted: #586454;
          --accent: #ba5d2a;
          --accent-soft: #f4c59c;
          --danger: #8d2d17;
          --line: #d8ccb9;
          --shadow: 0 24px 60px rgba(77, 54, 26, 0.12);
        }
        * { box-sizing: border-box; }
        body {
          margin: 0;
          font-family: "Avenir Next", "Segoe UI", sans-serif;
          background:
            radial-gradient(circle at top left, rgba(186, 93, 42, 0.16), transparent 30%),
            linear-gradient(180deg, #faf4ea 0%, var(--bg) 100%);
          color: var(--ink);
        }
        main {
          max-width: 1100px;
          margin: 0 auto;
          padding: 40px 20px 72px;
        }
        h1, h2 {
          font-family: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Georgia, serif;
          margin: 0 0 12px;
          line-height: 1.1;
        }
        h1 { font-size: clamp(2rem, 5vw, 3.6rem); }
        h2 { font-size: 1.45rem; }
        p { margin: 0; }
        .panel {
          background: rgba(255, 250, 241, 0.96);
          border: 1px solid var(--line);
          border-radius: 24px;
          box-shadow: var(--shadow);
          padding: 24px;
        }
        .hero {
          margin-bottom: 24px;
          background:
            linear-gradient(135deg, rgba(186, 93, 42, 0.14), rgba(255, 250, 241, 0.95)),
            var(--panel);
        }
        .split {
          display: grid;
          gap: 20px;
          grid-template-columns: 2fr 1fr;
        }
        .grid {
          display: grid;
          gap: 24px;
          grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
          margin-bottom: 24px;
        }
        .stack {
          display: grid;
          gap: 16px;
        }
        .field {
          display: grid;
          gap: 8px;
        }
        .field-hint {
          color: var(--muted);
          font-size: 0.95rem;
          margin-top: -4px;
        }
        .field span, .label, .kicker {
          text-transform: uppercase;
          letter-spacing: 0.08em;
          font-size: 0.74rem;
          color: var(--muted);
          font-weight: 700;
        }
        .lede {
          color: var(--muted);
          max-width: 62ch;
          line-height: 1.5;
        }
        input, textarea, button {
          font: inherit;
        }
        input, textarea {
          width: 100%;
          border: 1px solid var(--line);
          border-radius: 16px;
          padding: 14px 16px;
          background: #fffdf8;
          color: var(--ink);
        }
        textarea {
          resize: vertical;
          min-height: 120px;
        }
        button, .inline-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border-radius: 999px;
          border: 1px solid var(--ink);
          padding: 12px 18px;
          text-decoration: none;
          color: var(--ink);
          background: transparent;
          font-weight: 700;
        }
        button.primary {
          background: var(--ink);
          color: #fff8f0;
        }
        button.danger {
          border-color: var(--danger);
          color: var(--danger);
        }
        .actions {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
        }
        .facts {
          display: grid;
          gap: 12px;
          margin: 0;
        }
        .facts div {
          border-top: 1px solid var(--line);
          padding-top: 12px;
        }
        .facts dt {
          font-weight: 700;
          margin-bottom: 4px;
        }
        .facts dd {
          margin: 0;
          color: var(--muted);
          line-height: 1.45;
        }
        .stat-card {
          display: grid;
          gap: 12px;
          padding: 20px;
          border-radius: 20px;
          background: rgba(36, 49, 31, 0.06);
          border: 1px solid rgba(36, 49, 31, 0.08);
        }
        .stat-card strong {
          display: block;
          margin-top: 6px;
          font-size: 1.05rem;
        }
        .timeline {
          display: grid;
          gap: 16px;
          padding-left: 20px;
        }
        .timeline li {
          padding-left: 8px;
        }
        .timeline span, .muted {
          color: var(--muted);
        }
        pre {
          white-space: pre-wrap;
          background: #f7f0e5;
          border-radius: 14px;
          padding: 12px;
          margin: 10px 0 0;
          color: #3f3428;
          font-size: 0.9rem;
        }
        @media (max-width: 760px) {
          main { padding: 24px 14px 48px; }
          .split { grid-template-columns: 1fr; }
          .actions { flex-direction: column; }
          button, .inline-link { width: 100%; }
        }
      </style>
    </head>
    <body>
      <main aria-label="${escapeAttribute(eyebrow)}">${body}</main>
    </body>
  </html>`;
}

function createParsedForm({ fields = new Map(), files = new Map() } = {}) {
  return {
    get(name) {
      return fields.get(name) ?? null;
    },
    getFile(name) {
      return files.get(name) ?? null;
    },
  };
}

function parseMultipartForm(body, contentType) {
  const boundary = extractMultipartBoundary(contentType);
  if (!boundary) {
    throw new Error('Multipart form is missing a boundary.');
  }

  const fields = new Map();
  const files = new Map();
  const boundaryToken = `--${boundary}`;
  const raw = body.toString('latin1');
  const parts = raw.split(boundaryToken).slice(1, -1);

  for (const part of parts) {
    const normalizedPart = trimMultipartPart(part);
    if (!normalizedPart) {
      continue;
    }

    const headerSeparatorIndex = normalizedPart.indexOf('\r\n\r\n');
    if (headerSeparatorIndex === -1) {
      continue;
    }

    const headerText = normalizedPart.slice(0, headerSeparatorIndex);
    const contentText = normalizedPart.slice(headerSeparatorIndex + 4);
    const headers = parseMultipartHeaders(headerText);
    const disposition = parseContentDisposition(headers.get('content-disposition'));

    if (!disposition?.name) {
      continue;
    }

    if (disposition.filename) {
      const fileBuffer = Buffer.from(contentText, 'latin1');

      if (fileBuffer.length === 0 || disposition.filename.trim().length === 0) {
        continue;
      }

      files.set(disposition.name, {
        filename: disposition.filename,
        contentType: headers.get('content-type') ?? 'application/octet-stream',
        buffer: fileBuffer,
      });
      continue;
    }

    fields.set(disposition.name, contentText);
  }

  return createParsedForm({ fields, files });
}

function extractMultipartBoundary(contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  return match?.[1] ?? match?.[2] ?? null;
}

function trimMultipartPart(part) {
  let trimmed = part;

  if (trimmed.startsWith('\r\n')) {
    trimmed = trimmed.slice(2);
  }

  if (trimmed.endsWith('\r\n')) {
    trimmed = trimmed.slice(0, -2);
  }

  if (trimmed.endsWith('--')) {
    trimmed = trimmed.slice(0, -2);
  }

  return trimmed;
}

function parseMultipartHeaders(headerText) {
  const headers = new Map();

  for (const line of headerText.split('\r\n')) {
    const separatorIndex = line.indexOf(':');
    if (separatorIndex === -1) {
      continue;
    }

    const name = line.slice(0, separatorIndex).trim().toLowerCase();
    const value = line.slice(separatorIndex + 1).trim();
    headers.set(name, value);
  }

  return headers;
}

function parseContentDisposition(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const nameMatch = /name="([^"]+)"/i.exec(value);
  const filenameMatch = /filename="([^"]*)"/i.exec(value);

  return {
    name: nameMatch?.[1] ?? null,
    filename: filenameMatch?.[1] ?? null,
  };
}

async function saveUploadedPhoto(uploadedPhoto, { uploadDirectory }) {
  await fs.mkdir(uploadDirectory, { recursive: true });

  const originalExtension = path.extname(uploadedPhoto.filename).toLowerCase();
  const inferredExtension = IMAGE_EXTENSION_BY_CONTENT_TYPE.get(uploadedPhoto.contentType);
  const extension = originalExtension || inferredExtension || '.jpg';
  const safeBaseName = slugifyFilename(path.basename(uploadedPhoto.filename, originalExtension || extension));
  const savedFilename = `${safeBaseName || 'item-photo'}-${randomUUID()}${extension}`;
  const savedPath = path.join(uploadDirectory, savedFilename);

  await fs.writeFile(savedPath, uploadedPhoto.buffer);

  return {
    path: savedPath,
    filename: uploadedPhoto.filename,
    contentType: uploadedPhoto.contentType,
  };
}

function slugifyFilename(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function renderHtml(response, html, statusCode) {
  response.shouldKeepAlive = false;
  response.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    Connection: 'close',
  });
  response.end(html);
}

function redirect(response, location) {
  response.shouldKeepAlive = false;
  response.writeHead(302, {
    Location: location,
    Connection: 'close',
  });
  response.end();
}

function normalizeText(value) {
  if (typeof value !== 'string') {
    return '';
  }

  return value.trim();
}

function formatConfidence(value) {
  if (typeof value !== 'number') {
    return 'unknown';
  }

  return value.toFixed(2);
}

function formatPriceSuggestion(priceSuggestion) {
  if (!priceSuggestion || typeof priceSuggestion !== 'object') {
    return 'No suggestion available';
  }

  const suggestedPrice = formatCurrency(priceSuggestion.suggestedPrice);
  const range = Array.isArray(priceSuggestion.priceRange)
    ? `${formatCurrency(priceSuggestion.priceRange[0])} - ${formatCurrency(priceSuggestion.priceRange[1])}`
    : 'no range';
  return `${suggestedPrice} (${range})`;
}

function formatCurrency(value) {
  if (typeof value !== 'number') {
    return 'n/a';
  }

  return `$${value}`;
}

function formatAttributes(attributes) {
  if (!attributes || typeof attributes !== 'object') {
    return 'None';
  }

  const pairs = Object.entries(attributes)
    .map(([key, value]) => {
      if (Array.isArray(value)) {
        return value.length > 0 ? `${key}: ${value.join(', ')}` : null;
      }

      return value ? `${key}: ${value}` : null;
    })
    .filter(Boolean);

  return pairs.length > 0 ? pairs.join(' | ') : 'None';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll('`', '&#96;');
}
