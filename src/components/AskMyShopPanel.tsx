import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  MessageCircle,
  Send,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { DbOrderRecord, PLAN_MONTHLY_QUOTAS, PlanTier, ShopItem } from '../types';
import { SUPPORT_WHATSAPP } from '../config/shopConfig';
import { fetchMonthlyUsage, incrementMonthlyUsage, readLocalUsage } from '../utils/monthlyUsage';
import { buildWhatsAppUrl, formatINR } from '../utils/whatsapp';

interface AskMyShopPanelProps {
  shopId?: string | null;
  plan?: PlanTier;
  shopName: string;
  shopSlug: string;
  shopPhoto?: string;
  shopStatus?: string;
  openTime?: string;
  closeTime?: string;
  products: ShopItem[];
  orders: DbOrderRecord[];
  onGoToTab?: (tab: 'orders' | 'order-kit' | 'customers' | 'manage' | 'products') => void;
  onOpenSubscription?: () => void;
}

type ChipId = 'sales' | 'orders' | 'crm' | 'install' | 'health';

function normalizePhone10(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function toIndianWaNumber(phone10: string): string {
  const digits = phone10.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

function inRange(dateStr: string, days: 'today' | 'week' | 'month' | 'year', now: Date): boolean {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return false;
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (days === 'today') return d >= startToday;
  if (days === 'week') {
    const startWeek = new Date(startToday);
    startWeek.setDate(startToday.getDate() - 6);
    return d >= startWeek;
  }
  if (days === 'month') {
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }
  return d.getFullYear() === now.getFullYear();
}

export function AskMyShopPanel({
  shopId = null,
  plan = 'Free',
  shopName,
  shopSlug,
  shopPhoto = '',
  shopStatus = 'LIVE',
  openTime = '',
  closeTime = '',
  products,
  orders,
  onGoToTab,
  onOpenSubscription,
}: AskMyShopPanelProps) {
  const [activeChip, setActiveChip] = useState<ChipId>('sales');
  const [question, setQuestion] = useState('');
  const [customReply, setCustomReply] = useState<{ title: string; body: string } | null>(null);
  const [usageCount, setUsageCount] = useState<number>(() => readLocalUsage(shopId, 'ask_myshop'));
  const [limitHit, setLimitHit] = useState(false);

  const monthlyLimit = PLAN_MONTHLY_QUOTAS[plan]?.askMyShop ?? null;

  useEffect(() => {
    let active = true;
    void fetchMonthlyUsage(shopId, 'ask_myshop').then((c) => {
      if (active) setUsageCount(c);
    });
    return () => {
      active = false;
    };
  }, [shopId]);

  const upgradeUrl = SUPPORT_WHATSAPP
    ? buildWhatsAppUrl(
        SUPPORT_WHATSAPP,
        `Hello Tribal Harvest! I reached my monthly Ask MyShop limit for ${shopName}${
          shopSlug ? ` (/shop/${shopSlug})` : ''
        } and want to upgrade my plan.`
      )
    : '';

  const live = useMemo(() => {
    const now = new Date();
    const sumSales = (list: DbOrderRecord[]) =>
      list
        .filter((o) => o.status !== 'Cancelled')
        .reduce((acc, o) => acc + (Number(o.total) || 0), 0);

    const todayList = orders.filter((o) => inRange(o.created_at, 'today', now));
    const weekList = orders.filter((o) => inRange(o.created_at, 'week', now));
    const monthList = orders.filter((o) => inRange(o.created_at, 'month', now));
    const yearList = orders.filter((o) => inRange(o.created_at, 'year', now));

    const pendingOrders = orders.filter(
      (o) => o.status === 'Pending' || o.status === 'Pending-Callback'
    );
    const confirmedOrders = orders.filter(
      (o) => o.status === 'Confirmed' || o.status === 'Packed' || o.status === 'Shipped'
    );
    const preOrders = orders.filter((o) => o.is_preorder || o.status === 'Pre-Order');
    const deliveredOrders = orders.filter((o) => o.status === 'Delivered');

    // Customers CRM
    const cmap = new Map<
      string,
      { name: string; phone: string; count: number; spent: number; lastAt: number }
    >();
    for (const o of orders) {
      const phone = normalizePhone10(o.buyer_phone);
      if (!phone) continue;
      const ts = new Date(o.created_at).getTime() || 0;
      const prev = cmap.get(phone) || {
        name: o.buyer_name || 'Customer',
        phone,
        count: 0,
        spent: 0,
        lastAt: ts,
      };
      prev.count += 1;
      if (o.status !== 'Cancelled') prev.spent += Number(o.total) || 0;
      if (ts > prev.lastAt) {
        prev.lastAt = ts;
        prev.name = o.buyer_name || prev.name;
      }
      cmap.set(phone, prev);
    }

    const customers = Array.from(cmap.values()).sort((a, b) => b.spent - a.spent);
    const topBuyer = customers[0] || null;
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const sleeping = customers.filter((c) => c.lastAt < thirtyDaysAgo);

    // Health checks
    const hasPhoto = Boolean(shopPhoto && /^https?:\/\//i.test(shopPhoto.trim())) ||
      Boolean(shopPhoto && /^data:image\//i.test(shopPhoto.trim()));
    const hasProducts = products.length > 0;
    const hasHours = Boolean(openTime && closeTime);
    const isSetup = shopStatus === 'SETUP';
    const healthIssues: string[] = [];
    if (!hasPhoto) healthIssues.push('Add a shop logo/photo in the Shop tab so buyers trust your page.');
    if (!hasProducts) healthIssues.push('Add your first products with clear ₹ prices.');
    if (!hasHours) healthIssues.push('Set your Open & Close hours (IST) in the Shop tab.');
    if (isSetup) healthIssues.push('Your shop is still in SETUP mode — switch it to LIVE when ready.');

    return {
      todaySales: sumSales(todayList),
      weekSales: sumSales(weekList),
      monthSales: sumSales(monthList),
      yearSales: sumSales(yearList),
      todayCount: todayList.length,
      weekCount: weekList.length,
      monthCount: monthList.length,
      yearCount: yearList.length,
      pendingOrders,
      confirmedOrders,
      preOrders,
      deliveredOrders,
      totalCustomers: customers.length,
      topBuyer,
      sleeping,
      healthIssues,
    };
  }, [orders, products, shopPhoto, shopStatus, openTime, closeTime]);

  const liveLink = shopSlug
    ? `https://myshop.hornbillaistudio.in/shop/${shopSlug}`
    : 'https://myshop.hornbillaistudio.in';

  const consumeAskQuota = async (): Promise<boolean> => {
    if (monthlyLimit !== null && usageCount >= monthlyLimit) {
      setLimitHit(true);
      return false;
    }
    setLimitHit(false);
    const next = await incrementMonthlyUsage(shopId, 'ask_myshop');
    setUsageCount(next);
    return true;
  };

  const handleChip = async (id: ChipId) => {
    const allowed = await consumeAskQuota();
    if (!allowed) return;
    setActiveChip(id);
    setCustomReply(null);
  };

  const handleAskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim().toLowerCase();
    if (!q) return;
    const allowed = await consumeAskQuota();
    if (!allowed) return;

    if (q.includes('sale') || q.includes('revenue') || q.includes('earn') || q.includes('money')) {
      setCustomReply({
        title: 'Live Sales Answer',
        body: `Today: ${formatINR(live.todaySales)} (${live.todayCount} orders) · This Week: ${formatINR(live.weekSales)} (${live.weekCount}) · This Month: ${formatINR(live.monthSales)} (${live.monthCount}) · This Year: ${formatINR(live.yearSales)} (${live.yearCount}).`,
      });
      return;
    }
    if (q.includes('pending') || q.includes('deliver') || q.includes('order') || q.includes('pre-order')) {
      setCustomReply({
        title: 'Orders Status Breakdown',
        body: `Pending: ${live.pendingOrders.length} · Pre-Orders: ${live.preOrders.length} · Confirmed/Active: ${live.confirmedOrders.length} · Delivered: ${live.deliveredOrders.length}. Total orders: ${orders.length}.`,
      });
      return;
    }
    if (q.includes('sleep') || q.includes('customer') || q.includes('crm') || q.includes('buyer') || q.includes('top')) {
      const topLine = live.topBuyer
        ? `Top buyer: ${live.topBuyer.name} (${formatINR(live.topBuyer.spent)}, ${live.topBuyer.count} orders).`
        : 'No buyers yet.';
      setCustomReply({
        title: 'Customers & CRM Answer',
        body: `Total unique customers: ${live.totalCustomers}. Sleeping customers (30+ days inactive): ${live.sleeping.length}. ${topLine}`,
      });
      return;
    }
    if (q.includes('install') || q.includes('home') || q.includes('app') || q.includes('qr') || q.includes('share') || q.includes('tip')) {
      handleChip('install');
      return;
    }
    if (q.includes('health') || q.includes('check') || q.includes('setup') || q.includes('photo') || q.includes('missing')) {
      handleChip('health');
      return;
    }

    setCustomReply({
      title: `Snapshot for ${shopName}`,
      body: `You have ${products.length} product(s), ${orders.length} total order(s), ${live.pendingOrders.length} pending, and ${formatINR(live.monthSales)} in sales this month. Try asking about "sales", "pending orders", "sleeping customers", "how to install", or "shop health".`,
    });
  };

  const chips: { id: ChipId; label: string; icon: typeof TrendingUp }[] = [
    { id: 'sales', label: 'Sales Summary', icon: TrendingUp },
    { id: 'orders', label: 'Pending & Delivered Orders', icon: ClipboardList },
    { id: 'crm', label: 'CRM & Sleeping Customers', icon: Users },
    { id: 'install', label: 'How to Install & Get Sales', icon: CheckCircle2 },
    { id: 'health', label: 'Shop Health Check', icon: Activity },
  ];

  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE]">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-[#1F2937]">Ask MyShop</h2>
            <p className="text-xs text-[#57534E]">
              Instant built-in answers from your live shop data. No API keys needed.
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold border ${
            monthlyLimit === null
              ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]'
              : usageCount >= monthlyLimit
              ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
              : 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]'
          }`}
        >
          {monthlyLimit === null
            ? 'Unlimited · Gold'
            : `${usageCount} / ${monthlyLimit} questions this mo`}
        </span>
      </div>

      {limitHit && monthlyLimit !== null && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FEF3C7] p-3 border border-[#FDE68A] space-y-2"
        >
          <p className="text-xs font-extrabold text-[#92400E]">
            Monthly limit reached ({monthlyLimit}/{monthlyLimit}) · Resets on the 1st
          </p>
          {onOpenSubscription ? (
            <button
              type="button"
              onClick={onOpenSubscription}
              className="inline-flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white"
            >
              <span>Upgrade Plan in My Subscription</span>
            </button>
          ) : upgradeUrl ? (
            <a
              href={upgradeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Upgrade on WhatsApp</span>
            </a>
          ) : null}
        </div>
      )}

      {/* 1-tap smart quick-action chips */}
      <div className="flex flex-wrap gap-1.5">
        {chips.map((chip) => {
          const Icon = chip.icon;
          const active = activeChip === chip.id && !customReply;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => void handleChip(chip.id)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold border transition ${
                active
                  ? 'bg-[#059669] text-white border-[#059669] shadow-sm'
                  : 'bg-[#FAF7F2] text-[#1C1917] border-[#DDD5C7] hover:bg-[#EFE9DF]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{chip.label}</span>
            </button>
          );
        })}
      </div>

      {/* Question Input */}
      <form onSubmit={(e) => void handleAskSubmit(e)} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about sales, pending orders, sleeping customers..."
          aria-label="Ask MyShop a question"
          className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3 text-sm text-[#1F2937] focus:border-[#059669] focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Ask MyShop"
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#059669] px-3 text-white transition hover:bg-[#047857]"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>

      {/* Answer Card */}
      <div className="rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3] space-y-2.5 text-xs text-[#1F2937]">
        {customReply ? (
          <>
            <p className="text-sm font-extrabold text-[#059669]">{customReply.title}</p>
            <p className="leading-relaxed text-[#57534E]">{customReply.body}</p>
          </>
        ) : activeChip === 'sales' ? (
          <>
            <p className="text-sm font-extrabold text-[#059669]">Live Sales Summary</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-white p-2.5 border border-[#EFE9DF]">
                <p className="text-[10px] font-semibold text-[#57534E]">Today</p>
                <p className="text-base font-extrabold text-[#1F2937]">{formatINR(live.todaySales)}</p>
                <p className="text-[10px] text-[#57534E]">{live.todayCount} orders</p>
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-[#EFE9DF]">
                <p className="text-[10px] font-semibold text-[#57534E]">This Week</p>
                <p className="text-base font-extrabold text-[#1F2937]">{formatINR(live.weekSales)}</p>
                <p className="text-[10px] text-[#57534E]">{live.weekCount} orders</p>
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-[#EFE9DF]">
                <p className="text-[10px] font-semibold text-[#57534E]">This Month</p>
                <p className="text-base font-extrabold text-[#059669]">{formatINR(live.monthSales)}</p>
                <p className="text-[10px] text-[#57534E]">{live.monthCount} orders</p>
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-[#EFE9DF]">
                <p className="text-[10px] font-semibold text-[#57534E]">This Year</p>
                <p className="text-base font-extrabold text-[#1F2937]">{formatINR(live.yearSales)}</p>
                <p className="text-[10px] text-[#57534E]">{live.yearCount} orders</p>
              </div>
            </div>
          </>
        ) : activeChip === 'orders' ? (
          <>
            <p className="text-sm font-extrabold text-[#2563EB]">Pending &amp; Delivered Orders</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-[#FEF3C7] p-2 border border-[#FDE68A]">
                <p className="text-[10px] font-bold text-[#92400E]">Pending</p>
                <p className="text-lg font-extrabold text-[#92400E]">{live.pendingOrders.length}</p>
              </div>
              <div className="rounded-xl bg-[#FFF7ED] p-2 border border-[#FED7AA]">
                <p className="text-[10px] font-bold text-[#9A3412]">Pre-Order</p>
                <p className="text-lg font-extrabold text-[#9A3412]">{live.preOrders.length}</p>
              </div>
              <div className="rounded-xl bg-[#E0F2FE] p-2 border border-[#BAE6FD]">
                <p className="text-[10px] font-bold text-[#075985]">Confirmed</p>
                <p className="text-lg font-extrabold text-[#075985]">{live.confirmedOrders.length}</p>
              </div>
              <div className="rounded-xl bg-[#ECFDF5] p-2 border border-[#BBF7D0]">
                <p className="text-[10px] font-bold text-[#166534]">Delivered</p>
                <p className="text-lg font-extrabold text-[#166534]">{live.deliveredOrders.length}</p>
              </div>
            </div>
            {live.pendingOrders.length > 0 ? (
              <div className="space-y-1.5">
                <p className="font-bold text-[#1F2937]">Action needed:</p>
                {live.pendingOrders.slice(0, 3).map((o) => (
                  <p key={o.id} className="rounded-lg bg-white px-2.5 py-1.5 border border-[#EFE9DF]">
                    <strong>{o.order_code}</strong> · {o.buyer_name} · {formatINR(o.total)}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-[#57534E]">All caught up — no pending orders waiting right now.</p>
            )}
            {onGoToTab && (
              <button
                type="button"
                onClick={() => onGoToTab('orders')}
                className="inline-flex min-h-[40px] items-center rounded-xl bg-[#2563EB] px-3 text-xs font-bold text-white"
              >
                Open Orders Tab
              </button>
            )}
          </>
        ) : activeChip === 'crm' ? (
          <>
            <p className="text-sm font-extrabold text-[#EA580C]">CRM &amp; Sleeping Customers</p>
            <p className="text-[#57534E]">
              <strong className="text-[#1F2937]">{live.totalCustomers}</strong> total customers
              {live.topBuyer ? (
                <>
                  {' '}
                  · Top buyer: <strong className="text-[#1F2937]">{live.topBuyer.name}</strong> (
                  {formatINR(live.topBuyer.spent)})
                </>
              ) : null}
            </p>
            {live.sleeping.length === 0 ? (
              <p className="text-[#57534E]">No sleeping customers (30+ days inactive) right now.</p>
            ) : (
              <div className="space-y-1.5">
                <p className="font-bold text-[#991B1B]">
                  {live.sleeping.length} sleeping customer(s) to follow up:
                </p>
                {live.sleeping.slice(0, 3).map((c) => (
                  <div
                    key={c.phone}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 border border-[#EFE9DF]"
                  >
                    <span className="truncate font-semibold text-[#1F2937]">
                      {c.name} ({c.phone})
                    </span>
                    <a
                      href={buildWhatsAppUrl(
                        toIndianWaNumber(c.phone),
                        `Hello ${c.name}, we miss you at ${shopName}! Fresh stock is available today. Order here: ${liveLink}`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-[#15803D] px-2.5 text-[11px] font-bold text-white"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Follow Up</span>
                    </a>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : activeChip === 'install' ? (
          <>
            <p className="text-sm font-extrabold text-[#7C3AED]">How to Install &amp; Get Sales</p>
            <ol className="space-y-1.5 list-decimal list-inside text-[#57534E] leading-relaxed">
              <li>
                <strong className="text-[#1F2937]">Add to Home Screen:</strong> On Android Chrome
                tap ⋮ → <em>Add to Home screen</em>. On iPhone Safari tap Share →{' '}
                <em>Add to Home Screen</em>.
              </li>
              <li>
                <strong className="text-[#1F2937]">Add your first products:</strong> Open the{' '}
                <em>Shop</em> tab and upload clear photos with ₹ prices.
              </li>
              <li>
                <strong className="text-[#1F2937]">Download your Order Kit:</strong> Open{' '}
                <em>Order Kit</em>, download your A4 QR counter poster &amp; 9:16 Status card.
              </li>
              <li>
                <strong className="text-[#1F2937]">Share daily:</strong> Post your Status card and
                shop link on WhatsApp Status &amp; local Facebook groups.
              </li>
            </ol>
            {onGoToTab && (
              <button
                type="button"
                onClick={() => onGoToTab('order-kit')}
                className="inline-flex min-h-[40px] items-center rounded-xl bg-[#7C3AED] px-3 text-xs font-bold text-white"
              >
                Open Order Kit Tab
              </button>
            )}
          </>
        ) : (
          <>
            <p className="text-sm font-extrabold text-[#0D9488]">Shop Health Check</p>
            {live.healthIssues.length === 0 ? (
              <p className="font-bold text-[#15803D]">
                Everything looks great! Photo, products ({products.length}), hours, and live status
                are all set.
              </p>
            ) : (
              <ul className="space-y-1.5 list-disc list-inside text-[#92400E]">
                {live.healthIssues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            )}
            {onGoToTab && live.healthIssues.length > 0 && (
              <button
                type="button"
                onClick={() => onGoToTab('manage')}
                className="inline-flex min-h-[40px] items-center rounded-xl bg-[#0D9488] px-3 text-xs font-bold text-white"
              >
                Fix in Shop Tab
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
