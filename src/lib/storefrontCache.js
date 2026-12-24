const CACHE_PREFIX = 'storefront:v1';
const CACHE_TTL_SECONDS = 60;

export const CACHE_KEYS = {
  products: `${CACHE_PREFIX}:products`,
  categories: `${CACHE_PREFIX}:categories`,
  promotions: `${CACHE_PREFIX}:promotions`,
  product: (id) => `${CACHE_PREFIX}:product:${id}`,
};

/**
 * The public storefront reads through Cloudflare KV so repeat visits do not hit
 * Neon. The binding is optional: without STOREFRONT_CACHE every read goes
 * straight to the database.
 */
export function cacheStore(env) {
  const store = env?.STOREFRONT_CACHE;
  if (!store || typeof store.get !== 'function' || typeof store.put !== 'function') return null;
  return store;
}

export async function readCache(env, key) {
  const store = cacheStore(env);
  if (!store) return null;
  try {
    const value = await store.get(key, { type: 'json' });
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

export async function writeCache(env, key, value, ttlSeconds = CACHE_TTL_SECONDS) {
  const store = cacheStore(env);
  if (!store) return;
  try {
    await store.put(key, JSON.stringify(value), { expirationTtl: Math.max(60, ttlSeconds) });
  } catch {
    // A cache write must never fail the request.
  }
}

/**
 * Every admin change to the catalogue drops the public cache so the next read
 * rebuilds it from Neon.
 */
export async function invalidateStorefrontCache(env, { productId } = {}) {
  const store = cacheStore(env);
  if (!store || typeof store.delete !== 'function') return;
  const keys = [CACHE_KEYS.products, CACHE_KEYS.categories, CACHE_KEYS.promotions];
  if (productId) keys.push(CACHE_KEYS.product(productId));
  await Promise.all(keys.map((key) => store.delete(key).catch(() => undefined)));
}
