import { useState } from 'react';
import { PackageSearch, Search } from 'lucide-react';
import { trackOrderSecure } from '../lib/shopService';
import { BuyerOrderStatus, DbOrderRecord } from '../types';
import { formatINR } from '../utils/whatsapp';
import { formatReopenTime } from '../utils/shopTiming';
import { SavedRecentOrder, readRecentOrders } from '../utils/buyerMemory';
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
  const [orderCode, setOrderCode] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const [orders, setOrders] = useState<DbOrderRecord[]>([]);
  const [recentOrders] = useState<SavedRecentOrder[]>(() => readRecentOrders());

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanCode = orderCode.trim().toUpperCase();
    const digits = phone.replace(/\D/g, '');
    if (!cleanCode) {
      setError('Please enter your exact Order Code (e.g. BE-1234).');
      return;
    }
    if (digits.length < 10) {
      setError('Please enter your full 10-digit phone number.');
      return;
    }

    setLoading(true);
    setSearched(false);

    const res = await trackOrderSecure(cleanCode, digits);
    setLoading(false);
    setSearched(true);

    if (!res.ok) {
      setOrders([]);
      setError(res.error);
      return;
    }

    setOrders(res.orders);
  };

  const backSlug = orders.find((o) => o.shop_slug)?.shop_slug;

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
              Enter both your exact Order Code and full 10-digit phone number.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleTrack(e)} className="mt-4 space-y-3">
          {recentOrders.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-[#57534E]">Recent on this phone:</p>
              <div className="flex flex-wrap gap-1.5">
                {recentOrders.map((ro) => (
                  <button
                    key={`${ro.orderCode}-${ro.shopSlug}`}
                    type="button"
                    onClick={() => {
                      setOrderCode(ro.orderCode.toUpperCase());
                      if (ro.phone) {
                        setPhone(ro.phone.replace(/\D/g, '').slice(-10));
                      }
                      setError('');
                    }}
                    className="inline-flex min-h-[36px] items-center rounded-xl bg-[#ECFDF5] px-2.5 text-[11px] font-bold text-[#15803D] border border-[#BBF7D0] transition hover:bg-[#DCFCE7]"
                  >
                    #{ro.orderCode} · {ro.shopName || ro.shopSlug}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <label htmlFor="track-order-code" className="block text-sm font-semibold text-[#1F2937] mb-1">
              Order Code
            </label>
            <input
              id="track-order-code"
              type="text"
              required
              autoCapitalize="characters"
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value.toUpperCase())}
              placeholder="e.g. BE-1234"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base font-bold text-[#1F2937] placeholder:text-[#57534E] focus:border-[#15803D] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="track-phone" className="block text-sm font-semibold text-[#1F2937] mb-1">
              Full Phone Number (10 digits)
            </label>
            <input
              id="track-phone"
              type="tel"
              inputMode="numeric"
              required
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="Enter full 10-digit phone number"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] placeholder:text-[#57534E] focus:border-[#15803D] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:opacity-60"
          >
            <Search className="h-5 w-5" />
            <span>{loading ? 'Searching...' : 'Track Order'}</span>
          </button>

          <p className="text-[11px] font-medium text-[#57534E] text-center">
            Both fields are required to protect buyer privacy.
          </p>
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
          <p className="text-sm font-bold text-[#1F2937]">No matching order found.</p>
          <p className="mt-1 text-xs text-[#57534E]">
            Double-check both your exact Order Code and full 10-digit phone number from your
            WhatsApp order message.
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

              <a
                href={order.shop_slug ? `/shop/${order.shop_slug}` : '/'}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(order.shop_slug ? `/shop/${order.shop_slug}` : '/');
                }}
                className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
              >
                Back to {order.shop_name || 'Shop'}
              </a>
            </article>
          ))}
        </section>
      )}

      <a
        href={backSlug ? `/shop/${backSlug}` : '/'}
        onClick={(e) => {
          e.preventDefault();
          onNavigate(backSlug ? `/shop/${backSlug}` : '/');
        }}
        className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
      >
        {backSlug ? 'Back to Shop' : 'Back to Home'}
      </a>

      <div className="rounded-3xl bg-white p-4 text-center shadow-sm border border-[#E6DFD3] space-y-2.5">
        <p className="text-xs font-semibold text-[#57534E]">
          Want to open your own WhatsApp-first shop?
        </p>
        <a
          href="/join?mode=request"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/join?mode=request');
          }}
          className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534]"
        >
          Request Invite
        </a>
      </div>

      <SiteFooter
        onJoinClick={() => onNavigate('/join?mode=request')}
        onTermsClick={() => onNavigate('/terms')}
      />
    </main>
  );
}
