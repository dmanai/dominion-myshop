import { ShopConfig } from '../types';

/** Admin login password fallback (used only if shops.password_hash is empty). */
export const adminPassword = 'dominion123';

/**
 * Empty base shape only — ZERO hardcoded demo shop or product data.
 * All shops and products are loaded strictly from Supabase.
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
  plan: 'Free',
  product_limit: 4,
  items: [],
};
