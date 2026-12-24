import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.js';
import { validateProductInput } from '../src/routes/catalog.js';

const validProduct = { name: 'كتاب الأطفال', price: 120, stockQuantity: 10, isPublished: true };

test('product input accepts a complete product and rejects bad values', () => {
  assert.deepEqual(validateProductInput(validProduct), []);
  assert.ok(validateProductInput({ ...validProduct, name: '' }).length);
  assert.ok(validateProductInput({ ...validProduct, price: -1 }).length);
  assert.ok(validateProductInput({ ...validProduct, price: '120' }).length);
  assert.ok(validateProductInput({ ...validProduct, stockQuantity: 1.5 }).length);
  assert.ok(validateProductInput({ ...validProduct, imageUrl: 'http://x/y.jpg' }).length);
  assert.ok(validateProductInput({ ...validProduct, categoryId: 'nope' }).length);
  assert.ok(validateProductInput({ ...validProduct, isPublished: 'yes' }).length);
});

test('partial product updates only validate the fields they send', () => {
  assert.deepEqual(validateProductInput({ isPublished: false }, { partial: true }), []);
  assert.deepEqual(validateProductInput({ price: 0 }, { partial: true }), []);
  assert.ok(validateProductInput({ price: -5 }, { partial: true }).length);
  assert.ok(validateProductInput({ name: '' }, { partial: true }).length);
});

test('admin catalogue routes require a super-admin session', async () => {
  const requests = [
    ['GET', '/api/admin/catalog/products'],
    ['POST', '/api/admin/catalog/products'],
    ['PATCH', '/api/admin/catalog/products/4c606bbc-2f91-4c84-9c2e-1189c25163b0'],
    ['DELETE', '/api/admin/catalog/products/4c606bbc-2f91-4c84-9c2e-1189c25163b0'],
    ['GET', '/api/admin/catalog/categories'],
    ['POST', '/api/admin/catalog/categories'],
    ['PATCH', '/api/admin/catalog/categories/4c606bbc-2f91-4c84-9c2e-1189c25163b0'],
    ['DELETE', '/api/admin/catalog/categories/4c606bbc-2f91-4c84-9c2e-1189c25163b0'],
  ];
  for (const [method, path] of requests) {
    const response = await app.request(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({}),
    });
    assert.equal(response.status, 401, `${method} ${path} must require an admin session`);
  }
});
