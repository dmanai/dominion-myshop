import { useState } from 'react';
import {
  CheckCircle2,
  Flag,
  MapPin,
  MessageCircle,
  PackageSearch,
  PackageX,
  Share2,
  X,
} from 'lucide-react';
import {
  countPendingOrdersByPhone,
  createOrderInSupabase,
  submitShopReport,
} from '../lib/shopService';
import { PLAN_LIMITS, ShopConfig, ShopItem } from '../types';
import { buildWhatsAppUrl, formatINR } from '../utils/whatsapp';
import { computeDiscountedPrice } from '../utils/pricing';
import { evaluateShopAvailability, formatReopenTime } from '../utils/shopTiming';
import { isDemoShopSlug } from '../utils/demoShop';
import { SafeImage } from './SafeImage';
import { buildPublicShopUrl } from './ShareShopButtons';

interface MiniCatalogProps {
  config: ShopConfig;
  shopId: string | null;
  shopSlug: string;
  onTrackClick: () => void;
  now?: Date;
}

function buildItemShareUrl(shopSlug: string): string {
  const shopLink = buildPublicShopUrl(shopSlug);
  const text = `Check my shop: ${shopLink}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function MiniCatalog({ config, shopId, shopSlug, onTrackClick, now }: MiniCatalogProps) {
  const isDemo = isDemoShopSlug(shopSlug);
  const effectiveLimit = Math.max(
    config.product_limit || PLAN_LIMITS[config.plan] || PLAN_LIMITS.Free,
    config.items.length
  );
  const visibleItems = config.items.slice(0, effectiveLimit);
  const inStockCount = visibleItems.filter((item) => item.in_stock).length;
  const availability = evaluateShopAvailability(config, now);

  const canPickup = config.pickup_available;
  const canDelivery = config.delivery_available;
  const defaultMode: 'Pickup' | 'Delivery' = canDelivery ? 'Delivery' : 'Pickup';

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportMsg, setReportMsg] = useState('');

  const [orderingItem, setOrderingItem] = useState<ShopItem | null>(null);
  const [fulfilmentMode, setFulfilmentMode] = useState<'Pickup' | 'Delivery'>(defaultMode);
  const [qty, setQty] = useState(1);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationShared, setLocationShared] = useState(false);
  const [locationError, setLocationError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [placedOrderCode, setPlacedOrderCode] = useState<string | null>(null);
  const [placedWaUrl, setPlacedWaUrl] = useState<string>('');
  const [demoPreviewMsg, setDemoPreviewMsg] = useState<string>('');

  const openOrderForm = (item: ShopItem) => {
    setOrderingItem(item);
    setFulfilmentMode(config.delivery_available ? 'Delivery' : 'Pickup');
    setQty(1);
    setOrderError('');
    setLocationError('');
    setLocationShared(false);
    setPlacedOrderCode(null);
    setPlacedWaUrl('');
    setDemoPreviewMsg('');
  };

  const closeOrderForm = () => {
    setOrderingItem(null);
    setOrderError('');
    setLocationError('');
    setLocationShared(false);
    setPlacedOrderCode(null);
    setDemoPreviewMsg('');
  };

  const isPickup = fulfilmentMode === 'Pickup' || !canDelivery;

  const computeDeliveryFee = (subtotal: number): number => {
    if (isPickup || !canDelivery) return 0;
    if (config.delivery_fee <= 0) return 0;
    if (config.free_delivery_above > 0 && subtotal >= config.free_delivery_above) {
      return 0;
    }
    return config.delivery_fee;
  };

  const handleShareLocation = () => {
    setLocationError('');
    if (!('geolocation' in navigator)) {
      setLocationError('Location is not supported on this browser. Please type address.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const mapsLink = `https://maps.google.com/?q=${lat},${lng}`;
        setBuyerAddress(`${lat}, ${lng} ${mapsLink}`);
        setLocationShared(true);
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocationError('Could not get location. Please allow permission or type address.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderingItem) return;
    setOrderError('');

    const cleanName = buyerName.trim();
    const digits = buyerPhone.replace(/\D/g, '');
    const cleanAddress = buyerAddress.trim();
    const pickupAddr = config.pickup_address || config.map_address || config.town || 'Shop';

    if (!cleanName) {
      setOrderError('Please enter your name.');
      return;
    }
    if (digits.length !== 10) {
      setOrderError('Please enter a valid 10-digit phone number.');
      return;
    }
    if (!isPickup && !cleanAddress) {
      setOrderError('Please enter your delivery address.');
      return;
    }
    // Demo Mode: never insert a real order or open a real seller's personal WhatsApp
    if (isDemo) {
      const safeQty = Math.max(1, qty);
      const pricing = computeDiscountedPrice(
        orderingItem.price,
        orderingItem.offer_type,
        orderingItem.offer_value
      );
      const subtotal = pricing.finalPrice * safeQty;
      const deliveryFee = computeDeliveryFee(subtotal);
      const total = subtotal + deliveryFee;
      const modeSummary = isPickup
        ? 'Pickup (Free)'
        : `Delivery (${deliveryFee === 0 ? 'Free' : formatINR(deliveryFee)})`;
      const addressLine = isPickup ? `Pickup (${pickupAddr})` : cleanAddress;
      const demoCode = `DEMO-${Math.floor(1000 + Math.random() * 9000)}`;
      const previewMessage = [
        `[DEMO ORDER] ${config.shop_name}`,
        `Order ID: ${demoCode}`,
        `- Item: ${orderingItem.name} (${orderingItem.size}) x ${safeQty} - ${formatINR(subtotal)}`,
        `- Subtotal: ${formatINR(subtotal)} | Pickup / Delivery: ${modeSummary} | Total: ${formatINR(total)}`,
        `- Name: ${cleanName}`,
        `- Phone: ${digits}`,
        `- Address: ${addressLine}`,
        `Track: https://myshop.hornbillaistudio.in/track`,
      ].join('\n');

      setPlacedOrderCode(demoCode);
      setDemoPreviewMsg(previewMessage);
      return;
    }

    if (!shopId) {
      setOrderError('Shop is not connected to Supabase yet.');
      return;
    }

    // Customer anti-scam guard: limit 3 pending unconfirmed orders per phone
    const pendingCount = await countPendingOrdersByPhone(digits);
    if (pendingCount >= 3) {
      setOrderError(
        'You already have 3 pending unconfirmed orders. Please wait for the shop owner to confirm them first.'
      );
      return;
    }

    // Re-derive price strictly from sliced shop config (prevents DevTools price tampering)
    const authoritativeItem = visibleItems.find((i) => i.id === orderingItem.id);
    if (!authoritativeItem) {
      setOrderError('This product is no longer available.');
      return;
    }

    const safeQty = Math.max(1, qty);
    const pricing = computeDiscountedPrice(
      authoritativeItem.price,
      authoritativeItem.offer_type,
      authoritativeItem.offer_value
    );
    const subtotal = pricing.finalPrice * safeQty;
    const deliveryFee = computeDeliveryFee(subtotal);
    const total = subtotal + deliveryFee;

    const storedAddress = isPickup
      ? `Pickup - Collect from ${pickupAddr}`
      : cleanAddress;

    setSubmitting(true);
    const res = await createOrderInSupabase({
      shopId,
      shopSlug,
      buyerName: cleanName,
      buyerPhone: digits,
      buyerAddress: storedAddress,
      items: [
        {
          id: orderingItem.id,
          name: orderingItem.name,
          size: orderingItem.size,
          price: pricing.finalPrice,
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
    const modeSummary = isPickup
      ? 'Pickup (Free)'
      : `Delivery (${deliveryFee === 0 ? 'Free' : formatINR(deliveryFee)})`;
    const addressLine = isPickup ? `Pickup (${pickupAddr})` : cleanAddress;

    const isPreOrder = Boolean(res.order.is_preorder || availability.isPreOrderOpen);
    const reopenLabel =
      (res.order.expected_reopen_at || config.reopen_at) &&
      formatReopenTime(res.order.expected_reopen_at || config.reopen_at || '');
    const message = [
      isPreOrder ? `[PRE-ORDER] ${config.shop_name}` : `New Order - ${config.shop_name}`,
      `Order ID: ${orderCode}`,
      isPreOrder && reopenLabel ? `Expected Reopen: ${reopenLabel}` : null,
      `- Item: ${orderingItem.name} (${orderingItem.size}) x ${safeQty} - ${formatINR(subtotal)}`,
      `- Subtotal: ${formatINR(subtotal)} | Pickup / Delivery: ${modeSummary} | Total: ${formatINR(total)}`,
      `- Name: ${cleanName}`,
      `- Phone: ${digits}`,
      `- Address: ${addressLine}`,
      `Track: https://myshop.hornbillaistudio.in/track`,
    ]
      .filter((line): line is string => Boolean(line))
      .join('\n');

    const waUrl = buildWhatsAppUrl(config.whatsapp_number, message);
    setPlacedOrderCode(orderCode);
    setPlacedWaUrl(waUrl);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const modalPricing = orderingItem
    ? computeDiscountedPrice(
        orderingItem.price,
        orderingItem.offer_type,
        orderingItem.offer_value
      )
    : null;
  const modalSubtotal = modalPricing ? modalPricing.finalPrice * Math.max(1, qty) : 0;
  const modalDeliveryFee = computeDeliveryFee(modalSubtotal);
  const modalTotal = modalSubtotal + modalDeliveryFee;
  const pickupLabel = config.pickup_address || config.map_address || config.town || 'Shop';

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
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            availability.isPreOrderOpen
              ? 'bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]'
              : 'bg-[#EFE9DF] text-[#57534E]'
          }`}
        >
          {availability.isPreOrderOpen ? 'Tap to pre-order' : 'Tap to order'}
        </span>
      </div>

      {isDemo && (
        <div
          role="note"
          className="rounded-2xl bg-[#FEF3C7] px-3.5 py-2.5 text-xs font-bold text-[#92400E] border border-[#FDE68A]"
        >
          Demo Mode — Browse sample items and try placing a test order. No real message will be
          sent to a seller.
        </div>
      )}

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
            const trackStock = item.track_stock !== false;
            const stockQty = Math.max(0, Number(item.stock_qty) || 0);
            const hasExplicitStock = item.stock_qty !== undefined && item.stock_qty !== null;
            const isOutOfStock = !item.in_stock || (trackStock && hasExplicitStock && stockQty <= 0);
            const isLowStock = !isOutOfStock && trackStock && hasExplicitStock && stockQty <= 3;
            const pricing = computeDiscountedPrice(item.price, item.offer_type, item.offer_value);
            const shareUrl = buildItemShareUrl(shopSlug);

            return (
              <article
                key={item.id}
                className={`flex h-full flex-col rounded-2xl bg-white p-2.5 border border-[#E6DFD3] shadow-sm transition ${
                  isOutOfStock ? 'opacity-60 grayscale-[20%]' : ''
                }`}
              >
                <div
                  className="relative aspect-[5/4] w-full overflow-hidden rounded-xl bg-[#ECFDF5] select-none"
                  onContextMenu={config.watermark_enabled ? (e) => e.preventDefault() : undefined}
                >
                  <SafeImage src={item.photo} alt={item.name} kind="product" />
                  {config.watermark_enabled && (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center rotate-[-18deg] text-sm font-extrabold tracking-wide text-[#15803D]/35">
                      {config.shop_name}
                    </span>
                  )}
                  <span
                    className={`absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold shadow-sm border ${
                      isOutOfStock
                        ? 'bg-[#F3F4F6] text-[#4B5563] border-[#D1D5DB]'
                        : isLowStock
                        ? 'bg-[#FFF7ED] text-[#C2410C] border-[#FDBA74]'
                        : 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                    }`}
                  >
                    {isOutOfStock ? (
                      <PackageX className="h-3 w-3 shrink-0" />
                    ) : (
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                    )}
                    <span>
                      {isOutOfStock
                        ? 'Out of Stock'
                        : isLowStock
                        ? `Only ${stockQty} left!`
                        : hasExplicitStock && trackStock
                        ? `Stock: ${stockQty} left`
                        : 'In Stock'}
                    </span>
                  </span>

                  {pricing.hasOffer && !isOutOfStock && (
                    <span className="absolute right-1.5 bottom-1.5 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-extrabold text-[#92400E] border border-[#FDE68A] shadow-sm">
                      {pricing.badgeLabel}
                    </span>
                  )}
                </div>

                <div className="mt-2.5 flex flex-1 flex-col">
                  <h3 className="text-sm font-bold leading-snug text-[#1F2937] line-clamp-2">
                    {item.name}
                  </h3>
                  {pricing.hasOffer ? (
                    <div className="mt-1.5 space-y-0.5">
                      <p className="text-base font-extrabold text-[#15803D]">
                        <span className="mr-1.5 text-xs font-semibold text-[#78716C] line-through">
                          {formatINR(pricing.originalPrice)}
                        </span>
                        {formatINR(pricing.finalPrice)}
                        {item.size ? (
                          <span className="text-xs font-semibold text-[#57534E]"> / {item.size}</span>
                        ) : null}
                      </p>
                      <p className="text-[11px] font-bold text-[#15803D]">
                        You Save {formatINR(pricing.savings)}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1.5 text-base font-extrabold text-[#15803D]">
                      {formatINR(item.price)}
                      {item.size ? (
                        <span className="text-xs font-semibold text-[#57534E]"> / {item.size}</span>
                      ) : null}
                    </p>
                  )}

                  <div className="mt-auto pt-2.5 flex gap-1.5">
                    {isDemo ? (
                      <button
                        type="button"
                        onClick={() => openOrderForm(item)}
                        className="inline-flex min-w-0 flex-1 min-h-[48px] items-center justify-center gap-1 rounded-xl bg-[#15803D] px-2 py-2 text-xs font-bold leading-tight text-white text-center transition hover:bg-[#166534] active:scale-[0.98]"
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" />
                        <span>Try Demo Order</span>
                      </button>
                    ) : !availability.canOrder ? (
                      <a
                        href={buildWhatsAppUrl(
                          config.whatsapp_number,
                          `Hello ${config.shop_name}, please notify me when your shop opens for ${item.name}.`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-w-0 flex-1 min-h-[48px] items-center justify-center gap-1 rounded-xl bg-[#EFE9DF] px-2 py-2 text-[11px] font-bold leading-tight text-[#1C1917] border border-[#DDD5C7]"
                      >
                        <span>Notify Me</span>
                      </a>
                    ) : !isOutOfStock ? (
                      <button
                        type="button"
                        onClick={() => openOrderForm(item)}
                        className="inline-flex min-w-0 flex-1 min-h-[48px] items-center justify-center gap-1 rounded-xl bg-[#15803D] px-2 py-2 text-xs font-bold leading-tight text-white text-center transition hover:bg-[#166534] active:scale-[0.98]"
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" />
                        <span>{availability.isPreOrderOpen ? 'Pre-Order' : 'Order'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="inline-flex min-w-0 flex-1 min-h-[48px] cursor-not-allowed items-center justify-center gap-1 rounded-xl bg-[#EFE9DF] px-2 py-2 text-xs font-bold leading-tight text-[#78716C] border border-[#E6DFD3]"
                      >
                        <PackageX className="h-4 w-4 shrink-0" />
                        <span>Out</span>
                      </button>
                    )}

                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Share ${config.shop_name} on WhatsApp`}
                      className="inline-flex min-h-[48px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
                    >
                      <Share2 className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Report this shop */}
      <div className="flex justify-end pt-1">
        <button
          type="button"
          onClick={() => {
            setReportOpen((o) => !o);
            setReportMsg('');
          }}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-xs font-semibold text-[#78716C] hover:text-[#991B1B]"
        >
          <Flag className="h-3.5 w-3.5" />
          <span>Report this shop</span>
        </button>
      </div>

      {reportOpen && (
        <div className="rounded-2xl bg-white p-4 border border-[#FECACA] space-y-2.5">
          <p className="text-xs font-extrabold text-[#991B1B]">Report {config.shop_name}</p>
          <textarea
            rows={2}
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder="Describe issue (fake order, banned item, expired food, scam...)"
            className="w-full rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3 py-2 text-base text-[#1F2937]"
          />
          <button
            type="button"
            onClick={async () => {
              if (!shopId || !reportReason.trim()) return;
              const { error } = await submitShopReport({
                shopId,
                shopSlug,
                reason: reportReason,
              });
              if (error) setReportMsg(error);
              else {
                setReportReason('');
                setReportMsg('Report sent to Admin for review.');
              }
            }}
            className="inline-flex w-full min-h-[44px] items-center justify-center rounded-xl bg-[#991B1B] px-4 text-xs font-bold text-white"
          >
            Submit Report
          </button>
          {reportMsg && <p className="text-xs font-bold text-[#15803D]">{reportMsg}</p>}
        </div>
      )}

      {/* Light Warm Buyer Order Sheet */}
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
                  {orderingItem.name} · {orderingItem.size} ·{' '}
                  {formatINR(modalPricing ? modalPricing.finalPrice : orderingItem.price)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <a
                  href={buildItemShareUrl(shopSlug)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Share shop on WhatsApp"
                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
                >
                  <Share2 className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={closeOrderForm}
                  aria-label="Close order form"
                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {placedOrderCode ? (
              demoPreviewMsg ? (
                <div className="space-y-3 text-left">
                  <div className="rounded-2xl bg-[#FEF3C7] p-3 border border-[#FDE68A] text-xs font-bold text-[#92400E]">
                    Demo Order Preview · Order ID: {placedOrderCode}
                  </div>
                  <p className="text-xs text-[#57534E]">
                    In a real shop, tapping confirm sends this exact message directly to the
                    seller&apos;s WhatsApp. Nothing was sent or saved.
                  </p>
                  <pre className="whitespace-pre-wrap rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] font-sans text-xs leading-relaxed text-[#1F2937]">
                    {demoPreviewMsg}
                  </pre>
                  <button
                    type="button"
                    onClick={closeOrderForm}
                    className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white"
                  >
                    Done Previewing
                  </button>
                </div>
              ) : (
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
              )
            ) : (
              <form onSubmit={(e) => void handleConfirmOrder(e)} className="space-y-3">
                {/* Pickup vs Delivery selector when both available */}
                {canPickup && canDelivery && (
                  <div className="grid grid-cols-2 gap-2">
                    {(['Pickup', 'Delivery'] as const).map((mode) => {
                      const active = fulfilmentMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setFulfilmentMode(mode)}
                          className={`min-h-[48px] rounded-xl text-sm font-bold border transition ${
                            active
                              ? 'bg-[#15803D] text-white border-[#15803D]'
                              : 'bg-[#EFE9DF] text-[#1C1917] border-[#DDD5C7]'
                          }`}
                        >
                          {mode}
                        </button>
                      );
                    })}
                  </div>
                )}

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

                {isPickup ? (
                  <div className="rounded-2xl bg-[#ECFDF5] p-3 border border-[#BBF7D0] text-sm font-semibold text-[#15803D]">
                    Pickup: Free - Collect from {pickupLabel}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="ord-address" className="block text-sm font-semibold text-[#1F2937]">
                        Delivery Address
                      </label>
                      {locationShared && (
                        <span className="text-xs font-bold text-[#15803D]">Location Shared</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleShareLocation}
                      disabled={locating}
                      className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#EFE9DF] px-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9] disabled:opacity-60"
                    >
                      <MapPin className="h-4 w-4 text-[#15803D]" />
                      <span>{locating ? 'Getting Location...' : 'Share Live Location'}</span>
                    </button>

                    {locationError && (
                      <p role="alert" className="text-xs font-semibold text-[#991B1B]">
                        {locationError}
                      </p>
                    )}

                    <textarea
                      id="ord-address"
                      rows={2}
                      required
                      value={buyerAddress}
                      onChange={(e) => setBuyerAddress(e.target.value)}
                      placeholder="Area, landmark, town (or tap Share Live Location)"
                      className="w-full rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 py-2.5 text-base text-[#1F2937]"
                    />
                  </div>
                )}

                <div className="rounded-2xl bg-[#EFE9DF] px-4 py-3 space-y-1 text-sm">
                  <div className="flex items-center justify-between text-[#57534E]">
                    <span>Subtotal</span>
                    <span className="font-semibold text-[#1C1917]">{formatINR(modalSubtotal)}</span>
                  </div>
                  {isPickup ? (
                    <div className="flex items-center justify-between text-[#15803D]">
                      <span>Pickup</span>
                      <span className="font-bold">Free</span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-[#57534E]">
                      <span>Delivery</span>
                      <span className="font-semibold text-[#1C1917]">
                        {modalDeliveryFee === 0 ? 'Free' : formatINR(modalDeliveryFee)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between border-t border-[#DDD5C7] pt-1.5">
                    <span className="font-bold text-[#1C1917]">Total</span>
                    <span className="text-lg font-extrabold text-[#15803D]">
                      {formatINR(modalTotal)}
                    </span>
                  </div>
                </div>

                {availability.isPreOrderOpen && (
                  <div className="rounded-2xl bg-[#FEF3C7] p-3 border border-[#FDE68A] text-xs font-semibold text-[#92400E] leading-relaxed">
                    Pre-Order — no advance payment needed yet. Shop confirms on WhatsApp when
                    reopening
                    {config.reopen_at ? ` (${formatReopenTime(config.reopen_at)})` : ''}.
                  </div>
                )}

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
                  <span>
                    {submitting
                      ? availability.isPreOrderOpen
                        ? 'Booking Pre-Order...'
                        : 'Placing Order...'
                      : availability.isPreOrderOpen
                      ? 'Book Pre-Order'
                      : 'Confirm & Order on WhatsApp'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Report this shop */}
      <div className="flex justify-end pt-1">
        <button
          type="button"
          onClick={() => {
            setReportOpen((o) => !o);
            setReportMsg('');
          }}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 text-xs font-semibold text-[#78716C] hover:text-[#991B1B]"
        >
          <Flag className="h-3.5 w-3.5" />
          <span>Report this shop</span>
        </button>
      </div>

      {reportOpen && (
        <div className="rounded-2xl bg-white p-4 border border-[#FECACA] space-y-2.5">
          <p className="text-xs font-extrabold text-[#991B1B]">Report {config.shop_name}</p>
          <textarea
            rows={2}
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder="Describe issue (fake order, banned item, expired food, scam...)"
            className="w-full rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3 py-2 text-base text-[#1F2937]"
          />
          <button
            type="button"
            onClick={async () => {
              if (!shopId || !reportReason.trim()) return;
              const { error } = await submitShopReport({
                shopId,
                shopSlug,
                reason: reportReason,
              });
              if (error) setReportMsg(error);
              else {
                setReportReason('');
                setReportMsg('Report sent to Admin for review.');
              }
            }}
            className="inline-flex w-full min-h-[44px] items-center justify-center rounded-xl bg-[#991B1B] px-4 text-xs font-bold text-white"
          >
            Submit Report
          </button>
          {reportMsg && <p className="text-xs font-bold text-[#15803D]">{reportMsg}</p>}
        </div>
      )}
    </section>
  );
}
