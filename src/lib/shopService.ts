import { PLAN_LIMITS, PlanTier, ShopConfig, ShopItem } from '../types';
import { isSupabaseConfigured, supabase } from './supabase';

export interface LoadedShopResult {
  shopId: string;
  slug: string;
  config: ShopConfig;
  passwordHash: string | null;
  source: 'supabase';
}

export type ShopFetchResponse =
  | { status: 'ok'; data: LoadedShopResult }
  | { status: 'not_found'; slug: string }
  | { status: 'error'; message: string };

function normalizePlan(rawPlan?: unknown): PlanTier {
  if (typeof rawPlan !== 'string') return 'Free';
  const lowered = rawPlan.trim().toLowerCase();
  if (lowered === 'gold') return 'Gold';
  if (lowered === 'premium') return 'Premium';
  return 'Free';
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function mapProductRow(row: Record<string, unknown>, index: number): ShopItem {
  const stockNum = typeof row.stock === 'number' ? row.stock : undefined;
  const inStock =
    typeof row.in_stock === 'boolean'
      ? row.in_stock
      : stockNum !== undefined
      ? stockNum > 0
      : true;

  return {
    id: asString(row.id, `prod-${index}`),
    name: asString(row.name, 'Untitled Product'),
    size: asString(row.size) || asString(row.unit, '1 unit'),
    price: Number(row.price) || 0,
    photo: asString(row.photo) || asString(row.image_url, ''),
    in_stock: inStock,
  };
}

/**
 * Fetches a shop and its products STRICTLY from Supabase.
 * NEVER returns hardcoded demo data.
 */
export async function getShopBySlug(slug: string): Promise<ShopFetchResponse> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) {
    return { status: 'not_found', slug: slug };
  }

  if (!isSupabaseConfigured || !supabase) {
    const message =
      'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env (or restart dev server after editing .env).';
    console.error('[Supabase] Connection failed:', message);
    return { status: 'error', message };
  }

  try {
    const { data: shopRow, error: shopError } = await supabase
      .from('shops')
      .select('*')
      .eq('slug', cleanSlug)
      .maybeSingle<Record<string, unknown>>();

    if (shopError) {
      console.error('[Supabase] Error fetching shop:', shopError);
      return { status: 'error', message: shopError.message };
    }

    if (!shopRow) {
      return { status: 'not_found', slug: cleanSlug };
    }

    const shopId = asString(shopRow.id);
    const dbPlan = normalizePlan(shopRow.plan);
    const enforcedLimit = PLAN_LIMITS[dbPlan];

    const { data: productRows, error: productsError } = await supabase
      .from('products')
      .select('*')
      .eq('shop_id', shopId)
      .limit(enforcedLimit);

    if (productsError) {
      console.error('[Supabase] Error fetching products:', productsError);
      return { status: 'error', message: productsError.message };
    }

    const items: ShopItem[] = Array.isArray(productRows)
      ? (productRows as Record<string, unknown>[])
          .slice(0, enforcedLimit)
          .map((row, idx) => mapProductRow(row, idx))
      : [];

    const config: ShopConfig = {
      shop_name: asString(shopRow.shop_name) || asString(shopRow.name) || cleanSlug,
      town: asString(shopRow.town) || 'Nagaland',
      whatsapp_number: asString(shopRow.whatsapp_number) || asString(shopRow.whatsapp),
      shop_photo: asString(shopRow.shop_photo) || asString(shopRow.logo_url),
      delivery_note: asString(shopRow.delivery_note),
      payment_note: asString(shopRow.payment_note),
      footer_link: asString(shopRow.footer_link) || `${cleanSlug}.shop`,
      top_offer: asString(shopRow.top_offer) || asString(shopRow.status_text),
      upi_id: asString(shopRow.upi_id),
      slip_text:
        asString(shopRow.slip_text) ||
        'Please share this slip inside the WhatsApp chat to confirm.',
      plan: dbPlan,
      product_limit: enforcedLimit,
      items,
    };

    return {
      status: 'ok',
      data: {
        shopId,
        slug: asString(shopRow.slug, cleanSlug),
        config,
        passwordHash: typeof shopRow.password_hash === 'string' ? shopRow.password_hash : null,
        source: 'supabase',
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Supabase] Unexpected fetch error:', err);
    return { status: 'error', message };
  }
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Checks admin password against `shops.password_hash` from Supabase.
 * Supports SHA-256 hex hashes (64 chars) via Web Crypto API, or direct match if plain text stored.
 */
export async function verifyShopPassword(
  input: string,
  storedHash: string | null,
  fallbackPassword: string
): Promise<boolean> {
  if (!storedHash) {
    return input === fallbackPassword;
  }
  const trimmed = storedHash.trim();
  if (/^[a-f0-9]{64}$/i.test(trimmed)) {
    const computed = await sha256Hex(input);
    return computed.toLowerCase() === trimmed.toLowerCase();
  }
  return input === trimmed;
}

/**
 * Persists shop metadata and products back to Supabase (called from /shop/:slug/admin Save Changes).
 * Plan and product_limit are NOT overwritten from the client.
 */
export async function saveShopToSupabase(
  shopId: string,
  config: ShopConfig
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    const message = 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.';
    console.error('[Supabase] Save failed:', message);
    return { error: message };
  }

  const { error: shopError } = await supabase
    .from('shops')
    .update({
      shop_name: config.shop_name,
      town: config.town,
      whatsapp_number: config.whatsapp_number,
      shop_photo: config.shop_photo,
      delivery_note: config.delivery_note,
      payment_note: config.payment_note,
      footer_link: config.footer_link,
      top_offer: config.top_offer,
      upi_id: config.upi_id,
      slip_text: config.slip_text,
    })
    .eq('id', shopId);

  if (shopError) {
    console.error('[Supabase] Error updating shop:', shopError);
    return { error: shopError.message };
  }

  const enforcedLimit = PLAN_LIMITS[config.plan];
  const allowedItems = config.items.slice(0, enforcedLimit);

  const { error: deleteError } = await supabase.from('products').delete().eq('shop_id', shopId);
  if (deleteError) {
    console.error('[Supabase] Error clearing products:', deleteError);
    return { error: deleteError.message };
  }

  if (allowedItems.length > 0) {
    const rows = allowedItems.map((item, index) => ({
      id: item.id,
      shop_id: shopId,
      name: item.name,
      size: item.size,
      price: item.price,
      photo: item.photo,
      in_stock: item.in_stock,
      sort_order: index,
    }));

    const { error: insertError } = await supabase.from('products').insert(rows);
    if (insertError) {
      console.error('[Supabase] Error inserting products:', insertError);
      return { error: insertError.message };
    }
  }

  return { error: null };
}
