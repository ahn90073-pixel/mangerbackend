import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.js';
import { getProductImage, storeProductImage } from '../src/lib/productImages.js';

function mockKv() {
  const entries = new Map();
  return {
    entries,
    async put(key, value, options) {
      entries.set(key, { value: value.slice(0), metadata: options.metadata, expirationTtl: options.expirationTtl });
    },
    async getWithMetadata(key) {
      const entry = entries.get(key);
      return entry ? { value: entry.value.slice(0), metadata: entry.metadata } : { value: null, metadata: null };
    },
  };
}

const imageData = `data:image/png;base64,${btoa('product-image-binary')}`;

test('stores a product image in KV and returns a token-protected HTTPS URL', async () => {
  const kv = mockKv();
  const stored = await storeProductImage({ NOTIFICATION_IMAGES: kv }, imageData, 'shoe.png', 'https://admin.example');
  const parsed = new URL(stored.url);
  const parts = parsed.pathname.split('/');
  const id = parts.at(-2);
  const token = parts.at(-1);
  const entry = kv.entries.get(`product-image:${id}`);

  assert.equal(parsed.protocol, 'https:');
  assert.equal(id, stored.id);
  assert.match(id, /^[0-9a-f-]{36}$/i);
  assert.match(token, /^[A-Za-z0-9_-]{40,50}$/);
  assert.equal(entry.metadata.contentType, 'image/png');
  assert.equal(entry.expirationTtl, 180 * 24 * 60 * 60);
  assert.equal(JSON.stringify(entry.metadata).includes(token), false);
});

test('serves the stored product image only when the URL token matches', async () => {
  const kv = mockKv();
  const stored = await storeProductImage({ NOTIFICATION_IMAGES: kv }, imageData, 'shoe.png', 'https://admin.example');
  const parts = new URL(stored.url).pathname.split('/');
  const id = parts.at(-2);
  const token = parts.at(-1);
  const response = await getProductImage({ NOTIFICATION_IMAGES: kv }, id, token);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(await response.text(), 'product-image-binary');
  assert.equal(await getProductImage({ NOTIFICATION_IMAGES: kv }, id, `${token.slice(0, -1)}x`), null);
});

test('rejects invalid or oversized product image data and missing KV configuration', async () => {
  const kv = mockKv();
  assert.equal(await storeProductImage({ NOTIFICATION_IMAGES: kv }, 'not-an-image', 'bad', 'https://admin.example'), null);
  assert.equal(await storeProductImage({ NOTIFICATION_IMAGES: kv }, 'data:image/gif;base64,R0lGOD', 'bad', 'https://admin.example'), null);
  assert.equal(kv.entries.size, 0);
  await assert.rejects(
    storeProductImage({}, imageData, 'shoe.png', 'https://admin.example'),
    /PRODUCT_IMAGE_KV_NOT_CONFIGURED/,
  );
});

test('product image upload route requires a super-admin session', async () => {
  const response = await app.request('/api/admin/catalog/upload-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl: imageData, name: 'shoe.png' }),
  });
  assert.equal(response.status, 401);
});

test('public Worker route serves tokenized product images and hides invalid tokens', async () => {
  const kv = mockKv();
  const stored = await storeProductImage({ NOTIFICATION_IMAGES: kv }, imageData, 'shoe.png', 'https://mangerbackend.example');
  const parsed = new URL(stored.url);
  const parts = parsed.pathname.split('/');
  const id = parts.at(-2);
  const token = parts.at(-1);
  const valid = await app.fetch(new Request(parsed.toString()), { NOTIFICATION_IMAGES: kv });
  const invalid = await app.fetch(new Request(`${parsed.origin}/api/public/product-images/${id}/${token}x`), { NOTIFICATION_IMAGES: kv });

  assert.equal(valid.status, 200);
  assert.equal(valid.headers.get('content-type'), 'image/png');
  assert.equal(await valid.text(), 'product-image-binary');
  assert.equal(invalid.status, 404);
});
