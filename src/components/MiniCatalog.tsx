import { useState } from 'react';
import {
  CheckCircle2,
  MessageCircle,
  PackageSearch,
  PackageX,
  X,
} from 'lucide-react';
import { createOrderInSupabase } from '../lib/shopService';
import { PLAN_LIMITS, ShopConfig, ShopItem } from '../types';
import { buildWhatsAppUrl, formatINR } from '../utils/whatsapp';
import { SafeImage } from './SafeImage';

interface MiniCatalogProps {
  config: ShopConfig;
  shopId: string | null;
  shopSlug: string;
  onTrackClick: () => void;
}

export function MiniCatalog({ config, shopId, shopSlug, onTrackClick }: MiniCatalogProps) {
  const effectiveLimit = config.product_limit || PLAN_LIMITS[config.plan] || PLAN_LIMITS.Free;
  const visibleItems = config.items.slice(0, effectiveLimit);
  const inStockCount = visibleItems.filter((item) => item.in_stock).length;

  const [orderingItem, setOrderingItem] = useState<ShopItem | null>(null);
  const [qty, setQty] = useState(1);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [placedOrderCode, setPlacedOrderCode] = useState<string | null>(null);
  const [placedWaUrl, setPlacedWaUrl] = useState<string>('');

  const openOrderForm = (item: ShopItem) => {
    setOrderingItem(item);
    setQty(1);
    setOrderError('');
    setPlacedOrderCode(null);
    setPlacedWaUrl('');
  };

  const closeOrderForm = () => {
    setOrderingItem(null);
    setOrderError('');
    setPlacedOrderCode(null);
  };

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderingItem) return;
    setOrderError('');

    const cleanName = buyerName.trim();
    const digits = buyerPhone.replace(/\D/g, '');
    const cleanAddress = buyerAddress.trim();

    if (!cleanName) {
      setOrderError('Please enter your name.');
      return;
    }
    if (digits.length !== 10) {
      setOrderError('Please enter a valid 10-digit phone number.');
      return;
    }
    if (!cleanAddress) {
      setOrderError('Please enter your delivery address.');
      return;
    }
    if (!shopId) {
      setOrderError('Shop is not connected to Supabase yet.');
      return;
    }

    const safeQty = Math.max(1, qty);
    const total = orderingItem.price * safeQty;

    setSubmitting(true);
    const res = await createOrderInSupabase({
      shopId,
      shopSlug,
      buyerName: cleanName,
      buyerPhone: digits,
      buyerAddress: cleanAddress,
      items: [
        {
          id: orderingItem.id,
          name: orderingItem.name,
          size: orderingItem.size,
          price: orderingItem.price,
          qty: safeQty,
        },
      ],
      total,
    });
    setSubmitting(false);

    if (!res.ok) {
      setOrderError(res.error);
      return;
    }

    const orderCode = res.order.order_code;
    const message = [
      `Hello ${config.shop_name}!`,
      `Order ID: ${orderCode}`,
      `• Item: ${orderingItem.name} (${orderingItem.size}) × ${safeQty}`,
      `• Total: ${formatINR(total)}`,
      `• Name: ${cleanName}`,
      `• Phone: ${digits}`,
      `• Address: ${cleanAddress}`,
      `Please confirm my order.`,
    ].join('\n');

    const waUrl = buildWhatsAppUrl(config.whatsapp_number, message);
    setPlacedOrderCode(orderCode);
    setPlacedWaUrl(waUrl);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <section aria-labelledby="catalog-heading" className="space-y-3">
      <div className="flex items-end justify-between gap-2 px-0.5">
        <div>
          <h2 id="catalog-heading" className="text-lg font-extrabold text-[#1F2937]">
            Mini Catalog
          </h2>
          <p className="text-xs font-medium text-[#57534E]">
            {inStockCount} in stock · {visibleItems.length}{' '}
            {visibleItems.length === 1 ? 'item' : 'items'}
          </p>
        </div>
        <span className="rounded-full bg-[#EFE9DF] px-2.5 py-1 text-xs font-semibold text-[#57534E]">
          Tap to order
        </span>
      </div>

      {visibleItems.length === 0 ? (
        <div className="rounded-3xl bg-white p-6 text-center border border-[#E6DFD3]">
          <p className="text-sm font-semibold text-[#1F2937]">No items added yet.</p>
          <p className="mt-1 text-xs text-[#57534E]">
            Please check back soon or chat on WhatsApp to enquire.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-stretch">
          {visibleItems.map((item) => {
            const isOutOfStock = !item.in_stock;

            return (
              <article
                key={item.id}
                className={`flex h-full flex-col rounded-2xl bg-white p-2.5 border border-[#E6DFD3] shadow-sm transition ${
                  isOutOfStock ? 'opacity-60 grayscale-[20%]' : ''
                }`}
              >
                <div className="relative aspect-[5/4] w-full overflow-hidden rounded-xl bg-[#E7E5E4]">
                  <SafeImage src={item.photo} alt={item.name} kind="product" />
                  <span
                    className={`absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold shadow-sm border ${
                      item.in_stock
                        ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                        : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                    }`}
                  >
                    {item.in_stock ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                    ) : (
                      <PackageX className="h-3 w-3 shrink-0" />
                    )}
                    <span>{item.in_stock ? 'In Stock' : 'Out of Stock'}</span>
                  </span>
                </div>

                <div className="mt-2.5 flex flex-1 flex-col">
                  <h3 className="text-sm font-bold leading-snug text-[#1F2937] line-clamp-2">
                    {item.name}
                  </h3>
                  <p className="mt-1.5 text-base font-extrabold text-[#15803D]">
                    {formatINR(item.price)}
                    {item.size ? (
                      <span className="text-xs font-semibold text-[#57534E]"> / {item.size}</span>
                    ) : null}
                  </p>

                  <div className="mt-auto pt-2.5">
                    {item.in_stock ? (
                      <button
                        type="button"
                        onClick={() => openOrderForm(item)}
                        className="inline-flex w-full min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-2.5 py-2 text-xs font-bold leading-tight text-white text-center transition hover:bg-[#166534] active:scale-[0.98]"
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" />
                        <span>Order / Buy</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="inline-flex w-full min-h-[48px] cursor-not-allowed items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-2.5 py-2 text-xs font-bold leading-tight text-[#78716C] border border-[#E6DFD3]"
                      >
                        <PackageX className="h-4 w-4 shrink-0" />
                        <span>Out of Stock</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Light Warm Buyer Order Sheet (zero dark cards/modals) */}
      {orderingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#FAF7F2]/90 backdrop-blur-sm p-3"
        >
          <div className="w-full max-w-[420px] rounded-3xl bg-white p-5 shadow-lg border border-[#E6DFD3] space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 id="order-modal-title" className="text-lg font-extrabold text-[#1F2937]">
                  {placedOrderCode ? 'Order Placed!' : 'Quick Order'}
                </h3>
                <p className="text-xs font-medium text-[#57534E] truncate">
                  {orderingItem.name} · {orderingItem.size} · {formatINR(orderingItem.price)}
                </p>
              </div>
              <button
                type="button"
                onClick={closeOrderForm}
                aria-label="Close order form"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {placedOrderCode ? (
              <div className="space-y-3 text-center">
                <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <p className="text-lg font-extrabold text-[#15803D]">
                  Order Placed! Order ID: {placedOrderCode}
                </p>
                <p className="text-xs text-[#57534E]">
                  Your order is saved and WhatsApp is opening to confirm with {config.shop_name}.
                </p>

                <a
                  href={placedWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white"
                >
                  <MessageCircle className="h-5 w-5" />
                  <span>Open WhatsApp Again</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    closeOrderForm();
                    onTrackClick();
                  }}
                  className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7]"
                >
                  <PackageSearch className="h-4 w-4" />
                  <span>Track Order</span>
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleConfirmOrder(e)} className="space-y-3">
                <div>
                  <label htmlFor="ord-qty" className="block text-sm font-semibold text-[#1F2937] mb-1">
                    Quantity
                  </label>
                  <input
                    id="ord-qty"
                    type="number"
                    min={1}
                    max={99}
                    value={qty}
                    onChange={(e) => setQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
                  />
                </div>

                <div>
                  <label htmlFor="ord-name" className="block text-sm font-semibold text-[#1F2937] mb-1">
                    Your Name
                  </label>
                  <input
                    id="ord-name"
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="e.g. Arenla Jamir"
                    className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
                  />
                </div>

                <div>
                  <label htmlFor="ord-phone" className="block text-sm font-semibold text-[#1F2937] mb-1">
                    Phone Number (10 digits)
                  </label>
                  <input
                    id="ord-phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="9862XXXXXX"
                    className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
                  />
                </div>

                <div>
                  <label htmlFor="ord-address" className="block text-sm font-semibold text-[#1F2937] mb-1">
                    Delivery Address
                  </label>
                  <textarea
                    id="ord-address"
                    rows={2}
                    required
                    value={buyerAddress}
                    onChange={(e) => setBuyerAddress(e.target.value)}
                    placeholder="Area, landmark, town"
                    className="w-full rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 py-2.5 text-base text-[#1F2937]"
                  />
                </div>

                <div className="flex items-center justify-between rounded-2xl bg-[#EFE9DF] px-4 py-3">
                  <span className="text-sm font-semibold text-[#57534E]">Total</span>
                  <span className="text-lg font-extrabold text-[#15803D]">
                    {formatINR(orderingItem.price * Math.max(1, qty))}
                  </span>
                </div>

                {orderError && (
                  <p
                    role="alert"
                    className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B] border border-[#FECACA]"
                  >
                    {orderError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:opacity-60"
                >
                  <MessageCircle className="h-5 w-5" />
                  <span>{submitting ? 'Placing Order...' : 'Confirm & Order on WhatsApp'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
