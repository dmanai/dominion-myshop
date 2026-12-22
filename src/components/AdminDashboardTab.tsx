import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, MessageCircle, RefreshCw } from 'lucide-react';
import { getOrdersByShopId } from '../lib/shopService';
import { DbOrderRecord, ShopItem } from '../types';
import { buildWhatsAppUrl, formatINR } from '../utils/whatsapp';
import { DonateCard } from './DonateCard';

interface AdminDashboardTabProps {
  shopId: string | null;
  shopName: string;
  shopLocation?: string;
  products?: ShopItem[];
  onRestockClick?: () => void;
  donateQrUrl?: string;
  donateUpi?: string;
}

type Period = 'today' | 'week' | 'month' | 'year';

interface BarPoint {
  label: string;
  value: number;
}

function toIndianWaNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length > 10) return digits;
  return '';
}

function normalizePhone10(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function isInPeriod(dateStr: string, period: Period, now: Date): boolean {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return false;

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'today') {
    return d >= startOfToday;
  }
  if (period === 'week') {
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfToday.getDate() - 6);
    return d >= startOfWeek;
  }
  if (period === 'month') {
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }
  return d.getFullYear() === now.getFullYear();
}

export function AdminDashboardTab({
  shopId,
  shopName,
  shopLocation = '',
  products = [],
  onRestockClick,
  donateQrUrl = '',
  donateUpi = '',
}: AdminDashboardTabProps) {
  const [period, setPeriod] = useState<Period>('month');
  const [orders, setOrders] = useState<DbOrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [metaToast, setMetaToast] = useState('');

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

  const now = useMemo(() => new Date(), [orders, period]);

  const periodOrders = useMemo(
    () => orders.filter((o) => isInPeriod(o.created_at, period, now)),
    [orders, period, now]
  );

  const metrics = useMemo(() => {
    const nonCancelled = periodOrders.filter((o) => o.status !== 'Cancelled');
    const totalSales = nonCancelled.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const totalOrders = periodOrders.length;
    const confirmed = periodOrders.filter((o) => o.status === 'Confirmed').length;
    const pending = periodOrders.filter(
      (o) => o.status === 'Pending' || o.status === 'Pending-Callback'
    ).length;
    const cancelled = periodOrders.filter((o) => o.status === 'Cancelled').length;
    const avgOrder = nonCancelled.length > 0 ? Math.round(totalSales / nonCancelled.length) : 0;
    return { totalSales, totalOrders, confirmed, pending, cancelled, avgOrder };
  }, [periodOrders]);

  // Simple div bar chart series
  const chartData: BarPoint[] = useMemo(() => {
    const nonCancelled = periodOrders.filter((o) => o.status !== 'Cancelled');
    if (period === 'today') {
      const buckets: BarPoint[] = [
        { label: 'AM', value: 0 },
        { label: 'Noon', value: 0 },
        { label: 'PM', value: 0 },
        { label: 'Eve', value: 0 },
      ];
      for (const o of nonCancelled) {
        const h = new Date(o.created_at).getHours();
        const idx = h < 12 ? 0 : h < 16 ? 1 : h < 20 ? 2 : 3;
        buckets[idx].value += Number(o.total) || 0;
      }
      return buckets;
    }

    if (period === 'week') {
      const days: BarPoint[] = [];
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        const value = nonCancelled
          .filter((o) => {
            const od = new Date(o.created_at);
            return `${od.getFullYear()}-${od.getMonth()}-${od.getDate()}` === key;
          })
          .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
        days.push({ label: dayNames[d.getDay()], value });
      }
      return days;
    }

    if (period === 'month') {
      const weeks: BarPoint[] = [
        { label: 'Wk1', value: 0 },
        { label: 'Wk2', value: 0 },
        { label: 'Wk3', value: 0 },
        { label: 'Wk4', value: 0 },
        { label: 'Wk5', value: 0 },
      ];
      for (const o of nonCancelled) {
        const dom = new Date(o.created_at).getDate();
        const idx = Math.min(4, Math.floor((dom - 1) / 7));
        weeks[idx].value += Number(o.total) || 0;
      }
      return weeks;
    }

    const monthNames = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    const months = monthNames.map((label) => ({ label, value: 0 }));
    for (const o of nonCancelled) {
      const m = new Date(o.created_at).getMonth();
      if (m >= 0 && m <= 11) {
        months[m].value += Number(o.total) || 0;
      }
    }
    return months;
  }, [periodOrders, period, now]);

  const maxBar = Math.max(1, ...chartData.map((b) => b.value));

  // Top 3 products by qty + revenue for selected period
  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const o of periodOrders) {
      if (o.status === 'Cancelled') continue;
      for (const item of o.items) {
        const key = item.name || item.id;
        const prev = map.get(key) || { name: item.name || 'Item', qty: 0, revenue: 0 };
        const q = Math.max(1, Number(item.qty) || 1);
        prev.qty += q;
        prev.revenue += (Number(item.price) || 0) * q;
        map.set(key, prev);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, 3);
  }, [periodOrders]);

  // Customer of the Month (always from THIS month's Confirmed + Pending orders)
  const customerOfTheMonth = useMemo(() => {
    const eligible = orders.filter(
      (o) =>
        isInPeriod(o.created_at, 'month', now) &&
        (o.status === 'Confirmed' || o.status === 'Pending' || o.status === 'Pending-Callback')
    );
    const map = new Map<
      string,
      { name: string; phone: string; spent: number; count: number; lastDate: string }
    >();

    for (const o of eligible) {
      const phone = normalizePhone10(o.buyer_phone);
      const key = phone || o.buyer_name.toLowerCase();
      const prev = map.get(key) || {
        name: o.buyer_name || 'Customer',
        phone,
        spent: 0,
        count: 0,
        lastDate: o.created_at,
      };
      prev.spent += Number(o.total) || 0;
      prev.count += 1;
      if (new Date(o.created_at) > new Date(prev.lastDate)) {
        prev.lastDate = o.created_at;
        prev.name = o.buyer_name || prev.name;
      }
      map.set(key, prev);
    }

    const sorted = Array.from(map.values()).sort(
      (a, b) => b.spent - a.spent || b.count - a.count
    );
    return sorted[0] || null;
  }, [orders, now]);

  const periodTabs: { id: Period; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'week', label: 'This Week' },
    { id: 'month', label: 'This Month' },
    { id: 'year', label: 'This Year' },
  ];

  const handleAskMetaAi = async () => {
    const todayOrdersList = orders.filter((o) => isInPeriod(o.created_at, 'today', now));
    const todaySales = todayOrdersList
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const todayPending = todayOrdersList.filter(
      (o) => o.status === 'Pending' || o.status === 'Pending-Callback'
    ).length;

    const prompt = `I run ${shopName} in ${shopLocation || 'Nagaland'}. Today sales ₹${todaySales}, Orders ${todayOrdersList.length}, Pending ${todayPending}. Give me 3 tips to increase sales today in simple English.`;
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
    setMetaToast('Copied for Meta AI - Paste in Meta AI chat.');
    window.setTimeout(() => setMetaToast(''), 4000);
  };

  const lowStockItems = useMemo(
    () =>
      products.filter((p) => {
        if (p.track_stock === false) return false;
        const qty = Number(p.stock_qty) || 0;
        return qty <= 3;
      }),
    [products]
  );

  return (
    <div className="space-y-4">
      {lowStockItems.length > 0 && (
        <section className="rounded-3xl bg-[#FEF3C7] p-4 border border-[#FDE68A] space-y-2">
          {lowStockItems.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-2 text-xs font-bold text-[#92400E]"
            >
              <span>
                ⚠️ Stock need refill: {p.name} - Only {Math.max(0, Number(p.stock_qty) || 0)} left
              </span>
              {onRestockClick && (
                <button
                  type="button"
                  onClick={onRestockClick}
                  className="min-h-[36px] shrink-0 rounded-xl bg-white px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
                >
                  Restock
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-[#1F2937]">Sales Dashboard</h2>
            <p className="text-xs text-[#57534E]">Live calculations from Supabase orders.</p>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleAskMetaAi()}
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
        >
          <span>✨ Ask Meta AI</span>
        </button>
        {metaToast && (
          <p className="rounded-xl bg-[#ECFDF5] px-3 py-2 text-xs font-bold text-[#15803D] border border-[#BBF7D0]">
            {metaToast}
          </p>
        )}

        {/* Period Tabs */}
        <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[#EFE9DF] p-1 border border-[#E6DFD3]">
          {periodTabs.map((tab) => {
            const active = period === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriod(tab.id)}
                className={`min-h-[44px] rounded-xl px-1 text-[11px] font-bold transition ${
                  active
                    ? 'bg-[#15803D] text-white shadow-sm'
                    : 'bg-transparent text-[#57534E] hover:bg-white/70 hover:text-[#1C1917]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-bold text-[#991B1B] border border-[#FECACA]"
          >
            {error}
          </p>
        )}

        {!loading && periodOrders.length === 0 ? (
          <p className="rounded-2xl bg-[#FAF7F2] px-4 py-6 text-center text-sm font-semibold text-[#57534E] border border-[#E6DFD3]">
            No sales yet in this period
          </p>
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
              {[
                { label: 'Total Sales', value: formatINR(metrics.totalSales), accent: true },
                { label: 'Total Orders', value: String(metrics.totalOrders) },
                { label: 'Confirmed', value: String(metrics.confirmed), accent: true },
                { label: 'Pending', value: String(metrics.pending) },
                { label: 'Cancelled', value: String(metrics.cancelled) },
                { label: 'Avg Order', value: formatINR(metrics.avgOrder) },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3]"
                >
                  <p className="text-[11px] font-semibold text-[#57534E]">{card.label}</p>
                  <p
                    className={`mt-0.5 text-xl font-extrabold ${
                      card.accent ? 'text-[#15803D]' : 'text-[#1F2937]'
                    }`}
                  >
                    {card.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Simple div bar chart */}
            <div className="rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3] space-y-2">
              <p className="text-xs font-bold text-[#57534E]">
                {period === 'today'
                  ? 'Sales by Time of Day'
                  : period === 'week'
                  ? 'Sales by Day (Last 7 Days)'
                  : period === 'month'
                  ? 'Sales by Week'
                  : 'Sales by Month'}
              </p>
              <div className="flex items-end gap-1.5 h-32 pt-3">
                {chartData.map((bar) => {
                  const pct = bar.value > 0 ? Math.max(8, Math.round((bar.value / maxBar) * 100)) : 2;
                  return (
                    <div
                      key={bar.label}
                      className="flex flex-1 flex-col items-center justify-end h-full gap-1"
                    >
                      <div
                        title={`${bar.label}: ${formatINR(bar.value)}`}
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t-lg transition-all ${
                          bar.value > 0 ? 'bg-[#15803D]' : 'bg-[#DDD5C7]'
                        }`}
                      />
                      <span className="text-[10px] font-bold text-[#57534E]">{bar.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top 3 Products */}
            {topProducts.length > 0 && (
              <div className="rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3] space-y-2">
                <p className="text-xs font-bold text-[#57534E]">Top 3 Products</p>
                <div className="space-y-1.5">
                  {topProducts.map((prod, idx) => (
                    <div
                      key={prod.name}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 border border-[#EFE9DF] text-xs"
                    >
                      <span className="font-bold text-[#1F2937] truncate">
                        {idx + 1}. {prod.name}
                      </span>
                      <span className="shrink-0 font-bold text-[#15803D]">
                        {prod.qty} sold · {formatINR(prod.revenue)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Customer of the Month */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
            <Award className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-[#1F2937]">
              🏆 Customer of the Month
            </h2>
            <p className="text-xs text-[#57534E]">Highest total spent this month (Confirmed + Pending).</p>
          </div>
        </div>

        {!customerOfTheMonth ? (
          <p className="rounded-2xl bg-[#FAF7F2] px-4 py-4 text-center text-xs font-medium text-[#57534E] border border-[#E6DFD3]">
            No sales yet in this period
          </p>
        ) : (
          <div className="rounded-2xl bg-[#ECFDF5] p-3.5 border border-[#BBF7D0] space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-base font-extrabold text-[#1F2937]">
                  {customerOfTheMonth.name}
                </p>
                <p className="text-xs font-semibold text-[#57534E]">
                  {customerOfTheMonth.phone || 'No phone'}
                </p>
              </div>
              <p className="text-lg font-extrabold text-[#15803D]">
                {formatINR(customerOfTheMonth.spent)}
              </p>
            </div>

            <div className="flex items-center justify-between text-xs font-semibold text-[#57534E]">
              <span>{customerOfTheMonth.count} orders</span>
              <span>
                Last:{' '}
                {new Date(customerOfTheMonth.lastDate).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                })}
              </span>
            </div>

            {customerOfTheMonth.phone && (
              <a
                href={buildWhatsAppUrl(
                  toIndianWaNumber(customerOfTheMonth.phone),
                  `Hello ${customerOfTheMonth.name}, thank you! You are our Customer of the Month at ${shopName} with ${formatINR(customerOfTheMonth.spent)}. We appreciate you!`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534]"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>Message on WhatsApp</span>
              </a>
            )}
          </div>
        )}
      </section>

      <DonateCard qrUrl={donateQrUrl} upiId={donateUpi} />
    </div>
  );
}
