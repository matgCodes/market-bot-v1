import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

import { createSingleItemAppHandler } from '../src/app/create-single-item-app-server.js';

async function withApp(testFn) {
  const dataDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'market-botv1-app-'));
  const handler = createSingleItemAppHandler({
    dataDirectory,
    analyzerMode: 'heuristic',
  });

  try {
    await testFn({ dataDirectory, handler });
  } finally {
    // nothing to tear down; handler-only tests avoid flaky socket assertions in Node 24 sandbox
  }
}

function request(handler, {
  method = 'GET',
  pathname = '/',
  headers = {},
  body,
} = {}) {
  return new Promise((resolve, reject) => {
    const requestStream = Readable.from(body ? [body] : []);
    requestStream.method = method;
    requestStream.url = pathname;
    requestStream.headers = headers;

    const response = {
      statusCode: 200,
      headers: {},
      body: '',
      shouldKeepAlive: true,
      writeHead(statusCode, responseHeaders) {
        this.statusCode = statusCode;
        this.headers = {
          ...this.headers,
          ...responseHeaders,
        };
      },
      end(chunk = '') {
        this.body += String(chunk);
        resolve({
          status: this.statusCode,
          headers: this.headers,
          body: this.body,
        });
      },
    };

    Promise.resolve(handler(requestStream, response)).catch(reject);
  });
}

function createMultipartRequestBody(parts) {
  const boundary = `----market-botv1-${Date.now()}`;
  const buffers = [];

  for (const part of parts) {
    buffers.push(Buffer.from(`--${boundary}\r\n`, 'utf8'));

    if (part.filename) {
      buffers.push(Buffer.from(
        `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\n`,
        'utf8',
      ));
      buffers.push(Buffer.from(`Content-Type: ${part.contentType ?? 'application/octet-stream'}\r\n\r\n`, 'utf8'));
      buffers.push(Buffer.isBuffer(part.value) ? part.value : Buffer.from(String(part.value), 'utf8'));
      buffers.push(Buffer.from('\r\n', 'utf8'));
      continue;
    }

    buffers.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n\r\n`, 'utf8'));
    buffers.push(Buffer.from(String(part.value), 'utf8'));
    buffers.push(Buffer.from('\r\n', 'utf8'));
  }

  buffers.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));

  return {
    boundary,
    body: Buffer.concat(buffers),
  };
}

test('renders the create listing draft page', async () => {
  await withApp(async ({ handler }) => {
    const response = await request(handler);
    const html = response.body;

    assert.equal(response.status, 200);
    assert.match(html, /Create Listing Draft/);
    assert.match(html, /name="itemSummary"/);
    assert.match(html, /name="itemNotes"/);
    assert.match(html, /name="photoUpload"/);
    assert.match(html, /enctype="multipart\/form-data"/);
  });
});

test('creates a draft from an uploaded photo and redirects to the review page', async () => {
  await withApp(async ({ handler, dataDirectory }) => {
    const { boundary, body } = createMultipartRequestBody([
      { name: 'itemSummary', value: 'Oak dining chair' },
      { name: 'itemNotes', value: 'Solid oak dining chair in good condition.' },
      {
        name: 'photoUpload',
        filename: 'chair.jpg',
        contentType: 'image/jpeg',
        value: Buffer.from('fake-jpeg-binary'),
      },
    ]);

    const response = await request(handler, {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': String(body.length),
      },
      pathname: '/drafts',
      body,
    });

    assert.equal(response.status, 302);
    const location = response.headers.Location ?? response.headers.location;
    assert.match(location, /^\/review\?id=/);

    const id = new URL(location, 'http://localhost').searchParams.get('id');
    const saved = JSON.parse(await fs.readFile(path.join(dataDirectory, `${id}.json`), 'utf8'));

    assert.equal(saved.itemInput.photos.length, 1);
    assert.match(saved.itemInput.photos[0].path, /uploads\/.*\.jpg$/);
    await assert.doesNotReject(() => fs.access(saved.itemInput.photos[0].path));
  });
});

test('returns a validation error when draft creation is submitted without a photo', async () => {
  await withApp(async ({ handler }) => {
    const { boundary, body } = createMultipartRequestBody([
      { name: 'itemSummary', value: 'Oak dining chair' },
      { name: 'itemNotes', value: 'Solid oak dining chair in good condition.' },
    ]);

    const response = await request(handler, {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': String(body.length),
      },
      pathname: '/drafts',
      body,
    });

    assert.equal(response.status, 400);
    assert.match(response.body, /At least one photo is required/);
  });
});

test('review page shows extracted facts and editable draft fields', async () => {
  await withApp(async ({ handler, dataDirectory }) => {
    await fs.writeFile(
      path.join(dataDirectory, 'listing-123.json'),
      JSON.stringify({
        id: 'listing-123',
        createdAt: '2026-04-08T00:00:00.000Z',
        updatedAt: '2026-04-08T00:00:00.000Z',
        status: 'drafted',
        itemInput: {
          photos: [{ url: 'blob://chair-photo' }],
          notes: 'Solid oak dining chair in good condition.',
        },
        draft: {
          title: 'Oak Dining Chair',
          description: 'Solid oak dining chair in good condition.',
          category: 'furniture',
          price: 80,
          warnings: ['Needs review'],
          needsReview: true,
          analysis: undefined,
        },
        analysis: {
          itemType: 'chair',
          condition: 'good',
          confidence: 0.92,
          attributes: {
            materials: ['oak'],
            styles: ['dining'],
          },
        },
        priceSuggestion: {
          suggestedPrice: 80,
          priceRange: [68, 92],
          confidence: 0.82,
        },
        events: [],
      }, null, 2),
    );

    const response = await request(handler, {
      pathname: '/review?id=listing-123',
    });
    const html = response.body;

    assert.equal(response.status, 200);
    assert.match(html, /Review Draft/);
    assert.match(html, /Oak Dining Chair/);
    assert.match(html, /0\.92/);
    assert.match(html, /name="title"/);
    assert.match(html, /name="description"/);
    assert.match(html, /name="price"/);
    assert.match(html, /Approve Draft/);
  });
});

test('save from the review page persists edits and redirects to result', async () => {
  await withApp(async ({ handler, dataDirectory }) => {
    await fs.writeFile(
      path.join(dataDirectory, 'listing-123.json'),
      JSON.stringify({
        id: 'listing-123',
        createdAt: '2026-04-08T00:00:00.000Z',
        updatedAt: '2026-04-08T00:00:00.000Z',
        status: 'drafted',
        itemInput: {
          photos: [{ url: 'blob://chair-photo' }],
          notes: 'Solid oak dining chair in good condition.',
        },
        draft: {
          title: 'Oak Dining Chair',
          description: 'Solid oak dining chair in good condition.',
          category: 'furniture',
          price: 80,
          warnings: ['Needs review'],
          needsReview: true,
        },
        analysis: {
          itemType: 'chair',
          condition: 'good',
          confidence: 0.92,
          attributes: {
            materials: ['oak'],
            styles: ['dining'],
          },
          warnings: [],
        },
        priceSuggestion: {
          suggestedPrice: 80,
          priceRange: [68, 92],
          confidence: 0.82,
          warnings: [],
        },
        events: [],
      }, null, 2),
    );

    const body = new URLSearchParams({
      id: 'listing-123',
      draftAction: 'save',
      title: 'Refinished Oak Dining Chair',
      description: 'Refinished oak dining chair in good condition.',
      category: 'furniture',
      price: '95',
      warnings: 'Updated after review\nPickup only',
    }).toString();

    const response = await request(handler, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': String(body.length),
      },
      pathname: '/review',
      body,
    });

    assert.equal(response.status, 302);
    assert.equal(response.headers.Location ?? response.headers.location, '/result?id=listing-123');

    const saved = JSON.parse(await fs.readFile(path.join(dataDirectory, 'listing-123.json'), 'utf8'));
    assert.equal(saved.draft.title, 'Refinished Oak Dining Chair');
    assert.equal(saved.draft.price, 95);
    assert.equal(saved.events.at(-1).type, 'draft.saved');
  });
});

test('approve from review and submitted from result move the listing through the single-item flow', async () => {
  await withApp(async ({ handler, dataDirectory }) => {
    const { boundary, body } = createMultipartRequestBody([
      { name: 'itemSummary', value: 'Oak dining chair' },
      { name: 'itemNotes', value: 'Solid oak dining chair in good condition.' },
      {
        name: 'photoUpload',
        filename: 'chair.jpg',
        contentType: 'image/jpeg',
        value: Buffer.from('fake-jpeg-binary'),
      },
    ]);

    const createResponse = await request(handler, {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': String(body.length),
      },
      pathname: '/drafts',
      body,
    });

    const reviewLocation = createResponse.headers.Location ?? createResponse.headers.location;
    const id = new URL(reviewLocation, 'http://localhost').searchParams.get('id');

    const approveBody = new URLSearchParams({
      id,
      draftAction: 'approve',
      title: 'Oak Dining Chair',
      description: 'Solid oak dining chair in good condition.',
      category: 'furniture',
      price: '80',
      warnings: '',
      approvalNotes: 'Looks ready',
    }).toString();

    const approveResponse = await request(handler, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': String(approveBody.length),
      },
      pathname: '/review',
      body: approveBody,
    });

    assert.equal(approveResponse.status, 302);
    assert.equal(approveResponse.headers.Location ?? approveResponse.headers.location, `/result?id=${id}`);

    const resultPage = await request(handler, {
      pathname: `/result?id=${id}`,
    });
    const resultHtml = resultPage.body;
    assert.match(resultHtml, /ready_for_submission/);
    assert.match(resultHtml, /Mark Submitted/);

    const markSubmittedBody = new URLSearchParams({
      id,
      resultAction: 'mark-submitted',
      externalId: 'ext-123',
      confirmationChannel: 'email',
    }).toString();

    const markSubmittedResponse = await request(handler, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': String(markSubmittedBody.length),
      },
      pathname: '/result',
      body: markSubmittedBody,
    });

    assert.equal(markSubmittedResponse.status, 302);
    assert.equal(markSubmittedResponse.headers.Location ?? markSubmittedResponse.headers.location, `/result?id=${id}`);

    const saved = JSON.parse(await fs.readFile(path.join(dataDirectory, `${id}.json`), 'utf8'));
    assert.equal(saved.status, 'submitted_pending_confirmation');
    assert.equal(saved.submission.externalId, 'ext-123');
  });
});
