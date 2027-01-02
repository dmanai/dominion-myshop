import {
  BuyerOrderStatus,
  DbOrderRecord,
  InviteCodeRecord,
  InviteRequestRecord,
  OrderItemSummary,
  PLAN_LIMITS,
  PlanTier,
  PlatformStatus,
  ShopConfig,
  ShopItem,
  ShopLifecycleStatus,
  ShopReportRecord,
  ShopType,
  ShopWarningRecord,
} from '../types';
import { OfferType } from '../utils/pricing';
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
  if (lowered === 'gold' || lowered === 'complete') return 'Gold';
  if (lowered === 'premium' || lowered === 'starter') return 'Premium';
  return 'Free';
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function mapProductRow(row: Record<string, unknown>, index: number): ShopItem {
  const hasStockQty =
    row.stock_qty !== undefined && row.stock_qty !== null && row.stock_qty !== '';
  const stockQty = hasStockQty
    ? Math.max(0, Number(row.stock_qty) || 0)
    : typeof row.stock === 'number'
    ? Math.max(0, row.stock)
    : 0;
  const trackStock = typeof row.track_stock === 'boolean' ? row.track_stock : true;
  const inStockBase = typeof row.in_stock === 'boolean' ? row.in_stock : true;
  const inStock = hasStockQty && trackStock ? stockQty > 0 && inStockBase : inStockBase;
  const rawOfferType = asString(row.offer_type, 'none').toLowerCase();
  const offerType: OfferType =
    rawOfferType === 'flat' || rawOfferType === 'percent' ? rawOfferType : 'none';
  const offerValue = Math.max(0, Number(row.offer_value) || 0);

  return {
    id: asString(row.id, `prod-${index}`),
    name: asString(row.name, 'Untitled Product'),
    size: asString(row.size) || asString(row.unit, '1 unit'),
    price: Number(row.price) || 0,
    photo: asString(row.photo) || asString(row.image_url, ''),
    in_stock: inStock,
    stock_qty: stockQty,
    track_stock: trackStock,
    offer_type: offerType,
    offer_value: offerValue,
  };
}

// Explicit public safe columns — NEVER select password_hash, bank_account, gst_number, trade_licence
const PUBLIC_SHOP_COLUMNS = [
  'id',
  'slug',
  'name',
  'location',
  'village',
  'shop_photo',
  'delivery_note',
  'payment_note',
  'status_text',
  'delivery_fee',
  'free_delivery_above',
  'delivery_areas',
  'delivery_time',
  'pickup_available',
  'delivery_available',
  'pickup_address',
  'map_lat',
  'map_lng',
  'map_address',
  'plan',
  'shop_status',
  'open_time',
  'close_time',
  'closed_days',
  'is_locked',
  'locked_at',
  'reopen_at',
  'closed_reason',
  'allow_preorder',
  'preorder_note',
  'is_verified',
  'shop_type',
  'fssai_number',
  'watermark_enabled',
  'donate_qr_url',
  'donate_upi',
  'created_at',
].join(', ');

const PUBLIC_PRODUCT_COLUMNS = [
  'id',
  'shop_id',
  'name',
  'unit',
  'size',
  'price',
  'photo',
  'in_stock',
  'stock_qty',
  'track_stock',
  'offer_type',
  'offer_value',
  'sort_order',
].join(', ');

/**
 * Fetches a shop and its products STRICTLY from Supabase using explicit safe column lists.
 * NEVER selects password_hash, bank_account, gst_number, or trade_licence.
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
    // Prefer safe public_shops view first, fall back to explicit safe column list on shops
    let shopRow: Record<string, unknown> | null = null;
    let shopError: { message: string } | null = null;

    const viewRes = await supabase
      .from('public_shops')
      .select('*')
      .eq('slug', cleanSlug)
      .maybeSingle<Record<string, unknown>>();

    if (!viewRes.error && viewRes.data) {
      shopRow = viewRes.data;
    } else {
      const tableRes = await supabase
        .from('shops')
        .select(PUBLIC_SHOP_COLUMNS)
        .eq('slug', cleanSlug)
        .maybeSingle<Record<string, unknown>>();
      shopRow = tableRes.data;
      shopError = tableRes.error;
    }

    // Best-effort fetch of optional platform lifecycle columns from shops
    // (safe if PostgREST returns 400 / missing column — NEVER hides or breaks an active shop)
    if (shopRow && asString(shopRow.id)) {
      const needsLifecycle =
        shopRow.platform_status === undefined || shopRow.renewal_date === undefined;
      if (needsLifecycle) {
        try {
          const lifeRes = await supabase
            .from('shops')
            .select('platform_status, renewal_date, deletion_requested_at, deletion_request_reason')
            .eq('id', asString(shopRow.id))
            .maybeSingle<Record<string, unknown>>();
          if (!lifeRes.error && lifeRes.data) {
            shopRow = { ...shopRow, ...lifeRes.data };
          }
        } catch {
          // Columns may not be migrated yet — default safely to 'active'
        }
      }
    }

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
      .select(PUBLIC_PRODUCT_COLUMNS)
      .eq('shop_id', shopId);

    if (productsError) {
      console.error('[Supabase] Error fetching products:', productsError);
      return { status: 'error', message: productsError.message };
    }

    const dbItems: ShopItem[] = Array.isArray(productRows)
      ? (productRows as unknown as Record<string, unknown>[]).map((row, idx) =>
          mapProductRow(row, idx)
        )
      : [];

    const items: ShopItem[] = dbItems;
    // Never hide or lock out already-created products on existing shops
    const effectiveLimit = Math.max(enforcedLimit, items.length);

    const config: ShopConfig = {
      shop_name: asString(shopRow.name) || asString(shopRow.shop_name) || cleanSlug,
      town: asString(shopRow.location) || asString(shopRow.town),
      whatsapp_number: asString(shopRow.whatsapp) || asString(shopRow.whatsapp_number),
      // Guard shop_photo against invalid non-HTTP strings (e.g. a phone number saved accidentally)
      shop_photo: (() => {
        const raw = asString(shopRow.shop_photo).trim();
        return /^https?:\/\//i.test(raw) || /^data:image\//i.test(raw) || raw.startsWith('/')
          ? raw
          : '';
      })(),
      delivery_note: asString(shopRow.delivery_note),
      payment_note: asString(shopRow.payment_note),
      footer_link: asString(shopRow.footer_link) || `${cleanSlug}.shop`,
      top_offer: asString(shopRow.status_text) || asString(shopRow.top_offer),
      upi_id: asString(shopRow.upi_id),
      slip_text:
        asString(shopRow.slip_text) ||
        'Please share this slip inside the WhatsApp chat to confirm.',
      delivery_fee: Math.max(0, Number(shopRow.delivery_fee) || 0),
      free_delivery_above: Math.max(0, Number(shopRow.free_delivery_above) || 0),
      delivery_areas: asString(shopRow.delivery_areas),
      delivery_time: asString(shopRow.delivery_time),
      pickup_available:
        typeof shopRow.pickup_available === 'boolean' ? shopRow.pickup_available : true,
      delivery_available:
        typeof shopRow.delivery_available === 'boolean' ? shopRow.delivery_available : true,
      pickup_address: asString(shopRow.pickup_address),
      map_lat:
        typeof shopRow.map_lat === 'number' && Number.isFinite(shopRow.map_lat)
          ? shopRow.map_lat
          : shopRow.map_lat !== null && shopRow.map_lat !== undefined && shopRow.map_lat !== ''
          ? Number(shopRow.map_lat) || null
          : null,
      map_lng:
        typeof shopRow.map_lng === 'number' && Number.isFinite(shopRow.map_lng)
          ? shopRow.map_lng
          : shopRow.map_lng !== null && shopRow.map_lng !== undefined && shopRow.map_lng !== ''
          ? Number(shopRow.map_lng) || null
          : null,
      map_address: asString(shopRow.map_address),
      custom_subdomain: asString(shopRow.custom_subdomain),
      donate_qr_url: asString(shopRow.donate_qr_url),
      donate_upi: asString(shopRow.donate_upi),
      shop_status: (['SETUP', 'LIVE', 'LOCKED', 'PAUSED'].includes(
        asString(shopRow.shop_status).toUpperCase()
      )
        ? asString(shopRow.shop_status).toUpperCase()
        : 'LIVE') as ShopLifecycleStatus,
      platform_status: (['active', 'paused_billing', 'archived'].includes(
        asString(shopRow.platform_status).toLowerCase()
      )
        ? asString(shopRow.platform_status).toLowerCase()
        : 'active') as PlatformStatus,
      renewal_date:
        typeof shopRow.renewal_date === 'string' && shopRow.renewal_date.trim()
          ? shopRow.renewal_date
          : null,
      deletion_requested_at:
        typeof shopRow.deletion_requested_at === 'string' &&
        shopRow.deletion_requested_at.trim()
          ? shopRow.deletion_requested_at
          : null,
      deletion_request_reason:
        typeof shopRow.deletion_request_reason === 'string' &&
        shopRow.deletion_request_reason.trim()
          ? shopRow.deletion_request_reason
          : null,
      open_time: asString(shopRow.open_time) || '09:00',
      close_time: asString(shopRow.close_time) || '20:00',
      closed_days: Array.isArray(shopRow.closed_days)
        ? (shopRow.closed_days as string[])
        : typeof shopRow.closed_days === 'string' && shopRow.closed_days.trim()
        ? shopRow.closed_days.split(',').map((d) => d.trim()).filter(Boolean)
        : [],
      is_locked: Boolean(shopRow.is_locked),
      locked_at: typeof shopRow.locked_at === 'string' ? shopRow.locked_at : null,
      reopen_at:
        typeof shopRow.reopen_at === 'string' && shopRow.reopen_at.trim()
          ? shopRow.reopen_at
          : null,
      closed_reason:
        typeof shopRow.closed_reason === 'string' && shopRow.closed_reason.trim()
          ? shopRow.closed_reason
          : null,
      allow_preorder: Boolean(shopRow.allow_preorder),
      preorder_note:
        typeof shopRow.preorder_note === 'string' && shopRow.preorder_note.trim()
          ? shopRow.preorder_note
          : null,
      is_verified: Boolean(shopRow.is_verified),
      verified_by_tribal_harvest: Boolean(shopRow.verified_by_tribal_harvest),
      village: asString(shopRow.village),
      invite_code_used: asString(shopRow.invite_code_used),
      shop_type: (['Food', 'General', 'Craft', 'Farm', 'Bakery'].includes(asString(shopRow.shop_type))
        ? asString(shopRow.shop_type)
        : 'General') as ShopType,
      fssai_number: asString(shopRow.fssai_number),
      watermark_enabled: Boolean(shopRow.watermark_enabled),
      warning_count: Math.max(0, Number(shopRow.warning_count) || 0),
      plan: dbPlan,
      product_limit: effectiveLimit,
      items,
    };

    return {
      status: 'ok',
      data: {
        shopId,
        slug: asString(shopRow.slug, cleanSlug),
        config,
        // password_hash is NEVER fetched to the client; auth runs via Edge Function
        passwordHash: null,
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
 * Server-side password verification via Supabase Edge Function `verify-shop-password`.
 * NEVER fetches or compares password_hash on the frontend.
 */
export async function verifyShopPassword(
  input: string,
  _storedHash: string | null,
  slug?: string
): Promise<boolean> {
  if (!input || !slug || !isSupabaseConfigured || !supabase) {
    return false;
  }

  try {
    const { data, error } = await supabase.functions.invoke('verify-shop-password', {
      body: { slug: slug.trim().toLowerCase(), password: input },
    });
    if (error || !data) {
      console.error('[Auth] Edge Function verify-shop-password failed:', error);
      return false;
    }
    return Boolean((data as { ok?: boolean }).ok);
  } catch (err) {
    console.error('[Auth] Unexpected verify error:', err);
    return false;
  }
}

function toNullable(val: string | undefined | null): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isValidUuid(id: string): boolean {
  if (!id || id.startsWith('item-')) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export interface SaveShopOptions {
  /** When true, updates ONLY the `products` table and never sends an UPDATE to `shops`. */
  productsOnly?: boolean;
}

/**
 * Fetches the authenticated shop's `whatsapp` number via SECURITY DEFINER RPC
 * (since `public_shops` omits `whatsapp` for privacy). Returns '' if RPC is unavailable.
 */
export async function getShopWhatsappAdmin(
  shopId: string,
  adminPassword: string
): Promise<string> {
  if (!isSupabaseConfigured || !supabase || !shopId || !adminPassword) {
    return '';
  }
  try {
    const { data, error } = await supabase.rpc('get_shop_whatsapp_admin', {
      p_shop_id: shopId,
      p_password: adminPassword,
    });
    if (error || !data || typeof data !== 'object') return '';
    const r = data as { ok?: boolean; whatsapp?: string | null };
    return r.ok && typeof r.whatsapp === 'string' ? r.whatsapp.trim() : '';
  } catch {
    return '';
  }
}

/**
 * Persists shop metadata and products back to Supabase (called from /shop/:slug/admin Save Changes).
 * - Never sends `whatsapp: null` or `whatsapp: ''` (omits `whatsapp` and `name` when empty).
 * - When `options.productsOnly` is true, skips updating `shops` completely.
 */
export async function saveShopToSupabase(
  shopId: string,
  config: ShopConfig,
  newPassword?: string,
  options?: SaveShopOptions
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    const message = 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.';
    console.error('[Supabase] Save failed:', message);
    return { error: message };
  }

  if (!options?.productsOnly) {
    const cleanName = toNullable(config.shop_name);
    const cleanWhatsapp = toNullable(config.whatsapp_number);

    const payload: Record<string, string | number | boolean | null> = {
      shop_photo: toNullable(config.shop_photo),
      delivery_note: toNullable(config.delivery_note),
      status_text: toNullable(config.top_offer),
      location: toNullable(config.town),
      upi_id: toNullable(config.upi_id),
      delivery_fee: Math.max(0, Number(config.delivery_fee) || 0),
      free_delivery_above: Math.max(0, Number(config.free_delivery_above) || 0),
      delivery_areas: toNullable(config.delivery_areas),
      delivery_time: toNullable(config.delivery_time),
      pickup_available: Boolean(config.pickup_available),
      delivery_available: Boolean(config.delivery_available),
      pickup_address: toNullable(config.pickup_address),
      map_lat: config.map_lat,
      map_lng: config.map_lng,
      map_address: toNullable(config.map_address),
      donate_qr_url: toNullable(config.donate_qr_url),
      donate_upi: toNullable(config.donate_upi),
      shop_status: config.shop_status,
      open_time: config.open_time || '09:00',
      close_time: config.close_time || '20:00',
      closed_days: (config.closed_days || []).join(','),
      is_locked: Boolean(config.is_locked),
      locked_at: config.locked_at,
      reopen_at: config.reopen_at ?? null,
      closed_reason: toNullable(config.closed_reason),
      allow_preorder: Boolean(config.allow_preorder),
      preorder_note: toNullable(config.preorder_note),
      village: toNullable(config.village),
      shop_type: config.shop_type,
      fssai_number: toNullable(config.fssai_number),
      watermark_enabled: Boolean(config.watermark_enabled),
    };

    // Never send NULL or empty string for NOT NULL columns (`name`, `whatsapp`).
    if (cleanName) {
      payload.name = cleanName;
    }
    if (cleanWhatsapp) {
      payload.whatsapp = cleanWhatsapp;
    }

    if (newPassword && newPassword.trim().length > 0) {
      payload.password_hash = newPassword.trim();
    }

    // Update shops row; if an optional column is missing in schema cache, strip it and retry
    let remaining = { ...payload };
    let shopError: { message: string } | null = null;

    for (let attempt = 0; attempt < Object.keys(payload).length; attempt++) {
      const { error } = await supabase.from('shops').update(remaining).eq('id', shopId);
      if (!error) {
        shopError = null;
        break;
      }
      const missingMatch = error.message.match(/Could not find the '([^']+)' column/i);
      if (missingMatch && missingMatch[1] in remaining) {
        console.warn(`[Supabase] Column '${missingMatch[1]}' missing in shops table, omitting.`);
        const nextRemaining = { ...remaining };
        delete nextRemaining[missingMatch[1]];
        remaining = nextRemaining;
        if (Object.keys(remaining).length === 0) {
          shopError = null;
          break;
        }
        continue;
      }
      shopError = error;
      break;
    }

    if (shopError) {
      console.error('[Supabase] Error updating shop:', shopError);
      return { error: shopError.message };
    }
  }

  const enforcedLimit = Math.max(PLAN_LIMITS[config.plan], config.items.length);
  const allowedItems = config.items.slice(0, enforcedLimit);

  const { error: deleteError } = await supabase.from('products').delete().eq('shop_id', shopId);
  if (deleteError) {
    console.error('[Supabase] Error clearing products:', deleteError);
    return { error: deleteError.message };
  }

  if (allowedItems.length > 0) {
    const buildRows = (useUnitCol: boolean, includeExtras: boolean) =>
      allowedItems.map((item, index) => {
        const stockQty = Math.max(0, Number(item.stock_qty) || 0);
        const trackStock = item.track_stock !== false;
        const base: Record<string, unknown> = {
          shop_id: shopId,
          name: item.name,
          price: item.price,
          photo: toNullable(item.photo),
          in_stock: trackStock ? stockQty > 0 && item.in_stock : item.in_stock,
          sort_order: index,
        };
        if (useUnitCol) {
          base.unit = item.size;
        } else {
          base.size = item.size;
        }
        if (includeExtras) {
          base.stock_qty = stockQty;
          base.track_stock = trackStock;
          base.offer_type = item.offer_type || 'none';
          base.offer_value = Math.max(0, Number(item.offer_value) || 0);
        }
        // Only send id if it is a real UUID from Supabase; otherwise let Supabase generate one
        if (isValidUuid(item.id)) {
          base.id = item.id;
        }
        return base;
      });

    let useUnitCol = true;
    let includeExtras = true;
    let insertError: { message: string } | null = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await supabase.from('products').insert(buildRows(useUnitCol, includeExtras));
      if (!res.error) {
        insertError = null;
        break;
      }
      if (/Could not find the 'unit' column/i.test(res.error.message) && useUnitCol) {
        useUnitCol = false;
        continue;
      }
      if (
        /Could not find the '(stock_qty|track_stock|offer_type|offer_value)' column/i.test(
          res.error.message
        ) &&
        includeExtras
      ) {
        console.warn('[Supabase] Optional stock/offer columns missing; retrying base insert.');
        includeExtras = false;
        continue;
      }
      insertError = res.error;
      break;
    }

    if (insertError) {
      console.error('[Supabase] Error inserting products:', insertError);
      return { error: insertError.message };
    }
  }

  return { error: null };
}

/**
 * Checks if a shop slug is already taken in Supabase.
 */
export async function checkSlugAvailable(
  slug: string
): Promise<{ available: boolean; error: string | null }> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return { available: false, error: null };
  if (!isSupabaseConfigured || !supabase) {
    return {
      available: false,
      error: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.',
    };
  }
  const { data, error } = await supabase
    .from('shops')
    .select('id')
    .eq('slug', cleanSlug)
    .maybeSingle();

  if (error) {
    console.error('[Supabase] Slug check error:', error);
    return { available: false, error: error.message };
  }
  return { available: !data, error: null };
}

export interface ApprovedInvitePrefill {
  code: string;
  shopName: string;
  ownerName: string;
  town: string;
  /** Normalized Indian WhatsApp number with 91 prefix (e.g. 919862XXXXXX) */
  whatsapp: string;
}

/**
 * Normalizes a 10-digit Indian phone number consistently with the `91` prefix.
 */
export function normalizeIndianWhatsApp(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length >= 10) return `91${digits.slice(-10)}`;
  return digits;
}

/**
 * Fetches approved seller details for an active MS-XXXXXX invite code via RPC
 * so /join can pre-fill shopName, ownerName, town, and whatsapp accurately.
 */
export async function lookupApprovedInviteByCode(
  code: string
): Promise<{ ok: true; data: ApprovedInvitePrefill } | { ok: false; error: string }> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) return { ok: false, error: 'Invite code is required.' };
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Supabase not configured.' };
  }

  try {
    const { data, error } = await supabase.rpc('get_invite_request_by_code', {
      p_code: cleanCode,
    });
    if (error || !data || typeof data !== 'object') {
      return { ok: false, error: error?.message || 'Invite lookup unavailable.' };
    }
    const res = data as {
      ok?: boolean;
      error?: string;
      code?: string;
      shop_name?: string;
      owner_name?: string;
      town?: string;
      whatsapp?: string;
    };
    if (!res.ok) {
      return { ok: false, error: res.error || 'Invalid or used invite code.' };
    }
    return {
      ok: true,
      data: {
        code: asString(res.code, cleanCode),
        shopName: asString(res.shop_name),
        ownerName: asString(res.owner_name),
        town: asString(res.town),
        whatsapp: normalizeIndianWhatsApp(asString(res.whatsapp)),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invite lookup failed.',
    };
  }
}

/**
 * Creates a new Free-plan shop in Supabase `shops` table.
 * Includes anti-clone duplicate phone check & invite code validation.
 */
export async function createShopInSupabase(params: {
  shopName: string;
  slug: string;
  whatsapp10: string;
  password: string;
  ownerName?: string;
  village?: string;
  shopType?: ShopType;
  fssaiNumber?: string;
  inviteCode?: string;
  shopPhoto?: string;
}): Promise<{ ok: true; slug: string } | { ok: false; error: string }> {
  if (!isSupabaseConfigured || !supabase) {
    const message = 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.';
    console.error('[Supabase] Create shop failed:', message);
    return { ok: false, error: message };
  }

  const cleanSlug = params.slug.trim().toLowerCase();
  const avail = await checkSlugAvailable(cleanSlug);
  if (avail.error) return { ok: false, error: avail.error };
  if (!avail.available) return { ok: false, error: 'Taken, try another' };

  const whatsappFull = normalizeIndianWhatsApp(params.whatsapp10);

  // Anti-clone: block same phone creating a 2nd shop without admin approval
  const { data: existingPhone } = await supabase
    .from('shops')
    .select('id, slug')
    .eq('whatsapp', whatsappFull)
    .maybeSingle();

  if (existingPhone) {
    return {
      ok: false,
      error:
        'This WhatsApp number already has a shop. Contact admin if you need approval for a second shop.',
    };
  }

  // Hash password with SHA-256 so plain text is not stored on new shops
  const passwordHash = await sha256Hex(params.password);

  // Strict security: verify invite code & create shop atomically ONLY through create_shop_with_invite RPC.
  // NEVER query invite_codes directly via anon SELECT or insert directly into shops.
  const cleanInviteCode = params.inviteCode?.trim().toUpperCase() || '';
  if (!cleanInviteCode) {
    return {
      ok: false,
      error: 'Invite Code is required. No code? Tap "Request Invite" to get one.',
    };
  }

  try {
    const baseArgs = {
      p_slug: cleanSlug,
      p_name: params.shopName.trim(),
      p_whatsapp: whatsappFull,
      p_password_hash: passwordHash,
      p_invite_code: cleanInviteCode,
      p_village: params.village?.trim() || 'Chumoukedima',
      p_shop_type: params.shopType || 'General',
      p_fssai_number: params.fssaiNumber?.trim() || null,
      p_shop_photo: params.shopPhoto?.trim() || null,
    };

    // Pass seller's chosen password into HQ-only `initial_password` column
    // (with safe fallback if DB RPC hasn't been updated with the 10th arg yet)
    let { data: rpcData, error: rpcErr } = await supabase.rpc('create_shop_with_invite', {
      ...baseArgs,
      p_initial_password: params.password,
    });

    if (rpcErr && /function.*create_shop_with_invite|p_initial_password/i.test(rpcErr.message)) {
      const retry = await supabase.rpc('create_shop_with_invite', baseArgs);
      rpcData = retry.data;
      rpcErr = retry.error;
    }

    if (rpcErr) {
      return { ok: false, error: rpcErr.message || 'Could not verify invite code or create shop.' };
    }

    if (rpcData && typeof rpcData === 'object') {
      const res = rpcData as { ok?: boolean; shop_id?: string; slug?: string; error?: string };
      if (res.ok) {
        const finalSlug = res.slug || cleanSlug;
        const phone10 = params.whatsapp10.replace(/\D/g, '').slice(-10);
        const ownerName = params.ownerName?.trim() || params.shopName.trim();
        const ownerAddress = params.village?.trim() || 'Chumoukedima';

        // Best-effort auto-fill of owner profile fields on registration
        try {
          let createdShopId = res.shop_id || null;
          if (!createdShopId) {
            const { data: lookup } = await supabase
              .from('shops')
              .select('id')
              .eq('slug', finalSlug)
              .maybeSingle<{ id: string }>();
            createdShopId = lookup?.id || null;
          }
          if (createdShopId) {
            const recoveryCode =
              cleanInviteCode || `MS-${Math.floor(1000 + Math.random() * 9000)}`;
            await saveOwnerProfileSection(createdShopId, {
              owner_name: ownerName || null,
              owner_phone: phone10 || null,
              owner_address: ownerAddress || null,
              invite_code: recoveryCode,
            });
          }
        } catch {
          // Non-blocking: shop creation already succeeded via RPC
        }

        return { ok: true, slug: finalSlug };
      }
      if (res.error) {
        return { ok: false, error: res.error };
      }
    }

    return { ok: false, error: 'Could not verify invite code. Please check your code and try again.' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invite verification failed.';
    return { ok: false, error: message };
  }
}

export function generateOrderCode(slug: string): string {
  const parts = slug
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  let prefix = 'OR';
  if (parts.length >= 2) {
    prefix = `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  } else if (parts.length === 1) {
    prefix = parts[0].slice(0, 2).toUpperCase().padEnd(2, 'X');
  }
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${num}`;
}

function normalizePhone10(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function mapOrderRow(
  row: Record<string, unknown>,
  shopMap?: Map<string, { name: string; slug: string }>
): DbOrderRecord {
  const shopId = asString(row.shop_id);
  const shopInfo = shopMap?.get(shopId);
  const rowSlug = asString(row.shop_slug);
  const itemsRaw = Array.isArray(row.items) ? (row.items as OrderItemSummary[]) : [];
  return {
    id: asString(row.id),
    shop_id: shopId,
    shop_name: shopInfo?.name || asString(row.shop_name) || '',
    shop_slug: rowSlug || shopInfo?.slug || '',
    order_code: asString(row.order_code, 'ORD-0000'),
    buyer_name: asString(row.buyer_name),
    buyer_phone: asString(row.buyer_phone),
    buyer_address: asString(row.buyer_address),
    items: itemsRaw,
    total: Number(row.total) || 0,
    status: (asString(row.status, 'Pending') as BuyerOrderStatus) || 'Pending',
    is_preorder: Boolean(row.is_preorder) || asString(row.status) === 'Pre-Order',
    expected_reopen_at:
      typeof row.expected_reopen_at === 'string' && row.expected_reopen_at.trim()
        ? row.expected_reopen_at
        : null,
    created_at: asString(row.created_at),
  };
}

/**
 * Inserts a new buyer order into Supabase `orders` table.
 * Attempts to store `shop_slug` as well (falls back gracefully if column not yet added).
 */
export async function createOrderInSupabase(params: {
  shopId: string;
  shopSlug: string;
  buyerName: string;
  buyerPhone: string;
  buyerAddress: string;
  items: OrderItemSummary[];
  total: number;
}): Promise<{ ok: true; order: DbOrderRecord } | { ok: false; error: string }> {
  if (!isSupabaseConfigured || !supabase) {
    const message = 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.';
    console.error('[Supabase] Create order failed:', message);
    return { ok: false, error: message };
  }

  const orderCode = generateOrderCode(params.shopSlug);
  const phone10 = normalizePhone10(params.buyerPhone);

  // Try server-side Edge Function / RPC `create_order_secure` first (ignores client price!)
  try {
    const fulfilmentMode = /^pickup/i.test(params.buyerAddress.trim()) ? 'Pickup' : 'Delivery';
    const edgeRes = await supabase.functions.invoke('create-order-secure', {
      body: {
        shop_slug: params.shopSlug,
        items: params.items.map((i) => ({ product_id: i.id, qty: i.qty })),
        buyer_name: params.buyerName.trim(),
        buyer_phone: phone10,
        buyer_address: params.buyerAddress.trim(),
        fulfilment_mode: fulfilmentMode,
        client_total: params.total,
      },
    });
    const edgeData = edgeRes.data as {
      ok?: boolean;
      error?: string;
      order_id?: string;
      order_code?: string;
      total?: number;
      status?: BuyerOrderStatus;
      is_preorder?: boolean;
      expected_reopen_at?: string | null;
      items?: OrderItemSummary[];
    } | null;

    if (!edgeRes.error && edgeData?.ok) {
      return {
        ok: true,
        order: {
          id: edgeData.order_id || '',
          shop_id: params.shopId,
          shop_slug: params.shopSlug,
          order_code: edgeData.order_code || orderCode,
          buyer_name: params.buyerName.trim(),
          buyer_phone: phone10,
          buyer_address: params.buyerAddress.trim(),
          items: edgeData.items || params.items,
          total: Number(edgeData.total) || params.total,
          status: edgeData.status || (edgeData.is_preorder ? 'Pre-Order' : 'Pending'),
          is_preorder: Boolean(edgeData.is_preorder),
          expected_reopen_at: edgeData.expected_reopen_at ?? null,
          created_at: new Date().toISOString(),
        },
      };
    }

    if (edgeData && edgeData.ok === false && edgeData.error) {
      return { ok: false, error: edgeData.error };
    }
  } catch {
    // Edge Function not yet deployed — try Postgres RPC `create_order_secure` directly
  }

  try {
    const fulfilmentMode = /^pickup/i.test(params.buyerAddress.trim()) ? 'Pickup' : 'Delivery';
    const { data: rpcData, error: rpcErr } = await supabase.rpc('create_order_secure', {
      p_shop_slug: params.shopSlug,
      p_items: params.items.map((i) => ({ product_id: i.id, qty: i.qty })),
      p_buyer_name: params.buyerName.trim(),
      p_buyer_phone: phone10,
      p_buyer_address: params.buyerAddress.trim(),
      p_fulfilment_mode: fulfilmentMode,
    });
    if (!rpcErr && rpcData && typeof rpcData === 'object') {
      const r = rpcData as {
        ok?: boolean;
        error?: string;
        order_id?: string;
        order_code?: string;
        total?: number;
        status?: BuyerOrderStatus;
        is_preorder?: boolean;
        expected_reopen_at?: string | null;
        items?: OrderItemSummary[];
      };
      if (r.ok) {
        return {
          ok: true,
          order: {
            id: r.order_id || '',
            shop_id: params.shopId,
            shop_slug: params.shopSlug,
            order_code: r.order_code || orderCode,
            buyer_name: params.buyerName.trim(),
            buyer_phone: phone10,
            buyer_address: params.buyerAddress.trim(),
            items: r.items || params.items,
            total: Number(r.total) || params.total,
            status: r.status || (r.is_preorder ? 'Pre-Order' : 'Pending'),
            is_preorder: Boolean(r.is_preorder),
            expected_reopen_at: r.expected_reopen_at ?? null,
            created_at: new Date().toISOString(),
          },
        };
      }
      if (r.error) return { ok: false, error: r.error };
    }
  } catch {
    // RPC not yet applied in Supabase SQL Editor — return explicit security error
  }

  return {
    ok: false,
    error: 'Secure order endpoint not deployed. Run 20261223_backend_lockdown.sql in Supabase.',
  };
}

/**
 * Securely tracks a single order via Supabase RPC `track_order_secure`.
 * Requires BOTH exact order_code AND full 10-digit phone number.
 * Never queries `orders` directly with anon SELECT by phone alone.
 */
export async function trackOrderSecure(
  orderCodeRaw: string,
  phoneRaw: string
): Promise<{ ok: true; orders: DbOrderRecord[] } | { ok: false; error: string }> {
  if (!isSupabaseConfigured || !supabase) {
    const message = 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.';
    console.error('[Supabase] Track orders failed:', message);
    return { ok: false, error: message };
  }

  const cleanCode = orderCodeRaw.trim().toUpperCase();
  const phone10 = normalizePhone10(phoneRaw);

  if (!cleanCode) {
    return { ok: false, error: 'Please enter your exact Order Code.' };
  }
  if (phone10.length !== 10) {
    return { ok: false, error: 'Please enter your full 10-digit phone number.' };
  }

  try {
    const { data, error } = await supabase.rpc('track_order_secure', {
      p_order_code: cleanCode,
      p_phone: phone10,
    });

    if (error) {
      console.error('[Supabase] track_order_secure RPC error:', error);
      return {
        ok: false,
        error:
          'Order tracking service is temporarily unavailable. Please run the latest SQL migration or contact the seller on WhatsApp.',
      };
    }

    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    return { ok: true, orders: rows.map((row) => mapOrderRow(row)) };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not track order.';
    return { ok: false, error: message };
  }
}

/**
 * Deprecated: phone-only order lookup is disabled for buyer privacy.
 * Always use `trackOrderSecure(orderCode, phone)`.
 */
export async function getOrdersByBuyerPhone(
  _phoneRaw: string
): Promise<{ ok: true; orders: DbOrderRecord[] } | { ok: false; error: string }> {
  return {
    ok: false,
    error: 'Both Order Code and full 10-digit phone number are required to track an order.',
  };
}

/**
 * Fetches all orders for a specific shop, newest first (Seller Admin Dashboard / Orders / CRM).
 * Calls the SECURITY DEFINER RPC `get_shop_orders_admin` which verifies the shop admin
 * password and keeps direct anon SELECT on `public.orders` revoked.
 */
export async function getOrdersByShopId(
  shopId: string,
  adminPassword?: string
): Promise<{ ok: true; orders: DbOrderRecord[] } | { ok: false; error: string }> {
  const friendlyError = 'Unable to load orders right now. Please tap Refresh or log in again.';
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: friendlyError };
  }

  if (!adminPassword || !adminPassword.trim()) {
    return { ok: false, error: friendlyError };
  }

  try {
    const { data, error } = await supabase.rpc('get_shop_orders_admin', {
      p_shop_id: shopId,
      p_password: adminPassword,
    });

    if (error) {
      console.error('[Supabase] Error fetching shop orders via RPC:', error);
      return { ok: false, error: friendlyError };
    }

    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    return { ok: true, orders: rows.map((row) => mapOrderRow(row)) };
  } catch (err) {
    console.error('[Supabase] Unexpected error fetching shop orders:', err);
    return { ok: false, error: friendlyError };
  }
}

/**
 * Updates an order status in Supabase via secure admin RPC when credential is provided,
 * with calm user-friendly error handling.
 */
export async function updateOrderStatusInSupabase(
  orderId: string,
  status: BuyerOrderStatus,
  shopId?: string | null,
  adminPassword?: string
): Promise<{ error: string | null }> {
  const friendlyError = 'Unable to update order status right now. Please tap Refresh or log in again.';
  if (!isSupabaseConfigured || !supabase) {
    return { error: friendlyError };
  }

  if (shopId && adminPassword) {
    const { error } = await supabase.rpc('update_order_status_admin', {
      p_shop_id: shopId,
      p_password: adminPassword,
      p_order_id: orderId,
      p_status: status,
    });
    if (error) {
      console.error('[Supabase] Error updating order status via RPC:', error);
      return { error: friendlyError };
    }
    return { error: null };
  }

  const { error } = await supabase.from('orders').update({ status }).eq('id', orderId);
  if (error) {
    console.error('[Supabase] Error updating order status:', error);
    return { error: friendlyError };
  }
  return { error: null };
}

export interface CustomerNoteRecord {
  shop_slug: string;
  phone: string;
  note: string;
  updated_at?: string;
}

/**
 * Fetches CRM customer notes for a shop from `customer_notes` table.
 */
export async function getCustomerNotes(
  shopSlug: string
): Promise<{ ok: true; notes: Record<string, string> } | { ok: false; error: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.' };
  }

  const { data, error } = await supabase
    .from('customer_notes')
    .select('shop_slug, phone, note, updated_at')
    .eq('shop_slug', shopSlug);

  if (error) {
    console.warn('[Supabase] customer_notes fetch warning:', error.message);
    return { ok: false, error: error.message };
  }

  const map: Record<string, string> = {};
  if (Array.isArray(data)) {
    for (const row of data as CustomerNoteRecord[]) {
      if (row.phone) {
        map[row.phone] = row.note || '';
      }
    }
  }
  return { ok: true, notes: map };
}

/**
 * Saves or updates a CRM note for a customer phone in `customer_notes`.
 */
export async function saveCustomerNote(
  shopSlug: string,
  phone: string,
  note: string
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.' };
  }

  const cleanPhone = normalizePhone10(phone);
  const { error } = await supabase.from('customer_notes').upsert(
    {
      shop_slug: shopSlug,
      phone: cleanPhone,
      note: note.trim(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'shop_slug,phone' }
  );

  if (error) {
    console.error('[Supabase] Error saving customer note:', error);
    return { error: error.message };
  }
  return { error: null };
}

/**
 * Reduces stock_qty LIVE in Supabase when owner taps Order Confirmed.
 * If stock hits 0, auto-marks product out of stock (in_stock = false).
 */
export async function reduceStockForOrder(items: OrderItemSummary[]): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  for (const item of items) {
    if (!item.id || !isValidUuid(item.id)) continue;
    const { data, error } = await supabase
      .from('products')
      .select('id, stock_qty, track_stock')
      .eq('id', item.id)
      .maybeSingle<{ id: string; stock_qty?: number | null; track_stock?: boolean | null }>();

    if (error || !data) continue;
    if (data.track_stock === false) continue;
    if (data.stock_qty === undefined || data.stock_qty === null) continue;

    const currentQty = Math.max(0, Number(data.stock_qty) || 0);
    const orderedQty = Math.max(1, Number(item.qty) || 1);
    const nextQty = Math.max(0, currentQty - orderedQty);

    await supabase
      .from('products')
      .update({
        stock_qty: nextQty,
        in_stock: nextQty > 0,
      })
      .eq('id', item.id);
  }
}

export interface OwnerProfileData {
  owner_name: string;
  owner_phone: string;
  owner_address: string;
  bank_account: string;
  bank_ifsc: string;
  bank_name: string;
  upi_id: string;
  gst_number: string;
  trade_licence: string;
  fssai_number: string;
  session_minutes: number;
}

/**
 * ADMIN-ONLY fetch: Sensitive owner/bank/GST/licence fields are NEVER loaded by the customer storefront.
 */
/**
 * Submits a seller-initiated shop deletion request via `request_shop_deletion` RPC.
 * Verifies the shop admin password and sets `deletion_requested_at` + optional reason
 * without hard-deleting the shop.
 */
export async function requestShopDeletion(
  shopId: string,
  adminPassword: string,
  reason?: string
): Promise<{ ok: true; requestedAt: string } | { ok: false; error: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Unable to submit request right now. Please try again.' };
  }
  if (!adminPassword.trim()) {
    return { ok: false, error: 'Please enter your admin password to confirm.' };
  }

  try {
    const { data, error } = await supabase.rpc('request_shop_deletion', {
      p_shop_id: shopId,
      p_password: adminPassword,
      p_reason: (reason || '').trim() || null,
    });

    if (error) {
      console.error('[Supabase] request_shop_deletion error:', error);
      return { ok: false, error: 'Unable to submit request right now. Please contact support.' };
    }

    const res = data as { ok?: boolean; error?: string; deletion_requested_at?: string } | null;
    if (!res?.ok) {
      return { ok: false, error: res?.error || 'Could not submit deletion request.' };
    }

    return {
      ok: true,
      requestedAt: res.deletion_requested_at || new Date().toISOString(),
    };
  } catch (err) {
    console.error('[Supabase] request_shop_deletion unexpected error:', err);
    return { ok: false, error: 'Unable to submit request right now. Please try again.' };
  }
}

export interface ShopSubscriptionData {
  plan: PlanTier;
  activatedAt: string | null;
  introEndsAt: string | null;
  renewalDate: string | null;
  platformStatus: PlatformStatus;
  invite_code?: string | null;
  pendingPaymentUtr: string | null;
  pendingPaymentPlan: string | null;
  pendingPaymentAmount: number | null;
  pendingPaymentAt: string | null;
  pinToSkyHero?: boolean;
  skyHeroPinnedUntil?: string | null;
  pendingHeroPinUtr?: string | null;
  pendingHeroPinDays?: number | null;
  pendingHeroPinAmount?: number | null;
}

export interface PlatformBillingSettings {
  payeeName: string;
  upiId: string;
  upiQrUrl: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  supportEmail: string;
}

export async function getShopSubscriptionAdmin(
  shopId: string,
  adminPassword: string
): Promise<{ ok: true; data: ShopSubscriptionData } | { ok: false; error: string }> {
  if (!isSupabaseConfigured || !supabase || !shopId || !adminPassword) {
    return { ok: false, error: 'Subscription lookup unavailable.' };
  }
  try {
    const { data, error } = await supabase.rpc('get_shop_subscription_admin', {
      p_shop_id: shopId,
      p_password: adminPassword,
    });
    if (error || !data || typeof data !== 'object') {
      return { ok: false, error: error?.message || 'Could not load subscription.' };
    }
    const r = data as Record<string, unknown>;
    if (!r.ok) {
      return { ok: false, error: asString(r.error, 'Could not load subscription.') };
    }
    return {
      ok: true,
      data: {
        plan: normalizePlan(r.plan),
        activatedAt: typeof r.activated_at === 'string' ? r.activated_at : null,
        introEndsAt: typeof r.intro_ends_at === 'string' ? r.intro_ends_at : null,
        renewalDate: typeof r.renewal_date === 'string' ? r.renewal_date : null,
        platformStatus: (['active', 'paused_billing', 'archived'].includes(
          asString(r.platform_status).toLowerCase()
        )
          ? asString(r.platform_status).toLowerCase()
          : 'active') as PlatformStatus,
        invite_code:
          typeof r.invite_code === 'string' && r.invite_code.trim()
            ? r.invite_code.trim().toUpperCase()
            : typeof r.invite_code_used === 'string' && r.invite_code_used.trim()
            ? r.invite_code_used.trim().toUpperCase()
            : null,
        pendingPaymentUtr:
          typeof r.pending_payment_utr === 'string' && r.pending_payment_utr.trim()
            ? r.pending_payment_utr
            : null,
        pendingPaymentPlan:
          typeof r.pending_payment_plan === 'string' && r.pending_payment_plan.trim()
            ? r.pending_payment_plan
            : null,
        pendingPaymentAmount:
          r.pending_payment_amount !== null && r.pending_payment_amount !== undefined
            ? Number(r.pending_payment_amount) || null
            : null,
        pendingPaymentAt:
          typeof r.pending_payment_submitted_at === 'string'
            ? r.pending_payment_submitted_at
            : typeof r.pending_payment_at === 'string'
            ? r.pending_payment_at
            : null,
        pinToSkyHero: Boolean(r.pin_to_sky_hero),
        skyHeroPinnedUntil:
          typeof r.sky_hero_pinned_until === 'string' && r.sky_hero_pinned_until.trim()
            ? r.sky_hero_pinned_until
            : null,
        pendingHeroPinUtr:
          typeof r.pending_hero_pin_utr === 'string' && r.pending_hero_pin_utr.trim()
            ? r.pending_hero_pin_utr
            : null,
        pendingHeroPinDays:
          r.pending_hero_pin_days !== null && r.pending_hero_pin_days !== undefined
            ? Number(r.pending_hero_pin_days) || null
            : null,
        pendingHeroPinAmount:
          r.pending_hero_pin_amount !== null && r.pending_hero_pin_amount !== undefined
            ? Number(r.pending_hero_pin_amount) || null
            : null,
      },
    };
  } catch {
    return { ok: false, error: 'Could not load subscription.' };
  }
}

export async function getPlatformBillingSettings(): Promise<PlatformBillingSettings> {
  const fallback: PlatformBillingSettings = {
    payeeName: 'Hornbill AI Studio / Tribal Harvest',
    upiId: '',
    upiQrUrl: '',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    supportEmail: 'hornbillaistudio@gmail.com',
  };
  if (!isSupabaseConfigured || !supabase) return fallback;

  try {
    const { data, error } = await supabase
      .from('platform_billing_settings')
      .select('payee_name, upi_id, upi_qr_url, bank_name, account_number, ifsc_code, support_email')
      .limit(1)
      .maybeSingle<Record<string, unknown>>();
    if (error || !data) return fallback;
    return {
      payeeName: asString(data.payee_name, fallback.payeeName),
      upiId: asString(data.upi_id),
      upiQrUrl: asString(data.upi_qr_url),
      bankName: asString(data.bank_name),
      accountNumber: asString(data.account_number),
      ifscCode: asString(data.ifsc_code),
      supportEmail: asString(data.support_email, fallback.supportEmail) || fallback.supportEmail,
    };
  } catch {
    return fallback;
  }
}

export async function submitShopPaymentClaim(params: {
  shopId: string;
  adminPassword: string;
  requestedPlan: string;
  amount: number;
  utr: string;
  note?: string;
}): Promise<{ ok: true; utr: string; submittedAt: string } | { ok: false; error: string }> {
  const cleanUtr = params.utr.trim().toUpperCase();
  if (cleanUtr.length < 6) {
    return { ok: false, error: 'Please enter a valid UPI UTR / Reference number (min 6 characters).' };
  }
  if (!isSupabaseConfigured || !supabase || !params.shopId || !params.adminPassword) {
    return { ok: false, error: 'Unable to submit payment claim right now. Please email hornbillaistudio@gmail.com.' };
  }

  try {
    const { data, error } = await supabase.rpc('submit_shop_payment_claim', {
      p_shop_id: params.shopId,
      p_password: params.adminPassword,
      p_plan_tier: params.requestedPlan,
      p_amount: params.amount,
      p_utr: cleanUtr,
      p_note: (params.note || '').trim() || null,
    });
    if (error || !data || typeof data !== 'object') {
      return {
        ok: false,
        error: 'Unable to submit right now. Please try again or email hornbillaistudio@gmail.com.',
      };
    }
    const r = data as {
      ok?: boolean;
      error?: string;
      pending_payment_submitted_at?: string;
      pending_payment_at?: string;
    };
    if (!r.ok) {
      return { ok: false, error: r.error || 'Could not submit payment claim.' };
    }
    return {
      ok: true,
      utr: cleanUtr,
      submittedAt:
        r.pending_payment_submitted_at || r.pending_payment_at || new Date().toISOString(),
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to submit right now. Please try again or email hornbillaistudio@gmail.com.',
    };
  }
}

export async function submitSkyHeroPinClaim(params: {
  shopId: string;
  adminPassword: string;
  days: number;
  amount: number;
  utr: string;
}): Promise<{ ok: true; utr: string } | { ok: false; error: string }> {
  const cleanUtr = params.utr.trim().toUpperCase();
  if (cleanUtr.length < 6) {
    return { ok: false, error: 'Please enter a valid UPI UTR / Transaction Reference number (min 6 characters).' };
  }
  if (!isSupabaseConfigured || !supabase || !params.shopId || !params.adminPassword) {
    return {
      ok: false,
      error: 'Unable to submit Hero Pin claim right now. Please email hornbillaistudio@gmail.com.',
    };
  }

  try {
    const { data, error } = await supabase.rpc('submit_sky_hero_pin_claim', {
      p_shop_id: params.shopId,
      p_password: params.adminPassword,
      p_days: params.days,
      p_amount: params.amount,
      p_utr: cleanUtr,
    });
    if (error || !data || typeof data !== 'object') {
      return {
        ok: false,
        error: 'Unable to submit right now. Please try again or email hornbillaistudio@gmail.com.',
      };
    }
    const r = data as { ok?: boolean; error?: string };
    if (!r.ok) {
      return { ok: false, error: r.error || 'Could not submit Hero Pin payment claim.' };
    }
    return { ok: true, utr: cleanUtr };
  } catch {
    return {
      ok: false,
      error: 'Unable to submit right now. Please try again or email hornbillaistudio@gmail.com.',
    };
  }
}

export async function getOwnerProfile(
  shopId: string
): Promise<{ ok: true; profile: OwnerProfileData } | { ok: false; error: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.' };
  }

  const { data, error } = await supabase
    .from('shops')
    .select(
      'id, name, owner_name, owner_phone, owner_address, bank_account, bank_ifsc, bank_name, upi_id, gst_number, trade_licence, fssai_number, session_minutes'
    )
    .eq('id', shopId)
    .maybeSingle<Record<string, unknown>>();

  if (error || !data) {
    console.error('[Supabase] Error fetching owner profile:', error);
    return { ok: false, error: error?.message || 'Profile not found.' };
  }

  const minsRaw = Number(data.session_minutes);
  const sessionMinutes = [5, 15, 30, 60].includes(minsRaw) ? minsRaw : 30;

  return {
    ok: true,
    profile: {
      owner_name: asString(data.owner_name),
      owner_phone: asString(data.owner_phone),
      owner_address: asString(data.owner_address),
      bank_account: asString(data.bank_account),
      bank_ifsc: asString(data.bank_ifsc),
      bank_name: asString(data.bank_name),
      upi_id: asString(data.upi_id),
      gst_number: asString(data.gst_number),
      trade_licence: asString(data.trade_licence),
      fssai_number: asString(data.fssai_number),
      session_minutes: sessionMinutes,
    },
  };
}

/**
 * ADMIN-ONLY update: saves a partial Owner Profile section to `shops`.
 * Strips missing optional columns automatically if SQL hasn't added them yet.
 */
export async function saveOwnerProfileSection(
  shopId: string,
  patch: Record<string, string | number | null>
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.' };
  }

  let remaining: Record<string, string | number | null> = { ...patch };
  for (let attempt = 0; attempt < Object.keys(patch).length; attempt++) {
    const { error } = await supabase.from('shops').update(remaining).eq('id', shopId);
    if (!error) return { error: null };

    const missingMatch = error.message.match(/Could not find the '([^']+)' column/i);
    if (missingMatch && missingMatch[1] in remaining) {
      console.warn(`[Supabase] Column '${missingMatch[1]}' missing in shops table, omitting.`);
      const next = { ...remaining };
      delete next[missingMatch[1]];
      remaining = next;
      if (Object.keys(remaining).length === 0) return { error: null };
      continue;
    }

    console.error('[Supabase] Error saving owner profile:', error);
    return { error: error.message };
  }
  return { error: null };
}

/**
 * ADMIN-ONLY password change: validates current password against Supabase before updating.
 * Stores SHA-256 hash in password_hash.
 */
export async function changeShopPassword(
  shopId: string,
  currentPassword: string,
  newPassword: string,
  storedHash: string | null,
  slug?: string
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.' };
  }

  const ok = await verifyShopPassword(currentPassword, storedHash, slug);
  if (!ok) {
    return { error: 'Current password is wrong.' };
  }

  const newHash = await sha256Hex(newPassword.trim());
  const { error } = await supabase
    .from('shops')
    .update({ password_hash: newHash })
    .eq('id', shopId);

  if (error) {
    console.error('[Supabase] Error updating password:', error);
    return { error: error.message };
  }
  return { error: null };
}

/**
 * Customer anti-scam guard: counts pending unconfirmed orders for a buyer phone.
 * Limit: 3 pending unconfirmed orders per phone.
 */
export async function countPendingOrdersByPhone(phoneRaw: string): Promise<number> {
  if (!isSupabaseConfigured || !supabase) return 0;
  const phone10 = normalizePhone10(phoneRaw);
  if (phone10.length !== 10) return 0;
  const { count, error } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('buyer_phone', phone10)
    .in('status', ['Pending', 'Pending-Callback']);
  if (error || typeof count !== 'number') return 0;
  return count;
}

/**
 * Invite code verification (fair invite-only onboarding).
 */
export async function verifyInviteCode(
  codeRaw: string
): Promise<{ valid: boolean; reason?: string; village?: string }> {
  const code = codeRaw.trim().toUpperCase();
  if (!code) return { valid: false, reason: 'Please enter an Invite Code or Request Invite.' };
  if (!isSupabaseConfigured || !supabase) {
    return { valid: false, reason: 'Supabase is not configured.' };
  }

  const { data, error } = await supabase
    .from('invite_codes')
    .select('code, village, max_uses, used_count, is_active')
    .eq('code', code)
    .maybeSingle<InviteCodeRecord>();

  if (error) {
    console.warn('[Supabase] invite_codes check error:', error.message);
    return { valid: false, reason: 'Invite system not ready yet. Please use Request Invite.' };
  }
  if (!data) return { valid: false, reason: 'Invalid invite code. Request an invite below.' };
  if (!data.is_active) return { valid: false, reason: 'This invite batch is paused.' };
  if (data.used_count >= data.max_uses) {
    return { valid: false, reason: 'This invite code has reached its usage limit.' };
  }
  return { valid: true, village: data.village };
}

export async function getInviteCodes(): Promise<InviteCodeRecord[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('invite_codes')
    .select('*')
    .order('created_at', { ascending: false });
  if (error || !Array.isArray(data)) return [];
  return data as InviteCodeRecord[];
}

export async function createInviteCode(params: {
  code: string;
  village: string;
  maxUses: number;
  invitedBy?: string;
}): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Supabase not configured.' };
  const { error } = await supabase.from('invite_codes').insert({
    code: params.code.trim().toUpperCase(),
    village: params.village.trim(),
    max_uses: Math.max(1, params.maxUses),
    used_count: 0,
    is_active: true,
    invited_by: params.invitedBy || null,
  });
  return { error: error ? error.message : null };
}

export async function toggleInviteCodeActive(
  code: string,
  isActive: boolean
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Supabase not configured.' };
  const { error } = await supabase
    .from('invite_codes')
    .update({ is_active: isActive })
    .eq('code', code);
  return { error: error ? error.message : null };
}

export async function submitInviteRequest(params: {
  name: string;
  village: string;
  whatTheySell: string;
  phone: string;
}): Promise<{ requestId: string; error: string | null }> {
  const clientRequestId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  if (!isSupabaseConfigured || !supabase) {
    return { requestId: clientRequestId, error: 'Supabase not configured.' };
  }
  const { error } = await supabase.from('invite_requests').insert({
    name: params.name.trim(),
    village: params.village.trim(),
    what_they_sell: params.whatTheySell.trim(),
    phone: normalizePhone10(params.phone),
    status: 'PENDING',
  });
  return {
    requestId: clientRequestId.replace(/-/g, '').slice(0, 8).toUpperCase(),
    error: error ? error.message : null,
  };
}

export async function getInviteRequests(): Promise<InviteRequestRecord[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('invite_requests')
    .select('*')
    .order('created_at', { ascending: false });
  if (error || !Array.isArray(data)) return [];
  return data as InviteRequestRecord[];
}

export async function approveInviteRequest(
  req: InviteRequestRecord
): Promise<{ code?: string; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Supabase not configured.' };
  const prefix = (req.village || 'SHOP')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || 'SHOP';
  const code = `${prefix}-${Math.floor(10 + Math.random() * 90)}`;

  const { error: invErr } = await createInviteCode({
    code,
    village: req.village,
    maxUses: 1,
    invitedBy: 'admin-approved',
  });
  if (invErr) return { error: invErr };

  const { error: updErr } = await supabase
    .from('invite_requests')
    .update({ status: 'Approved', generated_code: code })
    .eq('id', req.id);
  if (updErr) return { error: updErr.message };

  return { code, error: null };
}

export async function submitShopReport(params: {
  shopId: string;
  shopSlug: string;
  reason: string;
  reporterPhone?: string;
}): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Supabase not configured.' };
  const { error } = await supabase.from('shop_reports').insert({
    shop_id: params.shopId,
    shop_slug: params.shopSlug,
    reason: params.reason.trim(),
    reporter_phone: params.reporterPhone ? normalizePhone10(params.reporterPhone) : null,
  });
  return { error: error ? error.message : null };
}

export async function getShopReports(shopId: string): Promise<ShopReportRecord[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('shop_reports')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false });
  if (error || !Array.isArray(data)) return [];
  return data as ShopReportRecord[];
}

export async function getShopWarnings(shopId: string): Promise<ShopWarningRecord[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('shop_warnings')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false });
  if (error || !Array.isArray(data)) return [];
  return data as ShopWarningRecord[];
}

export async function addShopWarning(params: {
  shopId: string;
  reason: string;
  severity: 'Warning' | 'Ban';
  warnedBy?: string;
}): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) return { error: 'Supabase not configured.' };
  const { error } = await supabase.from('shop_warnings').insert({
    shop_id: params.shopId,
    reason: params.reason.trim(),
    severity: params.severity,
    warned_by: params.warnedBy || 'Admin',
  });
  if (error) return { error: error.message };

  // Auto-lock shop on Ban or >= 3 warnings
  const warnings = await getShopWarnings(params.shopId);
  const shouldLock = params.severity === 'Ban' || warnings.length >= 3;
  if (shouldLock) {
    await supabase
      .from('shops')
      .update({
        is_locked: true,
        locked_at: new Date().toISOString(),
        shop_status: 'LOCKED',
      })
      .eq('id', params.shopId);
  }
  return { error: null };
}

/**
 * Estimates total image payload bytes used by a shop's logo + products.
 * Helps owners track the Supabase Free Tier budget (1GB storage / 500MB DB).
 */
export function estimateShopStorageBytes(config: ShopConfig): number {
  const estimateStr = (s: string) => (s ? new Blob([s]).size : 0);
  let total = estimateStr(config.shop_photo) + estimateStr(config.donate_qr_url);
  for (const item of config.items) {
    total += estimateStr(item.photo);
  }
  return total;
}
