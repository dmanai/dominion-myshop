import { ShopConfig } from '../types';

/**
 * Admin WhatsApp number for Invite Request notifications.
 * Set VITE_ADMIN_WHATSAPP in .env / Vercel env (digits with country code, e.g. 919862XXXXXX).
 * Never hardcode test phone numbers in source.
 */
export const ADMIN_WHATSAPP = (import.meta.env.VITE_ADMIN_WHATSAPP || '').replace(/\D/g, '');

/**
 * Platform support WhatsApp number for seller plan upgrades & onboarding.
 * Set VITE_SUPPORT_WHATSAPP in .env / Vercel env (digits with country code, e.g. 919862XXXXXX).
 * Never falls back to the seller's own number.
 */
export const SUPPORT_WHATSAPP = (import.meta.env.VITE_SUPPORT_WHATSAPP || '').replace(/\D/g, '');

/**
 * Empty base shape only — ZERO hardcoded passwords, ZERO hardcoded demo shops or products.
 * All shops, products, and password hashes are loaded strictly from Supabase.
 */
export const CONFIG: ShopConfig = {
  shop_name: '',
  town: '',
  whatsapp_number: '',
  shop_photo: '',
  delivery_note: '',
  payment_note: '',
  footer_link: '',
  top_offer: '',
  upi_id: '',
  slip_text: 'Please share this slip inside the WhatsApp chat to confirm.',
  delivery_fee: 0,
  free_delivery_above: 0,
  delivery_areas: '',
  delivery_time: '',
  pickup_available: true,
  delivery_available: true,
  pickup_address: '',
  map_lat: null,
  map_lng: null,
  map_address: '',
  custom_subdomain: '',
  donate_qr_url: '',
  donate_upi: '',
  shop_status: 'LIVE',
  platform_status: 'active',
  renewal_date: null,
  deletion_requested_at: null,
  deletion_request_reason: null,
  open_time: '09:00',
  close_time: '20:00',
  closed_days: [],
  is_locked: false,
  locked_at: null,
  reopen_at: null,
  closed_reason: null,
  allow_preorder: false,
  preorder_note: null,
  is_verified: false,
  verified_by_tribal_harvest: false,
  village: 'Chumoukedima',
  invite_code_used: '',
  shop_type: 'General',
  fssai_number: '',
  watermark_enabled: false,
  warning_count: 0,
  plan: 'Free',
  product_limit: 4,
  items: [],
};
