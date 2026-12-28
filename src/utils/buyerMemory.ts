export const BUYER_PROFILE_KEY = 'myshop_buyer_profile_v1';
export const RECENT_ORDERS_KEY = 'myshop_recent_orders_v1';

export interface SavedBuyerProfile {
  name: string;
  phone: string;
  address: string;
}

export interface SavedRecentOrder {
  orderCode: string;
  shopName: string;
  shopSlug: string;
  phone: string;
  date: string;
}

export function readBuyerProfile(): SavedBuyerProfile | null {
  try {
    const raw = localStorage.getItem(BUYER_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedBuyerProfile>;
    const name = typeof parsed.name === 'string' ? parsed.name : '';
    const phone = typeof parsed.phone === 'string' ? parsed.phone.replace(/\D/g, '').slice(-10) : '';
    const address = typeof parsed.address === 'string' ? parsed.address : '';
    if (!name && !phone && !address) return null;
    return { name, phone, address };
  } catch {
    return null;
  }
}

export function saveBuyerProfile(profile: SavedBuyerProfile): void {
  try {
    const cleaned: SavedBuyerProfile = {
      name: profile.name.trim(),
      phone: profile.phone.replace(/\D/g, '').slice(-10),
      address: profile.address.trim(),
    };
    localStorage.setItem(BUYER_PROFILE_KEY, JSON.stringify(cleaned));
  } catch {
    // ignore storage errors
  }
}

export function clearBuyerProfile(): void {
  try {
    localStorage.removeItem(BUYER_PROFILE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function readRecentOrders(): SavedRecentOrder[] {
  try {
    const raw = localStorage.getItem(RECENT_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (o): o is SavedRecentOrder =>
          Boolean(o) &&
          typeof o.orderCode === 'string' &&
          typeof o.shopName === 'string' &&
          typeof o.shopSlug === 'string'
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}

export function saveRecentOrder(order: SavedRecentOrder): void {
  try {
    const existing = readRecentOrders().filter(
      (o) => o.orderCode.toUpperCase() !== order.orderCode.toUpperCase()
    );
    const next = [order, ...existing].slice(0, 5);
    localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}
