export interface ShopItem {
  id: string;
  name: string;
  size: string;
  price: number;
  photo: string;
  in_stock: boolean;
  stock_qty?: number;
  track_stock?: boolean;
  offer_type?: 'none' | 'flat' | 'percent';
  offer_value?: number;
}

export type PlanTier = 'Free' | 'Premium' | 'Gold';

export const PLAN_LIMITS: Record<PlanTier, number> = {
  Free: 4,
  Premium: 8,
  Gold: 16,
};

export interface ShopConfig {
  shop_name: string;
  town: string;
  /** Used ONLY inside https://wa.me/ links. Never rendered as plain text or inside PNGs. */
  whatsapp_number: string;
  shop_photo: string;
  delivery_note: string;
  payment_note: string;
  footer_link: string;
  top_offer: string;
  upi_id: string;
  slip_text: string;
  delivery_fee: number;
  free_delivery_above: number;
  delivery_areas: string;
  delivery_time: string;
  pickup_available: boolean;
  delivery_available: boolean;
  pickup_address: string;
  map_lat: number | null;
  map_lng: number | null;
  map_address: string;
  custom_subdomain: string;
  donate_qr_url: string;
  donate_upi: string;
  plan: PlanTier;
  product_limit: number;
  items: ShopItem[];
}

export type OrderStatus = 'NEW' | 'INTERESTED' | 'CONFIRMED' | 'DELIVERED' | 'CLOSED';

export interface TrackerEntry {
  id: string;
  buyer_name: string;
  item_name: string;
  qty: number;
  payment_mode: 'Advance' | 'COD';
  delivery_date: string;
  status: OrderStatus;
  note: string;
  updated_at: string;
}

export interface OrderSlipData {
  buyer_name: string;
  item_id: string;
  qty: number;
  payment_mode: 'Advance' | 'COD';
  delivery_date: string;
}

export const MAX_ITEMS = 16;

export const ORDER_STATUSES: OrderStatus[] = [
  'NEW',
  'INTERESTED',
  'CONFIRMED',
  'DELIVERED',
  'CLOSED',
];

export type BuyerOrderStatus =
  | 'Pending'
  | 'Pending-Callback'
  | 'Confirmed'
  | 'Packed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

export const BUYER_ORDER_STATUSES: BuyerOrderStatus[] = [
  'Pending',
  'Pending-Callback',
  'Confirmed',
  'Packed',
  'Shipped',
  'Delivered',
  'Cancelled',
];

export interface OrderItemSummary {
  id: string;
  name: string;
  size: string;
  price: number;
  qty: number;
}

export interface DbOrderRecord {
  id: string;
  shop_id: string;
  shop_name?: string;
  shop_slug?: string;
  order_code: string;
  buyer_name: string;
  buyer_phone: string;
  buyer_address: string;
  items: OrderItemSummary[];
  total: number;
  status: BuyerOrderStatus;
  created_at: string;
}
