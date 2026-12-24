import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.js';
import { mapProductRow, validateCheckoutPayload } from '../src/routes/storefront.js';

const productId = '4c606bbc-2f91-4c84-9c2e-1189c25163b0';
const validCheckout = {
  customer: { fullName: 'مها أحمد', phone: '+201012345678', email: 'maha@example.com' },
  address: { governorate: 'القاهرة', city: 'مدينة نصر', street: 'شارع عباس العقاد، عمارة 10' },
  items: [{ productId, quantity: 2 }],
  customerNote: 'الاتصال قبل الوصول',
};

test('public checkout accepts a complete cash-on-delivery payload', () => {
  assert.deepEqual(validateCheckoutPayload(validCheckout), []);
});

test('public checkout rejects incomplete customer, address and cart data', () => {
  assert.ok(validateCheckoutPayload({ ...validCheckout, items: [] }).length);
  assert.ok(validateCheckoutPayload({ ...validCheckout, customer: { fullName: '', phone: '12' } }).length);
  assert.ok(validateCheckoutPayload({ ...validCheckout, address: { ...validCheckout.address, governorate: 'بلا' } }).length);
  assert.ok(validateCheckoutPayload({ ...validCheckout, items: [{ productId: 'nope', quantity: 0 }] }).length);
  assert.ok(validateCheckoutPayload({ ...validCheckout, items: [{ productId, quantity: 1.5 }] }).length);
});

test('public product rows map to the storefront contract', () => {
  const mapped = mapProductRow({
    id: productId,
    name: 'كتاب',
    slug: 'book',
    description: null,
    price: '120.00',
    compare_at_price: '150.00',
    currency: 'EGP ',
    weight_grams: 400,
    brand: null,
    seller_name: 'متجري',
    trusted_seller: true,
    free_shipping: false,
    is_featured: true,
    is_flash_deal: false,
    badge: null,
    stock_quantity: 7,
    image_url: 'https://res.cloudinary.com/demo/image/upload/a.jpg',
    images: ['https://res.cloudinary.com/demo/image/upload/a.jpg'],
    category_name: 'كتب',
  });
  assert.equal(mapped.price, 120);
  assert.equal(mapped.compareAtPrice, 150);
  assert.equal(mapped.currency, 'EGP');
  assert.equal(mapped.category, 'كتب');
  assert.equal(mapped.imageUrl, mapped.images[0]);
  assert.equal(mapped.stockQuantity, 7);
});

test('storefront routes stay public while admin routes stay protected', async () => {
  for (const path of ['/api/storefront/products', '/api/storefront/categories', '/api/storefront/promotions']) {
    const response = await app.request(path);
    assert.notEqual(response.status, 401, `${path} must not require an admin session`);
  }
  const admin = await app.request('/api/admin/promotions');
  assert.equal(admin.status, 401);
});

test('checkout rejects an empty body without touching the database', async () => {
  const response = await app.request('/api/storefront/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).success, false);
});
