import { Hono } from 'hono';
import { createDb } from '../lib/db.js';
import { errorResponse, jsonResponse, ok } from '../lib/response.js';
import { superAdminGuard } from '../middleware/adminAuth.js';
import { isUuid } from '../lib/validation.js';
import { cloudinaryConfigState, createCloudinarySignature } from '../lib/cloudinary.js';
import { invalidateStorefrontCache } from '../lib/storefrontCache.js';
import { storeProductImage } from '../lib/productImages.js';

const catalog = new Hono();
const productImageContentTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MEDIA_PUBLIC_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Product images upload straight to Cloudinary with a short-lived signature
// minted here; the browser then posts the file and gets a secure URL back.
catalog.post('/upload-signature', ...superAdminGuard, async (c) => {
  if (cloudinaryConfigState(c.env) !== 'ready') {
    return errorResponse('Cloudinary storage is not configured.', 503);
  }
  const body = await c.req.json().catch(() => null);
  const contentType = typeof body?.contentType === 'string' ? body.contentType.trim().toLowerCase() : '';
  if (!productImageContentTypes.has(contentType)) return errorResponse('Unsupported product image type.', 400);

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = crypto.randomUUID();
  const assetFolder = 'tager/products';
  const params = { asset_folder: assetFolder, public_id: publicId, timestamp };
  let signature;
  try {
    signature = await createCloudinarySignature(params, c.env.CLOUDINARY_API_SECRET);
  } catch {
    return errorResponse('Cloudinary signing is temporarily unavailable.', 503);
  }

  return jsonResponse(ok({
    cloudName: c.env.CLOUDINARY_CLOUD_NAME.trim(),
    apiKey: c.env.CLOUDINARY_API_KEY.trim(),
    timestamp,
    signature,
    assetFolder,
    publicId,
    resourceType: 'image',
  }));
});

// Temporary fallback while the store's Cloudinary keys are missing: the image
// is stored in KV and served back from /api/public/product-images.
catalog.post('/upload-image', ...superAdminGuard, async (c) => {
  const body = await c.req.json().catch(() => null);
  const dataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl : '';
  const name = typeof body?.name === 'string' ? body.name : 'product';

  let stored;
  try {
    stored = await storeProductImage(c.env, dataUrl, name, new URL(c.req.url).origin);
  } catch (error) {
    if (String(error?.message || '').includes('NOT_CONFIGURED')) {
      return errorResponse('Product image storage is not configured.', 503);
    }
    return errorResponse('Product image upload failed.', 500);
  }
  if (!stored) return errorResponse('Product image must be a JPEG, PNG or WebP image up to 5 MB.', 400);

  return jsonResponse(ok({ url: stored.url, publicId: stored.id, mediaType: 'image' }), 201);
});

const MAX_TEXT = { name: 200, description: 4000, brand: 80, sellerName: 120, badge: 40, imageUrl: 2048 };

function parsePagination(query = {}) {
  const page = Math.max(1, Math.min(10_000, Number.parseInt(query.page ?? '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(query.limit ?? '50', 10) || 50));
  return { page, limit, offset: (page - 1) * limit };
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || `product-${Date.now().toString(36)}`;
}

export function validateProductInput(body, { partial = false } = {}) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['بيانات المنتج غير صالحة.'];
  const has = (field) => body[field] !== undefined;

  if (!partial || has('name')) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > MAX_TEXT.name) errors.push('اسم المنتج مطلوب وبحد أقصى 200 حرف.');
  }
  if (!partial || has('price')) {
    if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price < 0) errors.push('السعر مطلوب ويجب أن يكون رقمًا غير سالب.');
  }
  if (has('compareAtPrice') && body.compareAtPrice !== null) {
    if (typeof body.compareAtPrice !== 'number' || !Number.isFinite(body.compareAtPrice) || body.compareAtPrice < 0) errors.push('سعر المقارنة غير صالح.');
  }
  if (has('stockQuantity') && (!Number.isInteger(body.stockQuantity) || body.stockQuantity < 0)) errors.push('المخزون يجب أن يكون عددًا صحيحًا غير سالب.');
  if (has('weightGrams') && body.weightGrams !== null && (!Number.isInteger(body.weightGrams) || body.weightGrams < 0)) errors.push('الوزن غير صالح.');
  if (has('categoryId') && body.categoryId !== null && !isUuid(body.categoryId)) errors.push('التصنيف غير صالح.');
  if (has('description') && body.description !== null && (typeof body.description !== 'string' || body.description.length > MAX_TEXT.description)) errors.push('الوصف طويل جدًا.');
  for (const field of ['brand', 'sellerName', 'badge']) {
    if (has(field) && body[field] !== null && (typeof body[field] !== 'string' || body[field].length > MAX_TEXT[field])) errors.push(`${field} غير صالح.`);
  }
  if (has('imageUrl') && body.imageUrl !== null && (typeof body.imageUrl !== 'string' || body.imageUrl.length > MAX_TEXT.imageUrl || !/^https:\/\//i.test(body.imageUrl))) {
    errors.push('رابط الصورة يجب أن يكون HTTPS.');
  }
  if (has('images')) {
    if (!Array.isArray(body.images) || body.images.some((url) => typeof url !== 'string' || !/^https:\/\//i.test(url))) {
      errors.push('صور المنتج يجب أن تكون روابط HTTPS.');
    }
  }
  for (const field of ['isPublished', 'isFeatured', 'isFlashDeal', 'freeShipping', 'trustedSeller']) {
    if (has(field) && typeof body[field] !== 'boolean') errors.push(`${field} يجب أن يكون صحيحًا أو خطأ.`);
  }
  if (has('currency') && (typeof body.currency !== 'string' || !/^[A-Z]{3}$/.test(body.currency))) errors.push('العملة غير صالحة.');
  return errors;
}

const selectColumns = `
  id, slug, name, description, price::numeric AS price, compare_at_price::numeric AS "compareAtPrice",
  currency, brand, seller_name AS "sellerName", badge, stock_quantity AS "stockQuantity",
  weight_grams AS "weightGrams", is_featured AS "isFeatured", is_flash_deal AS "isFlashDeal",
  free_shipping AS "freeShipping", trusted_seller AS "trustedSeller", category_id AS "categoryId",
  image_url AS "imageUrl", images, is_published AS "isPublished", published_at AS "publishedAt",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

// GET /api/admin/catalog/products — every product, published or not.
catalog.get('/products', ...superAdminGuard, async (c) => {
  const { page, limit, offset } = parsePagination(c.req.query());
  const search = typeof c.req.query('search') === 'string' ? c.req.query('search').trim().slice(0, 120) : '';
  const db = createDb(c.env);
  const rows = await db.query(
    `SELECT ${selectColumns}, count(*) OVER()::int AS _total
     FROM storefront.products
     WHERE ($1::text IS NULL OR name ILIKE $1 OR COALESCE(brand, '') ILIKE $1)
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [search ? `%${search}%` : null, limit, offset],
  );
  const total = Number(rows[0]?._total || 0);
  return jsonResponse(ok({
    items: rows.map(({ _total, ...product }) => product),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  }));
});

// POST /api/admin/catalog/products
catalog.post('/products', ...superAdminGuard, async (c) => {
  const body = await c.req.json().catch(() => null);
  const errors = validateProductInput(body);
  if (errors.length) return errorResponse('راجع بيانات المنتج.', 400, errors);
  const db = createDb(c.env);
  const [row] = await db.query(
    `INSERT INTO storefront.products
       (slug, name, description, price, compare_at_price, currency, brand, seller_name, badge,
        stock_quantity, weight_grams, is_featured, is_flash_deal, free_shipping, trusted_seller,
        category_id, image_url, images, is_published, published_at)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6, 'EGP'), $7, $8, $9, COALESCE($10, 0), $11,
             COALESCE($12, FALSE), COALESCE($13, FALSE), COALESCE($14, FALSE), COALESCE($15, FALSE),
             $16, $17, COALESCE($18::jsonb, '[]'::jsonb), COALESCE($19, FALSE),
             CASE WHEN COALESCE($19, FALSE) THEN NOW() ELSE NULL END)
     RETURNING ${selectColumns}`,
    [
      slugify(body.name), body.name.trim(), body.description ?? null, body.price, body.compareAtPrice ?? null,
      body.currency ?? null, body.brand ?? null, body.sellerName ?? null, body.badge ?? null,
      body.stockQuantity ?? 0, body.weightGrams ?? null, body.isFeatured ?? false, body.isFlashDeal ?? false,
      body.freeShipping ?? false, body.trustedSeller ?? false, body.categoryId ?? null, body.imageUrl ?? null,
      JSON.stringify(body.images ?? []), body.isPublished ?? false,
    ],
  );
  await invalidateStorefrontCache(c.env, { productId: row.id });
  return jsonResponse(ok(row, 'تم إنشاء المنتج.'), 201);
});

// PATCH /api/admin/catalog/products/:id — edit fields or publish/unpublish.
catalog.patch('/products/:id', ...superAdminGuard, async (c) => {
  const id = c.req.param('id');
  if (!isUuid(id)) return errorResponse('معرّف المنتج غير صالح.', 400);
  const body = await c.req.json().catch(() => null);
  const errors = validateProductInput(body, { partial: true });
  if (errors.length) return errorResponse('راجع بيانات المنتج.', 400, errors);

  const columns = {
    name: ['name', 'text'], description: ['description', 'text'], price: ['price', 'number'],
    compareAtPrice: ['compare_at_price', 'number'], currency: ['currency', 'text'], brand: ['brand', 'text'],
    sellerName: ['seller_name', 'text'], badge: ['badge', 'text'], stockQuantity: ['stock_quantity', 'int'],
    weightGrams: ['weight_grams', 'int'], isFeatured: ['is_featured', 'bool'], isFlashDeal: ['is_flash_deal', 'bool'],
    freeShipping: ['free_shipping', 'bool'], trustedSeller: ['trusted_seller', 'bool'],
    categoryId: ['category_id', 'uuid'], imageUrl: ['image_url', 'text'], images: ['images', 'json'],
    isPublished: ['is_published', 'bool'],
  };
  const params = [id];
  const sets = [];
  for (const [field, [column, type]] of Object.entries(columns)) {
    if (body[field] === undefined) continue;
    params.push(type === 'json' ? JSON.stringify(body[field]) : body[field]);
    const placeholder = `$${params.length}`;
    sets.push(`${column} = ${type === 'text' ? placeholder : `${placeholder}::${type === 'bool' ? 'boolean' : type === 'int' ? 'integer' : type === 'number' ? 'numeric' : type === 'uuid' ? 'uuid' : 'jsonb'}`}`);
  }
  if (body.isPublished !== undefined) {
    sets.push(body.isPublished ? 'published_at = COALESCE(published_at, NOW())' : 'published_at = NULL');
  }
  if (!sets.length) return errorResponse('لا توجد حقول للتحديث.', 400);
  sets.push('updated_at = NOW()');

  const db = createDb(c.env);
  const [row] = await db.query(
    `UPDATE storefront.products SET ${sets.join(', ')} WHERE id = $1::uuid RETURNING ${selectColumns}`,
    params,
  );
  if (!row) return errorResponse('المنتج غير موجود.', 404);
  await invalidateStorefrontCache(c.env, { productId: row.id });
  return jsonResponse(ok(row, 'تم تحديث المنتج.'));
});

// DELETE /api/admin/catalog/products/:id
catalog.delete('/products/:id', ...superAdminGuard, async (c) => {
  const id = c.req.param('id');
  if (!isUuid(id)) return errorResponse('معرّف المنتج غير صالح.', 400);
  const db = createDb(c.env);
  const [deleted] = await db.query('DELETE FROM storefront.products WHERE id = $1::uuid RETURNING id', [id]);
  if (!deleted) return errorResponse('المنتج غير موجود.', 404);
  await invalidateStorefrontCache(c.env, { productId: deleted.id });
  return jsonResponse(ok({ id: deleted.id }, 'تم حذف المنتج.'));
});

// GET /api/admin/catalog/categories
catalog.get('/categories', ...superAdminGuard, async (c) => {
  const db = createDb(c.env);
  const rows = await db.query(
    `SELECT cat.id, cat.name, cat.sort_order AS "sortOrder", cat.is_active AS "isActive",
       count(p.id)::int AS "productCount"
     FROM storefront.categories cat
     LEFT JOIN storefront.products p ON p.category_id = cat.id
     GROUP BY cat.id
     ORDER BY cat.sort_order ASC, cat.name ASC`,
    [],
  );
  return jsonResponse(ok({ items: rows }));
});

// POST /api/admin/catalog/categories
catalog.post('/categories', ...superAdminGuard, async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.name !== 'string' || !body.name.trim() || body.name.length > 80) {
    return errorResponse('اسم التصنيف مطلوب وبحد أقصى 80 حرفًا.', 400);
  }
  if (body.sortOrder !== undefined && (!Number.isInteger(body.sortOrder) || body.sortOrder < 0)) {
    return errorResponse('ترتيب التصنيف غير صالح.', 400);
  }
  const db = createDb(c.env);
  try {
    const [row] = await db.query(
      `INSERT INTO storefront.categories (name, sort_order) VALUES ($1, COALESCE($2, 0))
       RETURNING id, name, sort_order AS "sortOrder", is_active AS "isActive"`,
      [body.name.trim(), body.sortOrder ?? 0],
    );
    await invalidateStorefrontCache(c.env);
    return jsonResponse(ok(row, 'تم إنشاء التصنيف.'), 201);
  } catch (error) {
    if (error?.code === '23505') return errorResponse('هذا التصنيف موجود بالفعل.', 409);
    throw error;
  }
});

// PATCH /api/admin/catalog/categories/:id
catalog.patch('/categories/:id', ...superAdminGuard, async (c) => {
  const id = c.req.param('id');
  if (!isUuid(id)) return errorResponse('معرّف التصنيف غير صالح.', 400);
  const body = await c.req.json().catch(() => null);
  const params = [id];
  const sets = [];
  if (body?.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 80) return errorResponse('اسم التصنيف غير صالح.', 400);
    params.push(body.name.trim());
    sets.push(`name = $${params.length}`);
  }
  if (body?.sortOrder !== undefined) {
    if (!Number.isInteger(body.sortOrder) || body.sortOrder < 0) return errorResponse('ترتيب التصنيف غير صالح.', 400);
    params.push(body.sortOrder);
    sets.push(`sort_order = $${params.length}`);
  }
  if (body?.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') return errorResponse('حالة التصنيف غير صالحة.', 400);
    params.push(body.isActive);
    sets.push(`is_active = $${params.length}`);
  }
  if (!sets.length) return errorResponse('لا توجد حقول للتحديث.', 400);
  const db = createDb(c.env);
  const [row] = await db.query(
    `UPDATE storefront.categories SET ${sets.join(', ')} WHERE id = $1::uuid
     RETURNING id, name, sort_order AS "sortOrder", is_active AS "isActive"`,
    params,
  );
  if (!row) return errorResponse('التصنيف غير موجود.', 404);
  await invalidateStorefrontCache(c.env);
  return jsonResponse(ok(row, 'تم تحديث التصنيف.'));
});

// DELETE /api/admin/catalog/categories/:id
catalog.delete('/categories/:id', ...superAdminGuard, async (c) => {
  const id = c.req.param('id');
  if (!isUuid(id)) return errorResponse('معرّف التصنيف غير صالح.', 400);
  const db = createDb(c.env);
  const [deleted] = await db.query('DELETE FROM storefront.categories WHERE id = $1::uuid RETURNING id', [id]);
  if (!deleted) return errorResponse('التصنيف غير موجود.', 404);
  await invalidateStorefrontCache(c.env);
  return jsonResponse(ok({ id: deleted.id }, 'تم حذف التصنيف.'));
});

export default catalog;
