const CLOUDINARY_KEYS = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];

export function cloudinaryConfigState(env = {}) {
  const configured = CLOUDINARY_KEYS.filter((key) => typeof env[key] === 'string' && env[key].trim());
  if (configured.length === 0) return 'missing';
  if (configured.length !== CLOUDINARY_KEYS.length) return 'partial';
  return 'ready';
}

function canonicalizeUploadParams(params) {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && String(value) !== '')
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${String(value)}`)
    .join('&');
}

export async function createCloudinarySignature(params, apiSecret, cryptoProvider = globalThis.crypto) {
  if (!apiSecret || !cryptoProvider?.subtle) throw new Error('Cloudinary signing is not configured.');
  const payload = `${canonicalizeUploadParams(params)}${apiSecret}`;
  const digest = await cryptoProvider.subtle.digest('SHA-1', new TextEncoder().encode(payload));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
