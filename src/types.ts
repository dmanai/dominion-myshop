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
  Gold: 25,
};

export const PLAN_LABELS: Record<PlanTier, string> = {
  Free: 'Basic',
  Premium: 'Premium',
  Gold: 'Gold',
};

export const PLAN_PRICES: Record<PlanTier, string> = {
  Free: '₹99 for 6 months (then ₹99 / 3 months)',
  Premium: '₹199 for 6 months (then ₹199 / 3 months)',
  Gold: '₹499 for 6 months (then ₹499 / 3 months)',
};

export interface PlanMonthlyQuotas {
  /** null means Unlimited */
  statusCards: number | null;
  orderKits: number | null;
  askMyShop: number | null;
}

export const PLAN_MONTHLY_QUOTAS: Record<PlanTier, PlanMonthlyQuotas> = {
  Free: {
    statusCards: 10,
    orderKits: 10,
    askMyShop: 15,
  },
  Premium: {
    statusCards: 20,
    orderKits: 30,
    askMyShop: 60,
  },
  Gold: {
    statusCards: null,
    orderKits: null,
    askMyShop: null,
  },
};

export type ShopLifecycleStatus = 'SETUP' | 'LIVE' | 'LOCKED' | 'PAUSED';
export type PlatformStatus = 'active' | 'paused_billing' | 'archived';
export type ShopType = 'Food' | 'General' | 'Craft' | 'Farm' | 'Bakery';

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
  shop_status: ShopLifecycleStatus;
  platform_status?: PlatformStatus;
  renewal_date?: string | null;
  deletion_requested_at?: string | null;
  deletion_request_reason?: string | null;
  open_time: string;
  close_time: string;
  closed_days: string[];
  is_locked: boolean;
  locked_at: string | null;
  reopen_at?: string | null;
  closed_reason?: string | null;
  allow_preorder?: boolean;
  preorder_note?: string | null;
  is_verified: boolean;
  verified_by_tribal_harvest?: boolean;
  village: string;
  invite_code_used: string;
  shop_type: ShopType;
  fssai_number: string;
  watermark_enabled: boolean;
  warning_count: number;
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

export const MAX_ITEMS = 25;

export const ORDER_STATUSES: OrderStatus[] = [
  'NEW',
  'INTERESTED',
  'CONFIRMED',
  'DELIVERED',
  'CLOSED',
];

export type BuyerOrderStatus =
  | 'Pre-Order'
  | 'Pending'
  | 'Pending-Callback'
  | 'Confirmed'
  | 'Packed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

export const BUYER_ORDER_STATUSES: BuyerOrderStatus[] = [
  'Pre-Order',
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
  is_preorder?: boolean;
  expected_reopen_at?: string | null;
  created_at: string;
}

export interface InviteCodeRecord {
  code: string;
  village: string;
  max_uses: number;
  used_count: number;
  is_active: boolean;
  invited_by?: string | null;
  created_at?: string;
}

export interface InviteRequestRecord {
  id: string;
  name: string;
  village: string;
  what_they_sell: string;
  phone: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  generated_code?: string | null;
  created_at?: string;
}

export interface ShopWarningRecord {
  id: string;
  shop_id: string;
  reason: string;
  severity: 'Warning' | 'Ban';
  warned_by: string;
  created_at: string;
}

export interface ShopReportRecord {
  id: string;
  shop_id: string;
  shop_slug: string;
  reason: string;
  reporter_phone?: string | null;
  created_at: string;
}
