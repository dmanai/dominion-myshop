import fs from 'node:fs';
import path from 'node:path';

const CACHE_CONTROL = 'public, s-maxage=3600, stale-while-revalidate=86400';
const BASE64_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/is;

// 1x1 transparent PNG last-resort safety fallback (guarantees we never emit HTML/JSON)
const TINY_PNG_FALLBACK = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

function loadFallbackImage() {
  const candidates = [
    path.join(process.cwd(), 'public', 'og-myshop.png'),
    path.join(process.cwd(), 'dist', 'og-myshop.png'),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        return { buffer: fs.readFileSync(file), contentType: 'image/png' };
      }
    } catch {
      // try next candidate
    }
  }
  return { buffer: TINY_PNG_FALLBACK, contentType: 'image/png' };
}

function sendImage(res, buffer, contentType) {
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Cache-Control', CACHE_CONTROL);
  res.end(buffer);
}

function isUsableImageValue(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return BASE64_IMAGE_RE.test(trimmed) || /^https:\/\//i.test(trimmed);
}

function pickShopImage(shop) {
  if (!shop || typeof shop !== 'object') return '';
  const candidates = [
    shop.shop_photo,
    shop.logo_url,
    shop.cover_image,
    shop.banner_url,
  ];
  for (const c of candidates) {
    if (isUsableImageValue(c)) return String(c).trim();
  }
  return '';
}

function pickProductImage(rows) {
  if (!Array.isArray(rows)) return '';
  // Prefer in-stock products first, then any active product with a usable image
  const inStock = rows.filter((p) => p && p.in_stock !== false);
  for (const list of [inStock, rows]) {
    for (const p of list) {
      if (!p || typeof p !== 'object') continue;
      for (const c of [p.image_url, p.photo, p.photo_url]) {
        if (isUsableImageValue(c)) return String(c).trim();
      }
    }
  }
  return '';
}

async function fetchFirstProductImage(supabaseUrl, headers, shopId) {
  const encodedId = encodeURIComponent(shopId);
  const queries = [
    `${supabaseUrl}/rest/v1/products?select=photo,image_url,in_stock&shop_id=eq.${encodedId}&order=sort_order.asc&limit=6`,
    `${supabaseUrl}/rest/v1/products?select=photo,in_stock&shop_id=eq.${encodedId}&order=sort_order.asc&limit=6`,
    `${supabaseUrl}/rest/v1/products?select=photo&shop_id=eq.${encodedId}&limit=6`,
  ];
  for (const url of queries) {
    try {
      const r = await fetch(url, { headers });
      if (!r.ok) continue;
      const rows = await r.json();
      const found = pickProductImage(rows);
      if (found) return found;
      return '';
    } catch {
      // try next query
    }
  }
  return '';
}

async function resolveShopImageValue(slug) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return '';

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
    Accept: 'application/json',
  };
  const encodedSlug = encodeURIComponent(slug);

  let shop = null;
  try {
    const viewRes = await fetch(
      `${supabaseUrl}/rest/v1/public_shops?select=*&slug=eq.${encodedSlug}&limit=1`,
      { headers }
    );
    if (viewRes.ok) {
      const rows = await viewRes.json();
      if (Array.isArray(rows) && rows.length > 0) shop = rows[0];
    }
  } catch {
    // continue to table fallback
  }

  if (!shop) {
    try {
      const tableRes = await fetch(
        `${supabaseUrl}/rest/v1/shops?select=id,slug,shop_photo&slug=eq.${encodedSlug}&limit=1`,
        { headers }
      );
      if (tableRes.ok) {
        const rows = await tableRes.json();
        if (Array.isArray(rows) && rows.length > 0) shop = rows[0];
      }
    } catch {
      // ignore
    }
  }

  const shopImage = pickShopImage(shop);
  if (shopImage) return shopImage;

  if (shop && shop.id) {
    return await fetchFirstProductImage(supabaseUrl, headers, shop.id);
  }
  return '';
}

function decodeBase64DataUrl(dataUrl) {
  const match = dataUrl.trim().match(BASE64_IMAGE_RE);
  if (!match) return null;
  const rawSubtype = match[1].toLowerCase();
  const subtype = rawSubtype === 'jpg' ? 'jpeg' : rawSubtype;
  const payload = match[2].replace(/\s+/g, '');
  try {
    const buffer = Buffer.from(payload, 'base64');
    if (!buffer || buffer.length === 0) return null;
    return { buffer, contentType: `image/${subtype}` };
  } catch {
    return null;
  }
}

async function fetchRemoteImage(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const rawType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!rawType.startsWith('image/')) return null;
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!buffer || buffer.length === 0) return null;
    return { buffer, contentType: rawType };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  try {
    const urlObj = new URL(req.url || '/', 'https://myshop.hornbillaistudio.in');
    const rawSlug = (req.query && req.query.slug) || urlObj.searchParams.get('slug') || '';
    const slug = String(Array.isArray(rawSlug) ? rawSlug[0] : rawSlug)
      .trim()
      .toLowerCase();

    if (slug && /^[a-z0-9-]+$/.test(slug)) {
      const imageValue = await resolveShopImageValue(slug);

      if (imageValue && BASE64_IMAGE_RE.test(imageValue)) {
        const decoded = decodeBase64DataUrl(imageValue);
        if (decoded) {
          sendImage(res, decoded.buffer, decoded.contentType);
          return;
        }
      } else if (imageValue && /^https:\/\//i.test(imageValue)) {
        const proxied = await fetchRemoteImage(imageValue);
        if (proxied) {
          sendImage(res, proxied.buffer, proxied.contentType);
          return;
        }
      }
    }
  } catch {
    // Never emit JSON/HTML errors on this endpoint
  }

  const fallback = loadFallbackImage();
  sendImage(res, fallback.buffer, fallback.contentType);
}
