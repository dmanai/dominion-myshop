import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { CONFIG } from './config/shopConfig';
import {
  OrderSlipData,
  OrderStatus,
  ShopConfig,
  TrackerEntry,
} from './types';
import { TrustHeader } from './components/TrustHeader';
import { MiniCatalog } from './components/MiniCatalog';
import { AdminPanel } from './components/AdminPanel';
import { getShopBySlug, saveShopToSupabase } from './lib/shopService';
import { buildWhatsAppUrl } from './utils/whatsapp';

const TRACKER_STORAGE_KEY = 'wa_first_nagaland_tracker_v1';
const DEFAULT_SHOP_SLUG = 'first-pick';

interface ParsedRoute {
  mode: 'shop' | 'admin';
  slug: string;
}

function parseRoute(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const shopAdminMatch = clean.match(/^\/shop\/([^/]+)\/admin$/i);
  if (shopAdminMatch) {
    return { mode: 'admin', slug: decodeURIComponent(shopAdminMatch[1]).toLowerCase() };
  }
  const shopMatch = clean.match(/^\/shop\/([^/]+)$/i);
  if (shopMatch) {
    return { mode: 'shop', slug: decodeURIComponent(shopMatch[1]).toLowerCase() };
  }
  if (clean === '/admin') {
    return { mode: 'admin', slug: DEFAULT_SHOP_SLUG };
  }
  return { mode: 'shop', slug: DEFAULT_SHOP_SLUG };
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
  const [loadingShop, setLoadingShop] = useState<boolean>(true);
  const [notFoundSlug, setNotFoundSlug] = useState<string | null>(null);
  const [supabaseError, setSupabaseError] = useState<string | null>(null);

  const [trackerEntries, setTrackerEntries] = useState<TrackerEntry[]>(() => loadStoredTracker());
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

  // Load shop + products STRICTLY from Supabase — NEVER fall back to demo data
  useEffect(() => {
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
  }, [route.slug]);

  useEffect(() => {
    if (config.shop_name) {
      document.title =
        route.mode === 'admin'
          ? `Admin — ${config.shop_name}`
          : `${config.shop_name} — ${config.town}`;
    } else {
      document.title = 'Dominion WhatsApp First';
    }
  }, [config.shop_name, config.town, route.mode]);

  useEffect(() => {
    try {
      localStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(trackerEntries));
    } catch {
      // Storage unavailable
    }
  }, [trackerEntries]);

  const navigateTo = (path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setPathname(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveConfig = async (next: ShopConfig): Promise<string | null> => {
    if (!shopId) {
      return 'Shop is not loaded from Supabase.';
    }
    const { error } = await saveShopToSupabase(shopId, next);
    if (error) return error;
    setConfig(next);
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

  if (notFoundSlug) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center px-4">
        <div className="max-w-[460px] w-full rounded-3xl bg-white p-6 text-center shadow-sm border border-[#E6DFD3] space-y-3">
          <h1 className="text-2xl font-extrabold text-[#1F2937] break-words">
            Shop not found - {notFoundSlug}
          </h1>
          <p className="text-sm text-[#57534E]">
            No matching shop exists in Supabase table <span className="font-semibold">shops</span>.
          </p>
        </div>
      </div>
    );
  }

  // Hidden /shop/:slug/admin route — login gate + Shop Editor + Slip + Status + Tracker
  if (route.mode === 'admin') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] pb-10 overflow-x-hidden">
        <AdminPanel
          config={config}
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
      </div>
    );
  }

  const footerChatUrl = buildWhatsAppUrl(
    config.whatsapp_number,
    `Hello ${config.shop_name}! I would like to place an order.`
  );

  // Customer storefront at / or /shop/:slug — ONLY Shop from Supabase
  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] pb-10 overflow-x-hidden">
      <div className="mx-auto w-full max-w-[440px] md:max-w-[920px] lg:max-w-[1040px] px-3.5 pt-3.5 space-y-4">
        <main className="space-y-4">
          <TrustHeader config={config} onAdminClick={() => navigateTo(adminPath)} />
          <MiniCatalog config={config} />

          {/* Lightweight buyer CTA footer */}
          <footer className="rounded-3xl bg-[#EFE9DF] p-4 text-center border border-[#E6DFD3] space-y-2.5">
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
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <p className="text-xs font-medium text-[#57534E]">
                {config.footer_link} · {config.town}
              </p>
              <a
                href={adminPath}
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo(adminPath);
                }}
                className="no-print inline-flex min-h-[44px] items-center justify-center rounded-lg px-3 text-xs font-medium text-[#78716C] hover:text-[#1F2937] transition"
              >
                Admin
              </a>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}

export default App;
