import { useState } from 'react';
import { PackageSearch, Search } from 'lucide-react';
import { getOrdersByBuyerPhone } from '../lib/shopService';
import { BuyerOrderStatus, DbOrderRecord } from '../types';
import { formatINR } from '../utils/whatsapp';
import { formatReopenTime } from '../utils/shopTiming';
import { SiteFooter } from './SiteFooter';

interface TrackOrderPageProps {
  onNavigate: (path: string) => void;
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

export function TrackOrderPage({ onNavigate }: TrackOrderPageProps) {
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const [orders, setOrders] = useState<DbOrderRecord[]>([]);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    setSearched(false);

    const res = await getOrdersByBuyerPhone(phone);
    setLoading(false);
    setSearched(true);

    if (!res.ok) {
      setOrders([]);
      setError(res.error);
      return;
    }

    setOrders(res.orders);
  };

  return (
    <main className="mx-auto w-full max-w-[440px] px-4 pt-6 pb-20 space-y-4 overflow-x-hidden">
      <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#E6DFD3]">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
            <PackageSearch className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-[#1F2937]">Track Your Order</h1>
            <p className="text-xs font-medium text-[#57534E]">
              Enter your phone number. No login or password needed.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleTrack(e)} className="mt-4 space-y-3">
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="Enter 10-digit phone number"
            aria-label="Buyer phone number"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:opacity-60"
          >
            <Search className="h-5 w-5" />
            <span>{loading ? 'Searching...' : 'Track Order'}</span>
          </button>
        </form>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-bold text-[#991B1B] border border-[#FECACA]"
          >
            {error}
          </p>
        )}
      </section>

      {searched && !error && orders.length === 0 && (
        <section className="rounded-3xl bg-white p-6 text-center shadow-sm border border-[#E6DFD3]">
          <p className="text-sm font-bold text-[#1F2937]">No orders found for this number.</p>
          <p className="mt-1 text-xs text-[#57534E]">
            Check the 10-digit phone number you used when placing the order.
          </p>
        </section>
      )}

      {orders.length > 0 && (
        <section className="space-y-3">
          {orders.map((order) => (
            <article
              key={order.id}
              className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-base font-extrabold text-[#1F2937]">{order.order_code}</p>
                    {(order.is_preorder || order.status === 'Pre-Order') && (
                      <span className="inline-flex items-center rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E] border border-[#FDE68A]">
                        Pre-Order
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-[#15803D]">
                    {order.shop_name || (order.shop_slug ? order.shop_slug : 'Shop')}
                  </p>
                  {(order.is_preorder || order.status === 'Pre-Order') &&
                    order.expected_reopen_at && (
                      <p className="text-[11px] font-bold text-[#B45309]">
                        Expected reopen: {formatReopenTime(order.expected_reopen_at)}
                      </p>
                    )}
                  <p className="text-[11px] font-semibold text-[#57534E]">
                    Mode:{' '}
                    {/^pickup/i.test(order.buyer_address.trim()) ? 'Pickup' : 'Delivery'}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                    STATUS_BADGE[order.status] || STATUS_BADGE.Pending
                  }`}
                >
                  {order.status}
                </span>
              </div>

              <ul className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-1 text-xs text-[#1F2937]">
                {order.items.map((item, idx) => (
                  <li key={`${item.id}-${idx}`} className="flex justify-between gap-2">
                    <span className="font-medium">
                      {item.name} ({item.size}) × {item.qty}
                    </span>
                    <span className="font-bold shrink-0">{formatINR(item.price * item.qty)}</span>
                  </li>
                ))}
              </ul>

              <div className="flex items-center justify-between pt-0.5">
                <p className="text-xs text-[#57534E]">
                  {order.created_at
                    ? new Date(order.created_at).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : ''}
                </p>
                <p className="text-base font-extrabold text-[#15803D]">{formatINR(order.total)}</p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(order.shop_slug ? `/shop/${order.shop_slug}` : '/')}
                className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
              >
                Back to {order.shop_name || 'Shop'}
              </button>
            </article>
          ))}
        </section>
      )}

      <button
        type="button"
        onClick={() => {
          const slug = orders.find((o) => o.shop_slug)?.shop_slug;
          onNavigate(slug ? `/shop/${slug}` : '/');
        }}
        className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
      >
        Back to Shop
      </button>

      <div className="rounded-3xl bg-white p-4 text-center shadow-sm border border-[#E6DFD3] space-y-2.5">
        <p className="text-xs font-semibold text-[#57534E]">
          Want to open your own WhatsApp-first shop?
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/join?mode=request')}
          className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534]"
        >
          Request Invite
        </button>
      </div>

      <SiteFooter onJoinClick={() => onNavigate('/join?mode=request')} />
    </main>
  );
}
