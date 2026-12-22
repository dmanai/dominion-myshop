import { useCallback, useEffect, useState } from 'react';
import { MapPin, RefreshCw } from 'lucide-react';
import { getOrdersByShopId, updateOrderStatusInSupabase } from '../lib/shopService';
import { BUYER_ORDER_STATUSES, BuyerOrderStatus, DbOrderRecord } from '../types';
import { formatINR } from '../utils/whatsapp';

interface AdminOrdersTabProps {
  shopId: string | null;
}

const STATUS_BADGE: Record<BuyerOrderStatus, string> = {
  Pending: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  Confirmed: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]',
  Packed: 'bg-[#E0F2FE] text-[#075985] border-[#BAE6FD]',
  Shipped: 'bg-[#EDE9FE] text-[#5B21B6] border-[#DDD6FE]',
  Delivered: 'bg-[#ECFDF5] text-[#166534] border-[#86EFAC]',
  Cancelled: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
};

export function AdminOrdersTab({ shopId }: AdminOrdersTabProps) {
  const [orders, setOrders] = useState<DbOrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    const res = await getOrdersByShopId(shopId);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOrders(res.orders);
  }, [shopId]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (orderId: string, nextStatus: BuyerOrderStatus) => {
    setUpdatingId(orderId);
    setError('');
    const { error: updateErr } = await updateOrderStatusInSupabase(orderId, nextStatus);
    setUpdatingId(null);
    if (updateErr) {
      setError(updateErr);
      return;
    }
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o))
    );
  };

  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-[#1F2937]">
            Buyer Orders ({orders.length})
          </h2>
          <p className="text-xs text-[#57534E]">Newest first · updates Supabase instantly.</p>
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

      <div className="space-y-3">
        {orders.map((order) => (
          <article
            key={order.id}
            className="rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3] space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[#1F2937]">{order.order_code}</p>
                <p className="text-xs font-bold text-[#1F2937]">{order.buyer_name}</p>
                <p className="text-xs text-[#57534E]">{order.buyer_phone}</p>
                <p className="text-xs text-[#57534E] break-words">{order.buyer_address}</p>
                {(() => {
                  const mapMatch = order.buyer_address.match(
                    /https?:\/\/(?:maps\.google\.com|www\.google\.com\/maps)\S+/i
                  );
                  if (!mapMatch) return null;
                  return (
                    <a
                      href={mapMatch[0]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-xs font-bold text-[#15803D] border border-[#BBF7D0]"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span>Open Buyer Location on Map</span>
                    </a>
                  );
                })()}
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
        ))}
      </div>
    </section>
  );
}
