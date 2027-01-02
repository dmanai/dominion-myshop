import { Suspense, lazy, useEffect, useState } from 'react';
import { MessageCircle, PackageSearch, Store } from 'lucide-react';
import { CONFIG } from './config/shopConfig';
import {
  OrderSlipData,
  OrderStatus,
  ShopConfig,
  TrackerEntry,
} from './types';
import { TrustHeader } from './components/TrustHeader';
import { MiniCatalog } from './components/MiniCatalog';
import { JoinShopPage } from './components/JoinShopPage';
import { TrackOrderPage } from './components/TrackOrderPage';
import { TermsPage } from './components/TermsPage';

const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
import { SaveShopOptions, getShopBySlug, saveShopToSupabase } from './lib/shopService';
import { buildWhatsAppUrl } from './utils/whatsapp';
import {
  evaluateShopAvailability,
  formatReopenCountdown,
  formatReopenTime,
} from './utils/shopTiming';
import { SiteFooter } from './components/SiteFooter';
import { BrandBar } from './components/BrandBar';
import { ShopFaq } from './components/ShopFaq';

const TRACKER_STORAGE_KEY = 'wa_first_nagaland_tracker_v1';

interface ParsedRoute {
  mode: 'home' | 'shop' | 'admin' | 'join' | 'track' | 'terms' | 'not_found';
  slug: string;
}

function parseRoute(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') {
    return { mode: 'home', slug: '' };
  }
  if (clean === '/join') {
    return { mode: 'join', slug: '' };
  }
  if (clean === '/track') {
    return { mode: 'track', slug: '' };
  }
  if (clean === '/terms') {
    return { mode: 'terms', slug: '' };
  }
  const shopAdminMatch = clean.match(/^\/shop\/([^/]+)\/admin$/i);
  if (shopAdminMatch) {
    return { mode: 'admin', slug: decodeURIComponent(shopAdminMatch[1]).toLowerCase() };
  }
  const shopMatch = clean.match(/^\/shop\/([^/]+)$/i);
  if (shopMatch) {
    return { mode: 'shop', slug: decodeURIComponent(shopMatch[1]).toLowerCase() };
  }
  return { mode: 'not_found', slug: '' };
}

function loadStoredTracker(): TrackerEntry[] {
  try {
    const raw = localStorage.getItem(TRACKER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrackerEntry[]) : [];
  } catch {
    return [];
  }
}

function getDefaultDeliveryDate(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.toISOString().split('T')[0];
}

export function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const route = parseRoute(pathname);

  const [config, setConfig] = useState<ShopConfig>(CONFIG);
  const [shopId, setShopId] = useState<string | null>(null);
  const [passwordHash, setPasswordHash] = useState<string | null>(null);
  const [loadingShop, setLoadingShop] = useState<boolean>(false);
  const [notFoundSlug, setNotFoundSlug] = useState<string | null>(null);
  const [supabaseError, setSupabaseError] = useState<string | null>(null);

  const [trackerEntries, setTrackerEntries] = useState<TrackerEntry[]>(() => loadStoredTracker());
  const [homeInviteCode, setHomeInviteCode] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [slipData, setSlipData] = useState<OrderSlipData>(() => ({
    buyer_name: '',
    item_id: '',
    qty: 1,
    payment_mode: 'COD',
    delivery_date: getDefaultDeliveryDate(),
  }));

  useEffect(() => {
    const handlePopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Load shop + products STRICTLY from Supabase on /shop/:slug and /shop/:slug/admin
  useEffect(() => {
    if (route.mode !== 'shop' && route.mode !== 'admin') {
      setLoadingShop(false);
      setNotFoundSlug(null);
      setSupabaseError(null);
      return;
    }

    let active = true;
    const slug = route.slug;

    setLoadingShop(true);
    setNotFoundSlug(null);
    setSupabaseError(null);
    setShopId(null);
    setPasswordHash(null);

    void getShopBySlug(slug).then((response) => {
      if (!active) return;

      if (response.status === 'error') {
        setSupabaseError(response.message);
        setLoadingShop(false);
        return;
      }

      if (response.status === 'not_found') {
        setNotFoundSlug(response.slug);
        setLoadingShop(false);
        return;
      }

      setShopId(response.data.shopId);
      setPasswordHash(response.data.passwordHash);
      setConfig(response.data.config);
      setSlipData((prev) => ({
        ...prev,
        item_id: response.data.config.items[0]?.id || '',
      }));
      setLoadingShop(false);
    });

    return () => {
      active = false;
    };
  }, [route.mode, route.slug]);

  useEffect(() => {
    const allowIndexing = import.meta.env.VITE_ALLOW_INDEXING === 'true';
    const isPrivateRoute =
      route.mode === 'track' ||
      route.mode === 'admin' ||
      route.mode === 'not_found' ||
      Boolean(notFoundSlug);
    const robotsContent =
      allowIndexing && !isPrivateRoute ? 'index, follow' : 'noindex, nofollow';

    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = robotsContent;

    if (route.mode === 'not_found') {
      document.title = 'Page Not Found — MyShop';
    } else if (route.mode === 'terms') {
      document.title = 'Terms & Guidelines — MyShop';
    } else if (route.mode === 'join') {
      document.title = 'Create Your Shop in 1 Minute — MyShop';
    } else if (route.mode === 'track') {
      document.title = 'Track Your Order — MyShop';
    } else if (route.mode === 'home') {
      document.title = 'MyShop — Hornbill AI Studio · Nagaland';
    } else if (config.shop_name) {
      document.title =
        route.mode === 'admin'
          ? `Admin — ${config.shop_name}`
          : `${config.shop_name}${config.town ? ` — ${config.town}` : ''}`;
    } else {
      document.title = 'MyShop — Hornbill AI Studio · Nagaland';
    }
  }, [config.shop_name, config.town, route.mode, notFoundSlug]);

  useEffect(() => {
    try {
      localStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(trackerEntries));
    } catch {
      // Storage unavailable
    }
  }, [trackerEntries]);

  // Tick every 1s on storefront only while locked with a future reopen_at countdown
  useEffect(() => {
    if (route.mode !== 'shop' || !config.reopen_at) return;
    const isLockedFlag = Boolean(
      config.is_locked || config.shop_status === 'LOCKED' || config.shop_status === 'PAUSED'
    );
    if (!isLockedFlag) return;
    const reopenTarget = new Date(config.reopen_at).getTime();
    if (!Number.isFinite(reopenTarget) || reopenTarget <= Date.now()) return;

    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= reopenTarget) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [route.mode, config.is_locked, config.shop_status, config.reopen_at]);

  const navigateTo = (path: string) => {
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== path) {
      window.history.pushState({}, '', path);
    }
    const nextPathname = path.split('?')[0] || '/';
    setPathname(nextPathname);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveConfig = async (
    next: ShopConfig,
    newPassword?: string,
    options?: SaveShopOptions
  ): Promise<string | null> => {
    if (!shopId) {
      return 'Shop is not loaded from Supabase.';
    }
    const { error } = await saveShopToSupabase(shopId, next, newPassword, options);
    if (error) return error;

    const refreshed = await getShopBySlug(route.slug);
    if (refreshed.status === 'error') {
      return refreshed.message;
    }
    if (refreshed.status === 'ok') {
      setConfig((prev) => ({
        ...refreshed.data.config,
        // Preserve hydrated whatsapp_number when public_shops omits whatsapp
        whatsapp_number:
          refreshed.data.config.whatsapp_number ||
          next.whatsapp_number ||
          prev.whatsapp_number,
      }));
      setPasswordHash(refreshed.data.passwordHash);
    } else {
      setConfig(next);
    }
    return null;
  };

  const handleResetConfig = () => {
    void getShopBySlug(route.slug).then((response) => {
      if (response.status === 'ok') {
        setConfig(response.data.config);
      }
    });
  };

  const handleAddTrackerEntry = (entry: Omit<TrackerEntry, 'id' | 'updated_at'>) => {
    const newEntry: TrackerEntry = {
      ...entry,
      id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      updated_at: new Date().toISOString(),
    };
    setTrackerEntries((prev) => [newEntry, ...prev]);
  };

  const handleUpdateTrackerStatus = (id: string, status: OrderStatus) => {
    setTrackerEntries((prev) =>
      prev.map((entry) =>
        entry.id === id ? { ...entry, status, updated_at: new Date().toISOString() } : entry
      )
    );
  };

  const handleDeleteTrackerEntry = (id: string) => {
    setTrackerEntries((prev) => prev.filter((entry) => entry.id !== id));
  };

  if (route.mode === 'home') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] flex flex-col px-4 py-6 overflow-x-hidden">
        <BrandBar onHomeClick={() => navigateTo('/')} />
        <main className="mx-auto my-auto w-full max-w-[440px] space-y-4">
          <section className="rounded-3xl bg-white p-6 shadow-sm border border-[#E6DFD3] text-center space-y-4">
            <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
              <Store className="h-8 w-8" />
            </div>

            <div>
              <h1 className="text-2xl font-extrabold text-[#1F2937]">
                MyShop - Hornbill AI Studio
              </h1>
              <p className="mt-1 text-xs font-bold text-[#15803D]">
                Tribal Harvest Initiative · Chumoukedima, Nagaland
              </p>
              <p className="mt-1.5 text-sm text-[#57534E]">
                Simple WhatsApp-first mini shops for small businesses.
              </p>
            </div>

            <div className="space-y-3 pt-1">
              <a
                href="/join?mode=request"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/join?mode=request');
                }}
                className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white shadow-sm transition hover:bg-[#166534]"
              >
                <Store className="h-5 w-5" />
                <span>Request Invite</span>
              </a>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = homeInviteCode.trim().toUpperCase();
                  if (clean) {
                    navigateTo(`/join?code=${encodeURIComponent(clean)}`);
                  } else {
                    navigateTo('/join');
                  }
                }}
                className="space-y-2 rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] text-left"
              >
                <label
                  htmlFor="home-invite-code"
                  className="block text-xs font-bold text-[#1C1917]"
                >
                  Have an Invite Code? Enter Code
                </label>
                <div className="flex gap-2">
                  <input
                    id="home-invite-code"
                    type="text"
                    value={homeInviteCode}
                    onChange={(e) => setHomeInviteCode(e.target.value.toUpperCase())}
                    placeholder="MS-XXXXXX"
                    className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base font-bold text-[#1F2937] placeholder:text-[#57534E]"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl bg-white px-4 text-sm font-bold text-[#15803D] border border-[#15803D] transition hover:bg-[#ECFDF5]"
                  >
                    Enter
                  </button>
                </div>
              </form>

              <a
                href="/track"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/track');
                }}
                className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-transparent px-4 text-sm font-semibold text-[#57534E] transition hover:text-[#1C1917]"
              >
                <PackageSearch className="h-4 w-4 text-[#15803D]" />
                <span>Track Your Order</span>
              </a>
            </div>
          </section>

          {/* How Ordering Works */}
          <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#E6DFD3] space-y-3">
            <h2 className="text-base font-extrabold text-[#1F2937] text-center">
              How Ordering Works
            </h2>
            <ol className="space-y-2.5 text-left text-sm text-[#57534E]">
              <li className="flex items-start gap-3">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECFDF5] text-xs font-extrabold text-[#15803D] border border-[#BBF7D0]">
                  1
                </span>
                <span>
                  <strong className="text-[#1F2937]">Pick an item</strong> from the shop&apos;s
                  menu.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECFDF5] text-xs font-extrabold text-[#15803D] border border-[#BBF7D0]">
                  2
                </span>
                <span>
                  <strong className="text-[#1F2937]">Enter name &amp; phone</strong> for delivery
                  or pickup.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ECFDF5] text-xs font-extrabold text-[#15803D] border border-[#BBF7D0]">
                  3
                </span>
                <span>
                  <strong className="text-[#1F2937]">Send order on WhatsApp</strong> directly to
                  the seller — zero app download, zero commission.
                </span>
              </li>
            </ol>
          </section>

          {/* Clear Pricing — Basic / Premium / Gold */}
          <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#E6DFD3] space-y-3">
            <div className="text-center">
              <h2 className="text-base font-extrabold text-[#1F2937]">Simple Plans &amp; Pricing</h2>
              <p className="text-xs text-[#57534E]">
                6-month intro pricing, then renew every 3 months. Zero commission on orders.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              <div className="rounded-2xl bg-[#FAF7F2] px-4 py-3.5 border border-[#E6DFD3] space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-extrabold text-[#1F2937]">Basic</p>
                  <p className="text-right">
                    <span className="text-sm font-extrabold text-[#15803D]">₹99</span>
                    <span className="text-[11px] font-semibold text-[#57534E]"> / 6 mo</span>
                  </p>
                </div>
                <p className="text-[11px] font-medium text-[#57534E]">
                  Then ₹99 / 3 months · Up to 4 products · 10 Status cards/mo · 10 Order Kits/mo ·
                  15 Ask MyShop questions/mo
                </p>
              </div>

              <div className="rounded-2xl bg-[#F8FAFC] px-4 py-3.5 border-2 border-[#94A3B8] space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#1F2937]">
                    <span>Premium</span>
                    <span className="rounded-full bg-[#E2E8F0] px-2 py-0.5 text-[10px] font-bold text-[#334155]">
                      Silver Badge
                    </span>
                  </p>
                  <p className="text-right">
                    <span className="text-sm font-extrabold text-[#15803D]">₹199</span>
                    <span className="text-[11px] font-semibold text-[#57534E]"> / 6 mo</span>
                  </p>
                </div>
                <p className="text-[11px] font-medium text-[#57534E]">
                  Then ₹199 / 3 months · Up to 8 products · 20 Status cards/mo · 30 Order Kits/mo ·
                  60 Ask MyShop questions/mo · Personalized Shop DP
                </p>
              </div>

              <div className="rounded-2xl bg-[#FFFBEB] px-4 py-3.5 border-2 border-[#F59E0B] space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#1F2937]">
                    <span>Gold</span>
                    <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#92400E] border border-[#FCD34D]">
                      Gold Badge
                    </span>
                  </p>
                  <p className="text-right">
                    <span className="text-sm font-extrabold text-[#B45309]">₹499</span>
                    <span className="text-[11px] font-semibold text-[#57534E]"> / 6 mo</span>
                  </p>
                </div>
                <p className="text-[11px] font-medium text-[#57534E]">
                  Then ₹499 / 3 months · Up to 25 products · Unlimited Status cards, Order Kits &amp;
                  Ask MyShop · Personalized Shop DP · Verified by Tribal Harvest
                </p>
              </div>
            </div>
          </section>

          <SiteFooter
            onJoinClick={() => navigateTo('/join')}
            onTermsClick={() => navigateTo('/terms')}
            onProfileClick={() => navigateTo('/join')}
          />
        </main>
      </div>
    );
  }

  // Real 404 Not Found view for unknown routes
  if (route.mode === 'not_found') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] flex flex-col px-4 py-8 overflow-x-hidden">
        <BrandBar onHomeClick={() => navigateTo('/')} />
        <main className="mx-auto my-auto w-full max-w-[440px] space-y-4">
          <section className="rounded-3xl bg-white p-6 text-center shadow-sm border border-[#E6DFD3] space-y-4">
            <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7] text-lg font-extrabold">
              404
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-extrabold text-[#1F2937]">Page Not Found</h1>
              <p className="text-sm text-[#57534E] leading-relaxed">
                This link doesn&apos;t exist on MyShop. Please check the link or head back home.
              </p>
            </div>
            <div className="space-y-2.5">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/');
                }}
                className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white shadow-sm transition hover:bg-[#166534]"
              >
                Back to MyShop Home
              </a>
            </div>
          </section>
          <SiteFooter
            onJoinClick={() => navigateTo('/join')}
            onTermsClick={() => navigateTo('/terms')}
            onProfileClick={() => navigateTo('/join')}
          />
        </main>
      </div>
    );
  }

  if (route.mode === 'terms') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] pb-10 overflow-x-hidden">
        <BrandBar onHomeClick={() => navigateTo('/')} />
        <TermsPage onNavigate={navigateTo} />
      </div>
    );
  }

  if (route.mode === 'join') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] pb-10 overflow-x-hidden">
        <BrandBar onHomeClick={() => navigateTo('/')} />
        <JoinShopPage onNavigate={navigateTo} />
      </div>
    );
  }

  if (route.mode === 'track') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] pb-10 overflow-x-hidden">
        <BrandBar onHomeClick={() => navigateTo('/')} />
        <TrackOrderPage onNavigate={navigateTo} />
      </div>
    );
  }

  const adminPath = `/shop/${route.slug}/admin`;
  const shopPath = `/shop/${route.slug}`;

  if (loadingShop) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center px-4">
        <div className="rounded-3xl bg-white p-6 text-center shadow-sm border border-[#E6DFD3]">
          <p className="text-base font-bold text-[#1F2937]">Loading shop...</p>
        </div>
      </div>
    );
  }

  if (supabaseError) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center px-4">
        <div className="max-w-[520px] w-full rounded-3xl bg-white p-6 text-center shadow-sm border border-[#FECACA] space-y-3">
          <h1 className="text-2xl font-extrabold text-[#991B1B] break-words">
            Supabase connection failed: {supabaseError}
          </h1>
          <p className="text-sm text-[#57534E]">
            Check console logs and verify VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
          </p>
        </div>
      </div>
    );
  }

  if (notFoundSlug || config.platform_status === 'archived') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center px-4 py-8">
        <div className="max-w-[460px] w-full rounded-3xl bg-white p-6 text-center shadow-sm border border-[#E6DFD3] space-y-4">
          <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
            <Store className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#1F2937] break-words">
            Shop not available
          </h1>
          <p className="text-sm text-[#57534E] leading-relaxed">
            This shop link isn&apos;t active right now. Please check the link with the seller.
          </p>
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/');
            }}
            className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white shadow-sm transition hover:bg-[#166534]"
          >
            <Store className="h-5 w-5" />
            <span>Back to MyShop Home</span>
          </a>
          <SiteFooter
            onJoinClick={() => navigateTo('/join')}
            onTermsClick={() => navigateTo('/terms')}
            onProfileClick={() => navigateTo('/join')}
          />
        </div>
      </div>
    );
  }

  // Polite, neutral storefront screen when platform_status === 'paused_billing'
  // (NEVER display "non-payment" or "unpaid" to public buyers)
  if (route.mode === 'shop' && config.platform_status === 'paused_billing') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] flex flex-col px-4 py-8 overflow-x-hidden">
        <BrandBar onHomeClick={() => navigateTo('/')} />
        <main className="mx-auto my-auto w-full max-w-[460px] space-y-4">
          <section className="rounded-3xl bg-white p-6 text-center shadow-sm border border-[#E6DFD3] space-y-4">
            <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFE9DF] text-[#57534E] border border-[#DDD5C7]">
              <Store className="h-7 w-7" />
            </div>
            <h1 className="text-2xl font-extrabold text-[#1F2937] break-words">
              {config.shop_name || 'This Shop'}
            </h1>
            <p className="text-sm text-[#57534E] leading-relaxed">
              This shop is temporarily unavailable. Please check back later or contact the seller
              directly.
            </p>
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/');
              }}
              className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
            >
              Back to MyShop
            </a>
          </section>
          <SiteFooter
            onJoinClick={() => navigateTo('/join')}
            onTermsClick={() => navigateTo('/terms')}
            adminHref={adminPath}
            onAdminClick={() => navigateTo(adminPath)}
            onProfileClick={() => navigateTo(`${adminPath}?tab=profile`)}
          />
        </main>
      </div>
    );
  }

  // Hidden /shop/:slug/admin route (code-split via React.lazy)
  if (route.mode === 'admin') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] pb-10 overflow-x-hidden">
        <BrandBar onHomeClick={() => navigateTo('/')} />
        <Suspense
          fallback={
            <div className="mx-auto mt-10 max-w-[440px] px-4">
              <div className="rounded-3xl bg-white p-6 text-center shadow-sm border border-[#E6DFD3]">
                <p className="text-sm font-bold text-[#57534E]">Loading Admin Panel…</p>
              </div>
            </div>
          }
        >
          <AdminPanel
            config={config}
            shopId={shopId}
            passwordHash={passwordHash}
            shopSlug={route.slug}
            dataSource="supabase"
            slipData={slipData}
            trackerEntries={trackerEntries}
            onSlipChange={setSlipData}
            onAddTrackerEntry={handleAddTrackerEntry}
            onUpdateTrackerStatus={handleUpdateTrackerStatus}
            onDeleteTrackerEntry={handleDeleteTrackerEntry}
            onSave={handleSaveConfig}
            onReset={handleResetConfig}
            onGoToStorefront={() => navigateTo(shopPath)}
          />
        </Suspense>
      </div>
    );
  }

  const footerChatUrl = buildWhatsAppUrl(
    config.whatsapp_number,
    `Hello ${config.shop_name}! I have a question about your shop.`
  );

  const nowDate = new Date(nowMs);
  const availability = evaluateShopAvailability(config, nowDate);
  const isClosedOrLocked = availability.state === 'LOCKED';
  const reopenMs = config.reopen_at ? new Date(config.reopen_at).getTime() : NaN;
  const hasFutureReopen = Number.isFinite(reopenMs) && reopenMs > nowMs;
  const closedHeadline = (config.closed_reason || '').trim() || 'Shop Currently Closed';
  const ownerWa10 = (config.whatsapp_number || '').replace(/\D/g, '').slice(-10);
  const closedOwnerWaUrl = buildWhatsAppUrl(
    ownerWa10 ? `91${ownerWa10}` : '',
    `Hi ${config.shop_name}, I saw your shop is currently closed. When will you be open?`
  );

  // Customer storefront at /shop/:slug — ONLY Shop from Supabase
  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] pb-10 overflow-x-hidden">
      <BrandBar onHomeClick={() => navigateTo('/')} />
      <div className="mx-auto w-full max-w-[440px] md:max-w-[920px] lg:max-w-[1040px] px-3.5 pt-1 space-y-4">
        <main className="space-y-4">
          <TrustHeader
            config={config}
            shopSlug={route.slug}
            onAdminClick={() => navigateTo(adminPath)}
            now={nowDate}
          />

          {isClosedOrLocked && (
            <section
              role="status"
              className={`rounded-3xl p-5 text-center border-2 shadow-sm space-y-3 ${
                availability.isPreOrderOpen
                  ? 'bg-[#FEF3C7] border-[#FDE68A]'
                  : 'bg-[#FFF7ED] border-[#FED7AA]'
              }`}
            >
              {availability.isPreOrderOpen && (
                <span className="inline-flex items-center rounded-full bg-white px-3 py-1 text-xs font-bold text-[#92400E] border border-[#FDE68A]">
                  Pre-Orders Open
                </span>
              )}

              <h2
                className={`text-xl font-extrabold ${
                  availability.isPreOrderOpen ? 'text-[#92400E]' : 'text-[#9A3412]'
                }`}
              >
                {closedHeadline}
              </h2>

              {hasFutureReopen && config.reopen_at && (
                <div className="space-y-1">
                  <p
                    className={`text-base font-extrabold tabular-nums ${
                      availability.isPreOrderOpen ? 'text-[#92400E]' : 'text-[#7C2D12]'
                    }`}
                  >
                    Reopening in {formatReopenCountdown(reopenMs - nowMs)}
                  </p>
                  <p
                    className={`text-xs font-semibold ${
                      availability.isPreOrderOpen ? 'text-[#B45309]' : 'text-[#9A3412]'
                    }`}
                  >
                    Opens {formatReopenTime(config.reopen_at, nowDate)}
                  </p>
                </div>
              )}

              {availability.isPreOrderOpen ? (
                <p className="text-sm font-medium text-[#92400E] leading-relaxed">
                  {(config.preorder_note || '').trim() ||
                    'You can reserve items now. Your order will be confirmed on WhatsApp when the shop reopens.'}
                </p>
              ) : !hasFutureReopen ? (
                <p className="text-sm font-medium text-[#7C2D12] leading-relaxed">
                  Need an update or want to pre-book? Message the owner on WhatsApp.
                </p>
              ) : null}

              <div className="space-y-2 pt-0.5">
                {availability.isPreOrderOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      document
                        .getElementById('catalog-heading')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534]"
                  >
                    Browse &amp; Pre-Order Below
                  </button>
                )}

                <a
                  href={closedOwnerWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl px-4 py-3 text-base font-bold transition ${
                    availability.isPreOrderOpen
                      ? 'bg-white text-[#92400E] border border-[#FDE68A] hover:bg-[#FAF7F2]'
                      : 'bg-[#15803D] text-white shadow-sm hover:bg-[#166534]'
                  }`}
                >
                  <MessageCircle className="h-5 w-5 shrink-0" />
                  <span>Message Owner on WhatsApp</span>
                </a>
              </div>
            </section>
          )}

          <MiniCatalog
            config={config}
            shopId={shopId}
            shopSlug={route.slug}
            onTrackClick={() => navigateTo('/track')}
            now={nowDate}
          />

          <div className="rounded-3xl bg-[#EFE9DF] p-4 text-center border border-[#E6DFD3] space-y-2.5">
            <p className="text-sm font-bold text-[#1F2937]">
              Ready to order or have a question?
            </p>
            <a
              href={footerChatUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534]"
            >
              <MessageCircle className="h-5 w-5 shrink-0" />
              <span>Chat on WhatsApp</span>
            </a>

            <a
              href="/track"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/track');
              }}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-white px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#FAF7F2]"
            >
              <PackageSearch className="h-4 w-4 text-[#15803D]" />
              <span>Track Your Order</span>
            </a>
          </div>

          <ShopFaq config={config} onTrackClick={() => navigateTo('/track')} />

          <SiteFooter
            onJoinClick={() => navigateTo('/join')}
            onTermsClick={() => navigateTo('/terms')}
            adminHref={adminPath}
            onAdminClick={() => navigateTo(adminPath)}
            onProfileClick={() => navigateTo(`${adminPath}?tab=profile`)}
          />
        </main>
      </div>
    </div>
  );
}

export default App;
