import { ShopItem } from '../types';

export const DEMO_SHOP_SLUG = 'beads';

export function isDemoShopSlug(slug: string | null | undefined): boolean {
  return (slug || '').trim().toLowerCase() === DEMO_SHOP_SLUG;
}

/**
 * Sample [DEMO] Nagaland products shown on /shop/beads ONLY when
 * Supabase returns 0 products for the demo shop, so "View Live Demo Shop"
 * never displays an empty catalogue.
 */
export const DEMO_BEADS_PRODUCTS: ShopItem[] = [
  {
    id: 'demo-naga-beaded-necklace',
    name: '[DEMO] Naga Beaded Necklace',
    size: '1 piece',
    price: 450,
    photo: '',
    in_stock: true,
    stock_qty: 12,
    track_stock: true,
    offer_type: 'none',
    offer_value: 0,
  },
  {
    id: 'demo-woven-wristband',
    name: '[DEMO] Woven Wristband',
    size: '1 pair',
    price: 180,
    photo: '',
    in_stock: true,
    stock_qty: 20,
    track_stock: true,
    offer_type: 'none',
    offer_value: 0,
  },
  {
    id: 'demo-hill-honey',
    name: '[DEMO] Hill Honey',
    size: '250g jar',
    price: 320,
    photo: '',
    in_stock: true,
    stock_qty: 10,
    track_stock: true,
    offer_type: 'flat',
    offer_value: 20,
  },
  {
    id: 'demo-raja-mircha-pickle',
    name: '[DEMO] Raja Mircha Pickle',
    size: '200g jar',
    price: 250,
    photo: '',
    in_stock: true,
    stock_qty: 15,
    track_stock: true,
    offer_type: 'none',
    offer_value: 0,
  },
];
