import { Hono } from 'hono';
import { createDb } from '../lib/db.js';
import { errorResponse, jsonResponse, ok } from '../lib/response.js';
import { normalizeGovernorate } from '../lib/governorates.js';
import { CACHE_KEYS, readCache, writeCache } from '../lib/storefrontCache.js';

const storefront = new Hono();

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_ITEMS = 50;

function parsePagination(query = {}) {
  const page = Math.max(1, Math.min(10_000, Number.parseInt(query.page ?? '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(query.limit ?? '60', 10) || 60));
  return { page, limit, offset: (page - 1) * limit };
}

function parseText(value, max = 120) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function mapProductRow(row) {
  const images = Array.isArray(row.images) && row.images.length
    ? row.images.filter((url) => typeof url === 'string' && url)
    : row.image_url ? [row.image_url] : [];
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description || '',
    price: Number(row.price || 0),
    compareAtPrice: row.compare_at_price === null || row.compare_at_price === undefined ? null : Number(row.compare_at_price),
    currency: (row.currency || 'EGP').trim() || 'EGP',
    weightGrams: row.weight_grams === null || row.weight_grams === undefined ? null : Number(row.weight_grams),
    brand: row.brand || '',
    sellerName: row.seller_name || '',
    trustedSeller: Boolean(row.trusted_seller),
    freeShipping: Boolean(row.free_shipping),
    isFeatured: Boolean(row.is_featured),
    isFlashDeal: Boolean(row.is_flash_deal),
    badge: row.badge || '',
    stockQuantity: Number(row.stock_quantity || 0),
    category: row.category_name || 'عام',
    imageUrl: images[0] || '',
    images,
  };
}

const productColumns = `
  p.id, p.name, p.slug, p.description, p.price::numeric AS price,
  p.compare_at_price::numeric AS compare_at_price, p.currency, p.weight_grams, p.brand,
  p.seller_name, p.trusted_seller, p.free_shipping, p.is_featured, p.is_flash_deal, p.badge,
  p.stock_quantity, p.image_url, p.images,
  COALESCE(cat.name, 'عام') AS category_name`;

// GET /api/storefront/products — public catalogue.
storefront.get('/products', async (c) => {
  const cacheKey = `${CACHE_KEYS.products}:${new URL(c.req.url).search || 'default'}`;
  const cached = await readCache(c.env, cacheKey);
  if (cached) return jsonResponse(ok(cached));
  const { page, limit, offset } = parsePagination(c.req.query());
  const search = parseText(c.req.query('search'));
  const category = parseText(c.req.query('category'));
  const searchPattern = search ? `%${search}%` : null;
  const db = createDb(c.env);
  const rows = await db.query(
    `SELECT ${productColumns}, count(*) OVER()::int AS _total
     FROM storefront.products p
     LEFT JOIN storefront.categories cat ON cat.id = p.category_id
     WHERE p.is_published = TRUE
       AND ($1::text IS NULL
         OR p.name ILIKE $1
         OR COALESCE(p.description, '') ILIKE $1
         OR COALESCE(p.seller_name, '') ILIKE $1
         OR COALESCE(cat.name, '') ILIKE $1)
       AND ($2::text IS NULL OR COALESCE(cat.name, 'عام') = $2)
     ORDER BY p.is_featured DESC, p.published_at DESC NULLS LAST, p.created_at DESC
     LIMIT $3 OFFSET $4`,
    [searchPattern, category || null, limit, offset],
  );
  const total = Number(rows[0]?._total || 0);
  const payload = {
    items: rows.map(mapProductRow),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
  await writeCache(c.env, cacheKey, payload);
  return jsonResponse(ok(payload));
});

// GET /api/storefront/products/:id
storefront.get('/products/:id', async (c) => {
  const id = c.req.param('id');
  if (!uuidPattern.test(id)) return errorResponse('معرّف المنتج غير صالح.', 400);
  const cachedProduct = await readCache(c.env, CACHE_KEYS.product(id));
  if (cachedProduct) return jsonResponse(ok(cachedProduct));
  const db = createDb(c.env);
  const [row] = await db.query(
    `SELECT ${productColumns}
     FROM storefront.products p
     LEFT JOIN storefront.categories cat ON cat.id = p.category_id
     WHERE p.is_published = TRUE AND p.id = $1::uuid LIMIT 1`,
    [id],
  );
  if (!row) return errorResponse('المنتج غير موجود.', 404);
  const product = mapProductRow(row);
  await writeCache(c.env, CACHE_KEYS.product(id), product);
  return jsonResponse(ok(product));
});

// GET /api/storefront/categories
storefront.get('/categories', async (c) => {
  const cachedCategories = await readCache(c.env, CACHE_KEYS.categories);
  if (cachedCategories) return jsonResponse(ok(cachedCategories));
  const db = createDb(c.env);
  const rows = await db.query(
    `SELECT cat.id, cat.name, count(p.id)::int AS product_count
     FROM storefront.categories cat
     LEFT JOIN storefront.products p ON p.category_id = cat.id AND p.is_published = TRUE
     WHERE cat.is_active = TRUE
     GROUP BY cat.id, cat.name, cat.sort_order
     ORDER BY cat.sort_order ASC, cat.name ASC`,
    [],
  );
  const categories = rows.map((row) => ({ id: row.id, name: row.name, productCount: Number(row.product_count || 0) }));
  await writeCache(c.env, CACHE_KEYS.categories, categories);
  return jsonResponse(ok(categories));
});

// GET /api/storefront/promotions
storefront.get('/promotions', async (c) => {
  const cachedPromotions = await readCache(c.env, CACHE_KEYS.promotions);
  if (cachedPromotions) return jsonResponse(cachedPromotions);
  const db = createDb(c.env);
  const rows = await db.query(
    `SELECT id, title, subtitle, description, cta_label, target_url, media_url, media_key, media_type,
       theme, is_active, sort_order, starts_at, ends_at, created_at, updated_at
     FROM storefront.promotions
     WHERE is_active = TRUE
       AND (starts_at IS NULL OR starts_at <= NOW())
       AND (ends_at IS NULL OR ends_at > NOW())
     ORDER BY sort_order ASC, created_at ASC`,
    [],
  );
  const promotions = {
    items: rows.map((row) => ({
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      description: row.description,
      ctaLabel: row.cta_label,
      targetUrl: row.target_url,
      mediaUrl: row.media_url,
      mediaKey: row.media_key,
      mediaType: row.media_type,
      theme: row.theme,
      isActive: Boolean(row.is_active),
      sortOrder: Number(row.sort_order),
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  };
  await writeCache(c.env, CACHE_KEYS.promotions, promotions);
  return jsonResponse(promotions);
});

export function validateCheckoutPayload(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['بيانات الطلب غير صالحة.'];
  const customer = body.customer || {};
  const address = body.address || {};
  if (typeof customer.fullName !== 'string' || !customer.fullName.trim() || customer.fullName.length > 120) {
    errors.push('اسم العميل مطلوب.');
  }
  const phone = typeof customer.phone === 'string' ? customer.phone.replace(/[\s-]/g, '') : '';
  if (!/^\+?[0-9]{8,15}$/.test(phone)) errors.push('رقم الهاتف غير صالح.');
  if (customer.email !== undefined && customer.email !== null && customer.email !== '') {
    if (typeof customer.email !== 'string' || customer.email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customer.email)) {
      errors.push('البريد الإلكتروني غير صالح.');
    }
  }
  if (typeof address.city !== 'string' || !address.city.trim() || address.city.length > 120) errors.push('المدينة مطلوبة.');
  if (typeof address.street !== 'string' || !address.street.trim() || address.street.length > 400) errors.push('العنوان مطلوب.');
  if (!normalizeGovernorate(address.governorate)) errors.push('المحافظة غير صالحة.');
  if (body.customerNote !== undefined && (typeof body.customerNote !== 'string' || body.customerNote.length > 500)) {
    errors.push('ملاحظات العميل طويلة جدًا.');
  }
  if (!Array.isArray(body.items) || body.items.length === 0) errors.push('السلة فارغة.');
  else if (body.items.length > MAX_ITEMS) errors.push('عدد المنتجات في الطلب كبير جدًا.');
  else {
    for (const item of body.items) {
      if (!item || typeof item !== 'object' || !uuidPattern.test(item.productId || '')) errors.push('معرّف منتج غير صالح.');
      else if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100) errors.push('كمية غير صالحة.');
    }
  }
  return errors;
}

// POST /api/storefront/checkout — public order creation into the admin schema.
storefront.post('/checkout', async (c) => {
  const body = await c.req.json().catch(() => null);
  const errors = validateCheckoutPayload(body);
  if (errors.length) return errorResponse('راجع بيانات الطلب.', 400, errors);

  const requested = new Map();
  for (const item of body.items) requested.set(item.productId, (requested.get(item.productId) || 0) + item.quantity);
  const ids = [...requested.keys()];

  const db = createDb(c.env);
  const products = await db.query(
    `SELECT id, name, price::numeric AS price, stock_quantity
     FROM storefront.products
     WHERE is_published = TRUE AND id = ANY($1::uuid[])`,
    [ids],
  );
  const byId = new Map(products.map((row) => [row.id, row]));
  for (const id of ids) {
    const product = byId.get(id);
    if (!product) return errorResponse('أحد المنتجات لم يعد متاحًا.', 409);
    if (Number(product.stock_quantity) < requested.get(id)) return errorResponse(`الكمية المتاحة من «${product.name}» غير كافية.`, 409);
  }

  const lines = ids.map((id) => {
    const product = byId.get(id);
    const quantity = requested.get(id);
    const unitPrice = Number(product.price);
    return { productId: id, name: product.name, unitPrice, quantity, lineTotal: unitPrice * quantity };
  });
  const total = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const reference = `SF-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  const [order] = await db.query(
    `INSERT INTO storefront.orders
       (reference, customer_name, customer_phone, customer_email, governorate, city, street, notes, total, currency)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'EGP')
     RETURNING id, reference, total::numeric AS total, status, created_at`,
    [
      reference,
      body.customer.fullName.trim(),
      body.customer.phone.trim(),
      body.customer.email ? body.customer.email.trim() : null,
      normalizeGovernorate(body.address.governorate),
      body.address.city.trim(),
      body.address.street.trim(),
      body.customerNote ? body.customerNote.trim() : null,
      total,
    ],
  );

  for (const line of lines) {
    await db.query(
      `INSERT INTO storefront.order_items (order_id, product_id, product_name, unit_price, quantity, line_total)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6)`,
      [order.id, line.productId, line.name, line.unitPrice, line.quantity, line.lineTotal],
    );
  }

  return jsonResponse(ok({
    id: order.id,
    reference: order.reference,
    total: Number(order.total),
    currency: 'EGP',
    status: order.status,
    createdAt: order.created_at,
  }, 'تم تسجيل الطلب.'), 201);
});

export default storefront;
