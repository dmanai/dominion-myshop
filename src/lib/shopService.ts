import { PLAN_LIMITS, PlanTier, ShopConfig, ShopItem } from '../types';
import { CONFIG } from '../config/shopConfig';
import { DEMO_ART } from '../utils/placeholderArt';
import { isSupabaseConfigured, supabase } from './supabase';

export interface DbShopRow {
  id: string;
  slug: string;
  shop_name: string;
  town?: string | null;
  whatsapp_number: string;
  shop_photo?: string | null;
  delivery_note?: string | null;
  payment_note?: string | null;
  footer_link?: string | null;
  top_offer?: string | null;
  upi_id?: string | null;
  slip_text?: string | null;
  plan?: string | null;
  product_limit?: number | null;
  password_hash?: string | null;
}

export interface DbProductRow {
  id: string;
  shop_id: string;
  name: string;
  size?: string | null;
  price: number;
  photo?: string | null;
  in_stock?: boolean | null;
  sort_order?: number | null;
}

export interface LoadedShopResult {
  shopId: string | null;
  slug: string;
  config: ShopConfig;
  passwordHash: string | null;
  source: 'supabase' | 'local';
}

function normalizePlan(rawPlan?: string | null): PlanTier {
  if (!rawPlan) return 'Free';
  const lowered = rawPlan.toLowerCase();
  if (lowered === 'gold') return 'Gold';
  if (lowered === 'premium') return 'Premium';
  return 'Free';
}

function mapProductRow(row: DbProductRow): ShopItem {
  return {
    id: row.id,
    name: row.name,
    size: row.size || '1 unit',
    price: Number(row.price) || 0,
    photo: row.photo || DEMO_ART.chilliPickle,
    in_stock: row.in_stock !== false,
  };
}

/**
 * Loads a shop and its products from Supabase by slug.
 * Enforces plan limits (Free=4, Premium=8, Gold=16) strictly from the DB `plan` field.
 */
export async function getShopBySlug(slug: string): Promise<LoadedShopResult | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return null;

  if (!isSupabaseConfigured || !supabase) {
    // Graceful local fallback before .env credentials are provided
    return {
      shopId: null,
      slug: cleanSlug,
      config: {
        ...CONFIG,
        footer_link: CONFIG.footer_link || `${cleanSlug}.shop`,
      },
      passwordHash: null,
      source: 'local',
    };
  }

  const { data: shopRow, error: shopError } = await supabase
    .from('shops')
    .select(
      'id, slug, shop_name, town, whatsapp_number, shop_photo, delivery_note, payment_note, footer_link, top_offer, upi_id, slip_text, plan, product_limit, password_hash'
    )
    .eq('slug', cleanSlug)
    .maybeSingle<DbShopRow>();

  if (shopError || !shopRow) {
    return null;
  }

  const dbPlan = normalizePlan(shopRow.plan);
  // Enforce plan limits strictly from DB plan tier
  const enforcedLimit = PLAN_LIMITS[dbPlan];

  const { data: productRows, error: productsError } = await supabase
    .from('products')
    .select('id, shop_id, name, size, price, photo, in_stock, sort_order')
    .eq('shop_id', shopRow.id)
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true })
    .limit(enforcedLimit);

  const items: ShopItem[] = !productsError && Array.isArray(productRows)
    ? (productRows as DbProductRow[]).slice(0, enforcedLimit).map(mapProductRow)
    : [];

  return {
    shopId: shopRow.id,
    slug: shopRow.slug,
    passwordHash: shopRow.password_hash ?? null,
    source: 'supabase',
    config: {
      shop_name: shopRow.shop_name,
      town: shopRow.town || 'Nagaland',
      whatsapp_number: shopRow.whatsapp_number || '',
      shop_photo: shopRow.shop_photo || DEMO_ART.shopLogo,
      delivery_note: shopRow.delivery_note || CONFIG.delivery_note,
      payment_note: shopRow.payment_note || CONFIG.payment_note,
      footer_link: shopRow.footer_link || `${shopRow.slug}.shop`,
      top_offer: shopRow.top_offer || '',
      upi_id: shopRow.upi_id || '',
      slip_text: shopRow.slip_text || CONFIG.slip_text,
      plan: dbPlan,
      product_limit: enforcedLimit,
      items,
    },
  };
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
 * Supports SHA-256 hex hashes (64 chars) via Web Crypto API, or direct match if plain text stored during migration.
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
    return { error: null };
  }

  const { error: shopError } = await supabase
    .from('shops')
    .update({
      shop_name: config.shop_name,
      town: config.town,
      whatsapp_number: config.whatsapp_number,
      delivery_note: config.delivery_note,
      payment_note: config.payment_note,
      footer_link: config.footer_link,
      top_offer: config.top_offer,
      upi_id: config.upi_id,
      slip_text: config.slip_text,
    })
    .eq('id', shopId);

  if (shopError) {
    return { error: shopError.message };
  }

  const enforcedLimit = PLAN_LIMITS[config.plan];
  const allowedItems = config.items.slice(0, enforcedLimit);

  // Replace products for this shop within the DB plan limit
  const { error: deleteError } = await supabase.from('products').delete().eq('shop_id', shopId);
  if (deleteError) {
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
      return { error: insertError.message };
    }
  }

  return { error: null };
}
