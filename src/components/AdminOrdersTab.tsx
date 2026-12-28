import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, FileImage, MapPin, RefreshCw } from 'lucide-react';
import {
  getOrdersByShopId,
  reduceStockForOrder,
  updateOrderStatusInSupabase,
} from '../lib/shopService';
import {
  BUYER_ORDER_STATUSES,
  BuyerOrderStatus,
  DbOrderRecord,
  OrderSlipData,
  ShopConfig,
} from '../types';
import { buildWhatsAppUrl, formatINR } from '../utils/whatsapp';
import { formatReopenTime } from '../utils/shopTiming';
import { OrderSlip, OrderSlipOverride } from './OrderSlip';

interface AdminOrdersTabProps {
  shopId: string | null;
  adminPassword?: string;
  shopName: string;
  config: ShopConfig;
  slipData: OrderSlipData;
  onSlipChange: (next: OrderSlipData) => void;
  onAddToTracker?: (slip: OrderSlipData, itemName: string) => void;
  filterPhone?: string;
  onClearFilter?: () => void;
}

const STATUS_BADGE: Record<BuyerOrderStatus, string> = {
  'Pre-Order': 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  Pending: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  'Pending-Callback': 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]',
  Confirmed: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]',
  Packed: 'bg-[#E0F2FE] text-[#075985] border-[#BAE6FD]',
  Shipped: 'bg-[#EDE9FE] text-[#5B21B6] border-[#DDD6FE]',
  Delivered: 'bg-[#ECFDF5] text-[#166534] border-[#86EFAC]',
  Cancelled: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
};

function toIndianWaNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length > 10) return digits;
  return '';
}

export function AdminOrdersTab({
  shopId,
  adminPassword = '',
  shopName,
  config,
  slipData,
  onSlipChange,
  onAddToTracker,
  filterPhone = '',
  onClearFilter,
}: AdminOrdersTabProps) {
  const [orders, setOrders] = useState<DbOrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [replyWarningId, setReplyWarningId] = useState<string | null>(null);
  const [metaToastId, setMetaToastId] = useState<string | null>(null);
  const [slipOpen, setSlipOpen] = useState(false);
  const [orderOverride, setOrderOverride] = useState<OrderSlipOverride | null>(null);
  const [autoGenTrigger, setAutoGenTrigger] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Pre-Order'>('ALL');

  const handleGenerateSlipForOrder = (order: DbOrderRecord) => {
    const firstOrderItem = order.items[0];
    const matchedProduct =
      config.items.find(
        (p) =>
          p.id === firstOrderItem?.id ||
          p.name.toLowerCase() === (firstOrderItem?.name || '').toLowerCase()
      ) || config.items[0];
    const totalQty = order.items.reduce((sum, i) => sum + Math.max(1, i.qty || 1), 0) || 1;
    const itemsText = order.items
      .map((i) => `${i.name} (${i.size}) x${i.qty}`)
      .join(', ');

    onSlipChange({
      ...slipData,
      buyer_name: order.buyer_name || 'Customer',
      item_id: matchedProduct?.id || '',
      qty: totalQty,
    });
    setOrderOverride({
      orderCode: order.order_code,
      itemsText: itemsText || 'Order items',
      total: order.total,
      buyerPhone: order.buyer_phone || '',
      isPreOrder: Boolean(order.is_preorder || order.status === 'Pre-Order'),
      expectedReopenAt: order.expected_reopen_at ?? null,
    });
    setSlipOpen(true);
    setAutoGenTrigger((n) => n + 1);
    window.setTimeout(() => {
      document.getElementById('order-slip-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  const handleAskMetaAiOrder = async (order: DbOrderRecord) => {
    const isPickup = /^pickup/i.test(order.buyer_address.trim());
    const itemSummary = order.items
      .map((i) => `${i.name} x${i.qty}`)
      .join(', ');
    const prompt = `Order ${order.order_code}, ${itemSummary} ₹${order.total}, ${
      isPickup ? 'Pickup' : 'Delivery'
    }, Customer ${order.buyer_name} ${order.buyer_phone}. What should I reply to customer? Draft in Nagamese + English.`;
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      const el = document.createElement('textarea');
      el.value = prompt;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    window.open('https://www.meta.ai/', '_blank', 'noopener,noreferrer');
    setMetaToastId(order.id);
    window.setTimeout(() => setMetaToastId(null), 4000);
  };

  const loadOrders = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    const res = await getOrdersByShopId(shopId, adminPassword);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOrders(res.orders);
  }, [shopId, adminPassword]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (orderId: string, nextStatus: BuyerOrderStatus) => {
    setUpdatingId(orderId);
    setError('');
    const { error: updateErr } = await updateOrderStatusInSupabase(
      orderId,
      nextStatus,
      shopId,
      adminPassword
    );
    setUpdatingId(null);
    if (updateErr) {
      setError(updateErr);
      return;
    }
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o))
    );
  };

  const handleOneTapReply = async (
    order: DbOrderRecord,
    nextStatus: 'Confirmed' | 'Cancelled' | 'Pending-Callback'
  ) => {
    const waPhone = toIndianWaNumber(order.buyer_phone);
    if (!waPhone) {
      setReplyWarningId(order.id);
      return;
    }
    setReplyWarningId(null);
    await handleStatusChange(order.id, nextStatus);

    // Only Confirmed reduces stock LIVE in Supabase
    if (nextStatus === 'Confirmed') {
      await reduceStockForOrder(order.items);
    }

    const isPickup = /^pickup/i.test(order.buyer_address.trim());
    const detailText = isPickup
      ? order.buyer_address
      : `Delivery to: ${order.buyer_address}`;

    let msg = '';
    if (nextStatus === 'Confirmed') {
      msg = `Hello ${order.buyer_name}, your order ${order.order_code} from ${shopName} is CONFIRMED. Total ${formatINR(order.total)}. ${detailText}. Thank you!`;
    } else if (nextStatus === 'Cancelled') {
      msg = `Hello ${order.buyer_name}, sorry we can't take your order ${order.order_code} right now from ${shopName}. Please try later. Thank you!`;
    } else {
      msg = `Hello ${order.buyer_name}, we got your order ${order.order_code} from ${shopName}. We will call you back in a few minutes to confirm. Thank you!`;
    }

    const waUrl = buildWhatsAppUrl(waPhone, msg);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-[#1F2937]">
            Buyer Orders ({orders.length})
          </h2>
          <p className="text-xs text-[#57534E]">Newest first · one-tap WhatsApp reply.</p>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders()}
          disabled={loading}
          className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7]"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Collapsible Order Slip (PNG) Generator */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => {
            if (!slipOpen) setOrderOverride(null);
            setSlipOpen((open) => !open);
          }}
          className="inline-flex w-full min-h-[48px] items-center justify-between gap-2 rounded-2xl bg-[#FAF7F2] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#EFE9DF]"
        >
          <span className="inline-flex items-center gap-2">
            <FileImage className="h-4 w-4 text-[#15803D]" />
            <span>Create Manual Order Slip</span>
          </span>
          {slipOpen ? (
            <ChevronUp className="h-4 w-4 text-[#57534E]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#57534E]" />
          )}
        </button>

        {slipOpen && (
          <OrderSlip
            config={config}
            slipData={slipData}
            onChange={(next) => {
              onSlipChange(next);
            }}
            onAddToTracker={onAddToTracker}
            orderOverride={orderOverride}
            autoGenerateTrigger={autoGenTrigger}
          />
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-bold text-[#991B1B] border border-[#FECACA]"
        >
          {error}
        </p>
      )}

      {!loading && orders.length === 0 && !error && (
        <p className="rounded-2xl bg-[#FAF7F2] px-4 py-6 text-center text-xs font-medium text-[#57534E] border border-[#E6DFD3]">
          No buyer orders yet.
        </p>
      )}

      {filterPhone && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#ECFDF5] px-3 py-2 border border-[#BBF7D0]">
          <p className="text-xs font-bold text-[#15803D]">
            Showing orders for: {filterPhone}
          </p>
          {onClearFilter && (
            <button
              type="button"
              onClick={onClearFilter}
              className="text-xs font-bold text-[#1C1917] underline"
            >
              Show All
            </button>
          )}
        </div>
      )}

      {/* Filter Pills */}
      {orders.length > 0 && (() => {
        const preOrderCount = orders.filter(
          (o) => o.is_preorder || o.status === 'Pre-Order'
        ).length;
        return (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`min-h-[44px] rounded-xl px-3 text-xs font-bold border transition ${
                statusFilter === 'ALL'
                  ? 'bg-[#15803D] text-white border-[#15803D]'
                  : 'bg-[#FAF7F2] text-[#1C1917] border-[#DDD5C7]'
              }`}
            >
              All ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('Pre-Order')}
              className={`min-h-[44px] rounded-xl px-3 text-xs font-bold border transition ${
                statusFilter === 'Pre-Order'
                  ? 'bg-[#B45309] text-white border-[#B45309]'
                  : 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
              }`}
            >
              Pre-Order ({preOrderCount})
            </button>
          </div>
        );
      })()}

      <div className="space-y-3">
        {orders
          .filter((o) => {
            if (filterPhone && !o.buyer_phone.replace(/\D/g, '').endsWith(filterPhone)) {
              return false;
            }
            if (statusFilter === 'Pre-Order') {
              return Boolean(o.is_preorder || o.status === 'Pre-Order');
            }
            return true;
          })
          .map((order) => {
          const isPickup = /^pickup/i.test(order.buyer_address.trim());
          const isPreOrder = Boolean(order.is_preorder || order.status === 'Pre-Order');
          const mapMatch = order.buyer_address.match(
            /https?:\/\/(?:maps\.google\.com|www\.google\.com\/maps)\S+/i
          );
          return (
            <article
              key={order.id}
              className={`rounded-2xl p-3.5 border space-y-2.5 ${
                isPreOrder
                  ? 'bg-[#FEF3C7]/45 border-[#FDE68A]'
                  : 'bg-[#FAF7F2] border-[#E6DFD3]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-extrabold text-[#1F2937]">{order.order_code}</p>
                    {isPreOrder && (
                      <span className="inline-flex items-center rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E] border border-[#FDE68A]">
                        Pre-Order
                      </span>
                    )}
                  </div>
                  {isPreOrder && order.expected_reopen_at && (
                    <p className="text-[11px] font-bold text-[#B45309]">
                      Expected reopen: {formatReopenTime(order.expected_reopen_at)}
                    </p>
                  )}
                  <p className="text-xs font-bold text-[#1F2937]">{order.buyer_name}</p>
                  <p className="text-xs text-[#57534E]">
                    {order.buyer_phone || 'No customer phone'}
                  </p>
                  <p className="text-[11px] font-bold text-[#15803D]">
                    Mode: {isPickup ? 'Pickup' : 'Delivery'}
                  </p>
                  <p className="text-xs text-[#57534E] break-words">{order.buyer_address}</p>
                  {mapMatch && (
                    <a
                      href={mapMatch[0]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-xs font-bold text-[#15803D] border border-[#BBF7D0]"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span>Open Buyer Location on Map</span>
                    </a>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    STATUS_BADGE[order.status] || STATUS_BADGE.Pending
                  }`}
                >
                  {order.status}
                </span>
              </div>

              <ul className="rounded-xl bg-white p-2.5 border border-[#EFE9DF] space-y-1 text-xs text-[#1F2937]">
                {order.items.map((item, idx) => (
                  <li key={`${item.id}-${idx}`} className="flex justify-between gap-2">
                    <span>
                      {item.name} ({item.size}) × {item.qty}
                    </span>
                    <span className="font-bold">{formatINR(item.price * item.qty)}</span>
                  </li>
                ))}
              </ul>

              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#57534E]">
                  {order.created_at
                    ? new Date(order.created_at).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : ''}
                </p>
                <p className="text-base font-extrabold text-[#15803D]">{formatINR(order.total)}</p>
              </div>

              {/* One-Tap Owner Reply Buttons */}
              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  disabled={updatingId === order.id}
                  onClick={() => void handleOneTapReply(order, 'Confirmed')}
                  className="inline-flex w-full min-h-[48px] items-center justify-center rounded-xl bg-[#15803D] px-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:opacity-60"
                >
                  ✅ Order Confirmed
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={updatingId === order.id}
                    onClick={() => void handleOneTapReply(order, 'Cancelled')}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#EFE9DF] px-2 text-xs font-bold text-[#991B1B] border border-[#FECACA] disabled:opacity-60"
                  >
                    ❌ Can&apos;t Take Order Now
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === order.id}
                    onClick={() => void handleOneTapReply(order, 'Pending-Callback')}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#EFE9DF] px-2 text-xs font-bold text-[#1C1917] border border-[#DDD5C7] disabled:opacity-60"
                  >
                    📞 We Will Call Back
                  </button>
                </div>
                {replyWarningId === order.id && (
                  <p role="alert" className="text-xs font-bold text-[#991B1B]">
                    No customer phone
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => handleGenerateSlipForOrder(order)}
                  className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-white px-3 text-xs font-bold text-[#15803D] border-2 border-[#15803D] transition hover:bg-[#ECFDF5]"
                >
                  <FileImage className="h-4 w-4 shrink-0" />
                  <span>Generate Slip &amp; WhatsApp Buyer</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleAskMetaAiOrder(order)}
                  className="inline-flex w-full min-h-[44px] items-center justify-center rounded-xl bg-white px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
                >
                  ✨ Ask Meta AI
                </button>
                {metaToastId === order.id && (
                  <p className="rounded-xl bg-[#ECFDF5] px-3 py-1.5 text-xs font-bold text-[#15803D] border border-[#BBF7D0]">
                    Copied for Meta AI - Paste in Meta AI chat.
                  </p>
                )}
              </div>

              <select
                value={order.status}
                disabled={updatingId === order.id}
                onChange={(e) =>
                  void handleStatusChange(order.id, e.target.value as BuyerOrderStatus)
                }
                aria-label={`Order status for ${order.order_code}`}
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base font-bold text-[#1F2937]"
              >
                {BUYER_ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </article>
          );
        })}
      </div>
    </section>
  );
}
