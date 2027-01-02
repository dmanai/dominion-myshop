import { Suspense, lazy, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Check,
  ClipboardList,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  Package,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
} from 'lucide-react';
import {
  SaveShopOptions,
  getShopWhatsappAdmin,
  verifyShopPassword,
} from '../lib/shopService';
import { checkBannedItemContent } from '../utils/bannedItems';
import {
  DbOrderRecord,
  OrderSlipData,
  OrderStatus,
  PLAN_LABELS,
  PLAN_LIMITS,
  PLAN_PRICES,
  PlanTier,
  ShopConfig,
  ShopItem,
  TrackerEntry,
} from '../types';
import {
  IMAGE_HELPER_TEXT,
  checkImageUrlSize,
  processImageUpload,
} from '../utils/imageRule';
import { sanitizePhoneDigits } from '../utils/whatsapp';
import { UNIT_OPTIONS, formatUnitValue, parseUnitValue } from '../utils/unitParser';
import { OfferType, computeDiscountedPrice } from '../utils/pricing';
import { SiteFooter } from './SiteFooter';
import { StatusCard } from './StatusCard';
import { Tracker } from './Tracker';
import { MessageBlocks } from './MessageBlocks';
import { SafeImage } from './SafeImage';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminDashboardTab } from './AdminDashboardTab';
import { AskMyShopPanel } from './AskMyShopPanel';
import { AdminCustomersTab } from './AdminCustomersTab';
import {
  clearSellerSession,
  loadSellerSession,
  saveSellerSession,
} from '../lib/sellerSession';
import { AdminProfileTab } from './AdminProfileTab';
import { ForgotPasswordPanel } from './ForgotPasswordPanel';
const AdminOrderKitTab = lazy(() =>
  import('./AdminOrderKitTab').then((m) => ({ default: m.AdminOrderKitTab }))
);
import { ShareShopButtons } from './ShareShopButtons';
import { InstallAppButton } from './InstallAppButton';

interface AdminPanelProps {
  config: ShopConfig;
  shopId?: string | null;
  passwordHash?: string | null;
  shopSlug?: string | null;
  dataSource?: 'supabase' | 'local';
  slipData: OrderSlipData;
  trackerEntries: TrackerEntry[];
  onSlipChange: (next: OrderSlipData) => void;
  onAddTrackerEntry: (entry: Omit<TrackerEntry, 'id' | 'updated_at'>) => void;
  onUpdateTrackerStatus: (id: string, status: OrderStatus) => void;
  onDeleteTrackerEntry: (id: string) => void;
  onSave: (
    next: ShopConfig,
    newPassword?: string,
    options?: SaveShopOptions
  ) => Promise<string | null> | void;
  onReset: () => void;
  onGoToStorefront: () => void;
}

type AdminTab =
  | 'dashboard'
  | 'ask'
  | 'orders'
  | 'products'
  | 'order-kit'
  | 'customers'
  | 'status'
  | 'manage'
  | 'tracker'
  | 'profile';

export function AdminPanel({
  config,
  shopId = null,
  passwordHash = null,
  shopSlug = null,
  dataSource = 'local',
  slipData,
  trackerEntries,
  onSlipChange,
  onAddTrackerEntry,
  onUpdateTrackerStatus,
  onDeleteTrackerEntry,
  onSave,
  onReset,
  onGoToStorefront,
}: AdminPanelProps) {
  const [sessionMinutes, setSessionMinutes] = useState<number>(30);

  // Persist verified seller session per shop slug in localStorage (30 days).
  // Re-verified against the server on reload; cleared on Logout or server password change.
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [adminPassword, setAdminPassword] = useState<string>('');
  const [restoringSession, setRestoringSession] = useState<boolean>(() =>
    Boolean(shopSlug && loadSellerSession(shopSlug))
  );
  const [passwordInput, setPasswordInput] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showForgotPanel, setShowForgotPanel] = useState(false);
  const [authError, setAuthError] = useState('');
  const [checkingAuth, setCheckingAuth] = useState(false);
  const [adminTab, setAdminTab] = useState<AdminTab>('dashboard');
  const [ordersFilterPhone, setOrdersFilterPhone] = useState<string>('');
  const [cachedOrders, setCachedOrders] = useState<DbOrderRecord[]>([]);
  const [openSubPicker, setOpenSubPicker] = useState<boolean>(false);

  const openSubscriptionModal = () => {
    setAdminTab('profile');
    setOpenSubPicker(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const jumpToMySubscription = () => {
    setAdminTab('profile');
    window.setTimeout(() => {
      const target = document.getElementById('my-subscription-section');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 80);
  };

  const [draft, setDraft] = useState<ShopConfig>(config);
  const [showNumber, setShowNumber] = useState(false);
  const [showShopPassword, setShowShopPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [passwordEditing, setPasswordEditing] = useState(false);
  const [ownerLocating, setOwnerLocating] = useState(false);
  const [ownerLocMsg, setOwnerLocMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [logoError, setLogoError] = useState('');
  const [productImageErrors, setProductImageErrors] = useState<Record<string, string>>({});
  const [exportedNotice, setExportedNotice] = useState(false);
  const [exportPreview, setExportPreview] = useState('');

  // Lock panel state
  const [lockPanelOpen, setLockPanelOpen] = useState(false);
  const [lockReason, setLockReason] = useState('');
  const [lockPreset, setLockPreset] = useState<'manual' | '1h' | '2h' | 'tomorrow9' | 'custom'>(
    'manual'
  );
  const [lockCustomDateTime, setLockCustomDateTime] = useState('');
  const [lockAllowPreorder, setLockAllowPreorder] = useState(false);
  const [lockPreorderNote, setLockPreorderNote] = useState('');
  const [lockSaving, setLockSaving] = useState(false);
  const [lockError, setLockError] = useState('');
  const [lockSuccess, setLockSuccess] = useState('');

  useEffect(() => {
    setDraft((prev) => ({
      ...config,
      whatsapp_number: config.whatsapp_number || prev.whatsapp_number,
    }));
  }, [config]);

  useEffect(() => {
    if (!shopSlug || isAuthenticated) {
      setRestoringSession(false);
      return;
    }
    const stored = loadSellerSession(shopSlug);
    if (!stored) {
      setRestoringSession(false);
      return;
    }
    if (dataSource === 'supabase' && !shopId) {
      setRestoringSession(true);
      return;
    }

    let cancelled = false;
    setRestoringSession(true);
    void verifyShopPassword(stored, passwordHash, shopSlug).then((ok) => {
      if (cancelled) return;
      if (ok) {
        setAdminPassword(stored);
        setIsAuthenticated(true);
        setAuthError('');
        const params = new URLSearchParams(window.location.search);
        if (params.get('tab') === 'profile') {
          setAdminTab('profile');
        }
        if (shopId) {
          void getShopWhatsappAdmin(shopId, stored).then((wa) => {
            if (!cancelled && wa) {
              setDraft((prev) => (prev.whatsapp_number ? prev : { ...prev, whatsapp_number: wa }));
            }
          });
        }
      } else {
        clearSellerSession(shopSlug);
        setAdminPassword('');
        setIsAuthenticated(false);
      }
      setRestoringSession(false);
    });

    return () => {
      cancelled = true;
    };
  }, [shopSlug, shopId, passwordHash, dataSource, isAuthenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckingAuth(true);
    const ok = await verifyShopPassword(passwordInput, passwordHash, shopSlug || '');
    setCheckingAuth(false);
    if (ok) {
      const enteredPassword = passwordInput;
      setAdminPassword(enteredPassword);
      setIsAuthenticated(true);
      if (shopSlug) {
        saveSellerSession(shopSlug, enteredPassword);
      }
      setAuthError('');
      setPasswordInput('');
      const params = new URLSearchParams(window.location.search);
      setAdminTab(params.get('tab') === 'profile' ? 'profile' : 'dashboard');

      // Hydrate the shop's real WhatsApp number from Supabase (not exposed on public_shops)
      if (shopId) {
        void getShopWhatsappAdmin(shopId, enteredPassword).then((wa) => {
          if (wa) {
            setDraft((prev) => (prev.whatsapp_number ? prev : { ...prev, whatsapp_number: wa }));
          }
        });
      }
    } else {
      setAuthError('Wrong password');
    }
  };

  const handleLogout = () => {
    if (shopSlug) {
      clearSellerSession(shopSlug);
    }
    setIsAuthenticated(false);
    setAdminPassword('');
    setPasswordInput('');
    setAuthError('');
    setExportPreview('');
  };

  const handleSessionMinutesChange = (mins: number) => {
    setSessionMinutes(mins);
  };

  const updateField = <K extends keyof ShopConfig>(key: K, value: ShopConfig[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateProduct = (index: number, patch: Partial<ShopItem>) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    }));
  };

  const effectivePlan: PlanTier = draft.plan in PLAN_LIMITS ? draft.plan : 'Free';
  // Never hide or lock out already-created products on existing shops
  const productLimit = Math.max(draft.product_limit || PLAN_LIMITS[effectivePlan], draft.items.length);
  const visibleItems = draft.items.slice(0, productLimit);
  const usedCount = visibleItems.length;

  const addProduct = () => {
    if (usedCount >= productLimit) return;
    const nextIdx = draft.items.length + 1;
    const newItem: ShopItem = {
      id: `item-${Date.now()}-${nextIdx}`,
      name: `New Product ${nextIdx}`,
      size: '250g pack',
      price: 200,
      photo: '',
      in_stock: true,
    };
    setDraft((prev) => ({ ...prev, items: [...prev.items, newItem] }));
  };

  const deleteProduct = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.filter((_, idx) => idx !== index),
    }));
  };

  const buildSanitizedConfig = (): ShopConfig => {
    const plan: PlanTier = draft.plan in PLAN_LIMITS ? draft.plan : 'Free';
    const limit = PLAN_LIMITS[plan];
    return {
      ...draft,
      shop_name: draft.shop_name.trim() || 'My Nagaland Shop',
      town: draft.town.trim() || 'Chumoukedima, Nagaland',
      whatsapp_number: sanitizePhoneDigits(draft.whatsapp_number),
      upi_id: draft.upi_id.trim(),
      slip_text: draft.slip_text.trim(),
      top_offer: draft.top_offer.trim(),
      plan,
      product_limit: limit,
      items: draft.items,
    };
  };

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    setLogoError('');
    const result = await processImageUpload(file);
    if (!result.ok || !result.dataUrl) {
      setLogoError(result.error || 'Image upload failed.');
      return;
    }
    updateField('shop_photo', result.dataUrl);
  };

  const handleProductUpload = async (index: number, itemId: string, file: File | undefined) => {
    if (!file) return;
    setProductImageErrors((prev) => ({ ...prev, [itemId]: '' }));
    const result = await processImageUpload(file);
    if (!result.ok || !result.dataUrl) {
      setProductImageErrors((prev) => ({
        ...prev,
        [itemId]: result.error || 'Image upload failed.',
      }));
      return;
    }
    updateProduct(index, { photo: result.dataUrl });
  };

  const handleUseCurrentLocation = () => {
    setOwnerLocMsg('');
    if (!('geolocation' in navigator)) {
      setOwnerLocMsg('Location not supported on this device.');
      return;
    }
    setOwnerLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setDraft((prev) => ({
          ...prev,
          map_lat: lat,
          map_lng: lng,
          map_address: prev.map_address || `${lat}, ${lng}`,
        }));
        setOwnerLocating(false);
        setOwnerLocMsg(`Location captured (${lat}, ${lng}) — tap Save Changes.`);
      },
      () => {
        setOwnerLocating(false);
        setOwnerLocMsg('Could not get current location. Allow permission or type Map Address.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSave = async (options?: SaveShopOptions) => {
    const cleaned = buildSanitizedConfig();
    setDraft(cleaned);
    setSaveError('');
    setLogoError('');
    setProductImageErrors({});

    if (!options?.productsOnly) {
      // Enforce 300KB limit on shop logo URL before saving
      const logoCheck = await checkImageUrlSize(cleaned.shop_photo);
      if (!logoCheck.ok) {
        const msg = logoCheck.error || 'Shop logo image is too big.';
        setLogoError(msg);
        setSaveError(msg);
        return;
      }
    }

    // Enforce 300KB limit on all product image URLs before saving
    for (const item of cleaned.items.slice(0, cleaned.product_limit)) {
      const prodCheck = await checkImageUrlSize(item.photo);
      if (!prodCheck.ok) {
        const msg = prodCheck.error || `Image for ${item.name} is too big.`;
        setProductImageErrors((prev) => ({ ...prev, [item.id]: msg }));
        setSaveError(msg);
        return;
      }
    }

    // Banned items hard block before saving
    for (const item of cleaned.items.slice(0, cleaned.product_limit)) {
      const banned = checkBannedItemContent(item.name);
      if (banned.blocked) {
        setSaveError(
          `Blocked: "${item.name}" contains banned keyword "${banned.matchedKeyword}". Endangered/wildlife/alcohol/drugs/tobacco are not allowed.`
        );
        return;
      }
    }

    const result = await onSave(
      cleaned,
      !options?.productsOnly && passwordEditing && newPassword.trim()
        ? newPassword.trim()
        : undefined,
      options
    );
    if (typeof result === 'string' && result) {
      setSaveError(result);
      return;
    }
    setPasswordEditing(false);
    setNewPassword('');
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleExportConfig = async () => {
    const cleaned = buildSanitizedConfig();
    const jsonOutput = JSON.stringify(cleaned, null, 2);
    setExportPreview(jsonOutput);
    try {
      await navigator.clipboard.writeText(jsonOutput);
      setExportedNotice(true);
      window.setTimeout(() => setExportedNotice(false), 2200);
    } catch {
      const el = document.createElement('textarea');
      el.value = jsonOutput;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setExportedNotice(true);
      window.setTimeout(() => setExportedNotice(false), 2200);
    }
  };

  const handleReset = () => {
    onReset();
    setExportPreview('');
  };

  const handleLogSlipToTracker = (slip: OrderSlipData, itemName: string) => {
    onAddTrackerEntry({
      buyer_name: slip.buyer_name.trim() || 'WhatsApp Buyer',
      item_name: itemName,
      qty: Math.max(1, slip.qty),
      payment_mode: slip.payment_mode,
      delivery_date: slip.delivery_date,
      status: 'NEW',
      note: slip.delivery_date ? `Due ${slip.delivery_date}` : '',
    });
    setAdminTab('tracker');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!isAuthenticated) {
    if (restoringSession) {
      return (
        <main className="mx-auto flex min-h-[70vh] w-full max-w-[440px] flex-col justify-center px-3.5 py-6">
          <div className="rounded-3xl bg-white p-6 text-center shadow-sm border border-[#E6DFD3] space-y-2">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
              <Lock className="h-5 w-5 animate-pulse" />
            </div>
            <p className="text-sm font-extrabold text-[#1F2937]">Restoring Seller Dashboard…</p>
            <p className="text-xs text-[#57534E]">Verifying your saved session</p>
          </div>
        </main>
      );
    }
    return (
      <main className="mx-auto w-full max-w-[440px] px-4 pt-6 pb-48 overflow-x-hidden">
        <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#E6DFD3]">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
              <Lock className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold text-[#1F2937]">Seller Login</h1>
              <p className="text-xs font-medium text-[#57534E]">
                Manage your shop, products, Orders, Status &amp; Order Kit
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleLogin(e)} className="mt-5 space-y-3">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-semibold text-[#1F2937] mb-1"
              >
                Password
              </label>
              <div className="flex gap-2">
                <input
                  id="admin-password"
                  type={showLoginPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (authError) setAuthError('');
                  }}
                  placeholder="Enter Seller Dashboard password"
                  className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((s) => !s)}
                  aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                  className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
                >
                  {showLoginPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            {authError && (
              <p
                role="alert"
                className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-bold text-[#991B1B] border border-[#FECACA]"
              >
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={checkingAuth}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:opacity-60"
            >
              <Lock className="h-5 w-5" />
              <span>{checkingAuth ? 'Checking...' : 'Sign In to Seller Dashboard'}</span>
            </button>
          </form>

          <button
            type="button"
            onClick={() => setShowForgotPanel((v) => !v)}
            className="mt-3 inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#FAF7F2] px-4 py-2.5 text-xs font-bold text-[#15803D] border border-[#BBF7D0] transition hover:bg-[#ECFDF5]"
          >
            Forgot password?
          </button>

          {showForgotPanel && (
            <ForgotPasswordPanel
              shopName={config.shop_name || shopSlug || ''}
              shopSlug={shopSlug || ''}
              onClose={() => setShowForgotPanel(false)}
            />
          )}

          <button
            type="button"
            onClick={onGoToStorefront}
            className="mt-3 inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 py-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
          >
            <ExternalLink className="h-4 w-4" />
            <span>Back to Storefront</span>
          </button>
        </section>
      </main>
    );
  }

  const canAddMore = usedCount < productLimit;
  const nextTier: PlanTier | null =
    effectivePlan === 'Free' ? 'Premium' : effectivePlan === 'Premium' ? 'Gold' : null;
  const nextTierLabel = nextTier ? PLAN_LABELS[nextTier] : null;
  const nextTierLimit = nextTier ? PLAN_LIMITS[nextTier] : null;
  const nextTierPrice = nextTier ? PLAN_PRICES[nextTier] : null;
  const usageLabel = nextTierLabel
    ? `${usedCount} / ${productLimit} used · Upgrade to ${nextTierLabel} (${nextTierLimit} products, ${nextTierPrice})`
    : `${usedCount} / ${productLimit} used · ${PLAN_LABELS[effectivePlan]}`;

  const adminTabs: {
    id: AdminTab;
    label: string;
    icon: typeof Settings;
    color: string;
    tintBg: string;
    tintBorder: string;
  }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: BarChart3,
      color: '#059669',
      tintBg: '#ECFDF5',
      tintBorder: '#A7F3D0',
    },
    {
      id: 'ask',
      label: 'Ask MyShop',
      icon: Sparkles,
      color: '#6D28D9',
      tintBg: '#F5F3FF',
      tintBorder: '#DDD6FE',
    },
    {
      id: 'orders',
      label: 'Orders',
      icon: ShoppingBag,
      color: '#2563EB',
      tintBg: '#EFF6FF',
      tintBorder: '#BFDBFE',
    },
    {
      id: 'products',
      label: 'Products',
      icon: Package,
      color: '#0891B2',
      tintBg: '#ECFEFF',
      tintBorder: '#A5F3FC',
    },
    {
      id: 'order-kit',
      label: 'Order Kit',
      icon: QrCode,
      color: '#7C3AED',
      tintBg: '#F5F3FF',
      tintBorder: '#DDD6FE',
    },
    {
      id: 'customers',
      label: 'Customers',
      icon: Users,
      color: '#EA580C',
      tintBg: '#FFF7ED',
      tintBorder: '#FED7AA',
    },
    {
      id: 'status',
      label: 'Status',
      icon: Sparkles,
      color: '#DB2777',
      tintBg: '#FDF2F8',
      tintBorder: '#FBCFE8',
    },
    {
      id: 'manage',
      label: 'Shop',
      icon: Settings,
      color: '#0D9488',
      tintBg: '#F0FDFA',
      tintBorder: '#99F6E4',
    },
    {
      id: 'tracker',
      label: 'Tracker',
      icon: ClipboardList,
      color: '#4F46E5',
      tintBg: '#EEF2FF',
      tintBorder: '#C7D2FE',
    },
    {
      id: 'profile',
      label: 'My Profile',
      icon: User,
      color: '#DC2626',
      tintBg: '#FEF2F2',
      tintBorder: '#FECACA',
    },
  ];

  return (
    <main className="mx-auto w-full max-w-[440px] md:max-w-[760px] px-3.5 py-4 space-y-4 overflow-x-hidden">
      {/* Top Admin Header */}
      <header className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={jumpToMySubscription}
                title="View My Subscription"
                className="inline-flex min-h-[28px] items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#15803D] border border-[#BBF7D0] transition hover:bg-[#DCFCE7] cursor-pointer"
              >
                <span>Seller Dashboard · {PLAN_LABELS[effectivePlan]}</span>
              </button>
              {effectivePlan !== 'Gold' && (
                <button
                  type="button"
                  onClick={jumpToMySubscription}
                  className="inline-flex min-h-[28px] items-center rounded-full bg-[#15803D] px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-sm transition hover:bg-[#166534] cursor-pointer"
                >
                  Upgrade ›
                </button>
              )}
              {effectivePlan === 'Premium' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-extrabold text-[#334155] border border-[#94A3B8]">
                  <Award className="h-3 w-3 shrink-0 text-[#64748B]" />
                  <span>Silver Badge</span>
                </span>
              )}
              {effectivePlan === 'Gold' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-extrabold text-[#92400E] border border-[#F59E0B]">
                  <Award className="h-3 w-3 shrink-0 text-[#D97706]" />
                  <span>Gold Badge</span>
                </span>
              )}
              {draft.verified_by_tribal_harvest && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-extrabold text-[#15803D] border border-[#86EFAC]">
                  <ShieldCheck className="h-3 w-3 shrink-0" />
                  <span>Verified by Tribal Harvest</span>
                </span>
              )}
            </div>
            <h1 className="mt-1 text-xl font-extrabold text-[#1F2937] break-words">
              {draft.shop_name}
            </h1>
            <p className="text-xs text-[#57534E]">
              {dataSource === 'supabase'
                ? `Connected to Supabase${shopSlug ? ` · /shop/${shopSlug}` : ''}`
                : 'Edits save to localStorage instantly. Export Config to update GitHub.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
          >
            <span>🔒 Logout</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onGoToStorefront}
          className="mt-3 inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
        >
          <ExternalLink className="h-4 w-4" />
          <span>
            {shopSlug ? `View Storefront (/shop/${shopSlug})` : 'View Customer Storefront (/)'}
          </span>
        </button>

        {draft.platform_status === 'paused_billing' && (
          <div
            role="alert"
            className="mt-3 rounded-2xl bg-[#FEF3C7] p-3.5 border-2 border-[#F59E0B] space-y-2.5"
          >
            <p className="text-sm font-extrabold text-[#92400E]">
              Your shop is currently paused due to pending payment or renewal.
            </p>
            <p className="text-xs font-medium text-[#B45309]">
              Customers currently see a neutral &ldquo;temporarily unavailable&rdquo; screen. Renew
              now to bring your shop back live.
            </p>
            <button
              type="button"
              onClick={openSubscriptionModal}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#B45309] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#92400E]"
            >
              <span>Renew Plan in My Subscription</span>
            </button>
          </div>
        )}

        {shopSlug && (
          <div className="mt-3 pt-3 border-t border-[#EFE9DF] space-y-2.5">
            {/* Big Owner Lock Toggle & Compact Lock Panel */}
            <div className="space-y-2">
              {draft.is_locked ? (
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <button
                    type="button"
                    disabled={lockSaving}
                    onClick={() => {
                      void (async () => {
                        setLockError('');
                        setLockSuccess('');
                        setLockSaving(true);
                        const nextConfig: ShopConfig = {
                          ...draft,
                          is_locked: false,
                          locked_at: null,
                          reopen_at: null,
                          closed_reason: null,
                          allow_preorder: false,
                          preorder_note: null,
                          shop_status: 'LIVE',
                        };
                        const err = await onSave(nextConfig);
                        setLockSaving(false);
                        if (err) {
                          setLockError(err);
                          return;
                        }
                        setDraft(nextConfig);
                        setLockPanelOpen(false);
                        setLockSuccess('Shop unlocked.');
                        window.setTimeout(() => setLockSuccess(''), 3000);
                      })();
                    }}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-2xl bg-[#FEF2F2] px-4 text-sm font-bold text-[#991B1B] border border-[#FECACA] transition hover:bg-[#FEE2E2] disabled:opacity-60"
                  >
                    {lockSaving ? 'Unlocking...' : '🔴 Shop Locked - Tap to Unlock'}
                  </button>
                  <button
                    type="button"
                    disabled={lockSaving}
                    onClick={() => {
                      setLockError('');
                      setLockSuccess('');
                      if (!lockPanelOpen) {
                        setLockReason(draft.closed_reason || '');
                        setLockAllowPreorder(Boolean(draft.allow_preorder));
                        setLockPreorderNote(draft.preorder_note || '');
                        if (draft.reopen_at) {
                          const d = new Date(draft.reopen_at);
                          if (Number.isFinite(d.getTime())) {
                            const pad = (n: number) => String(n).padStart(2, '0');
                            setLockCustomDateTime(
                              `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
                                d.getDate()
                              )}T${pad(d.getHours())}:${pad(d.getMinutes())}`
                            );
                            setLockPreset('custom');
                          } else {
                            setLockPreset('manual');
                          }
                        } else {
                          setLockPreset('manual');
                        }
                      }
                      setLockPanelOpen((o) => !o);
                    }}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-2xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7] disabled:opacity-60"
                  >
                    {lockPanelOpen ? 'Close' : 'Edit Lock'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={lockSaving}
                  onClick={() => {
                    setLockError('');
                    setLockSuccess('');
                    if (!lockPanelOpen) {
                      setLockReason(draft.closed_reason || '');
                      setLockAllowPreorder(Boolean(draft.allow_preorder));
                      setLockPreorderNote(draft.preorder_note || '');
                      setLockPreset('manual');
                      setLockCustomDateTime('');
                    }
                    setLockPanelOpen((o) => !o);
                  }}
                  className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#ECFDF5] px-4 text-sm font-bold text-[#15803D] border border-[#BBF7D0] transition hover:bg-[#DCFCE7] disabled:opacity-60"
                >
                  🟢 Shop Open - Tap to Lock
                </button>
              )}

              {lockError && !lockPanelOpen && (
                <p
                  role="alert"
                  className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#991B1B] border border-[#FECACA]"
                >
                  {lockError}
                </p>
              )}
              {lockSuccess && (
                <p
                  role="status"
                  className="rounded-xl bg-[#ECFDF5] px-3 py-2 text-xs font-bold text-[#15803D] border border-[#BBF7D0]"
                >
                  {lockSuccess}
                </p>
              )}

              {lockPanelOpen && (
                <div className="rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3] space-y-3">
                  <div className="space-y-1.5">
                    <p className="text-xs font-extrabold text-[#1F2937]">Quick Reason</p>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Out of stock — reopens when new stock arrives',
                        'Restocking fresh items',
                        'Out for deliveries',
                        'Short break — back soon',
                        'Closed for today',
                      ].map((reason) => {
                        const selected = lockReason === reason;
                        return (
                          <button
                            key={reason}
                            type="button"
                            onClick={() => {
                              setLockReason(reason);
                              setLockError('');
                              if (reason.startsWith('Out of stock')) {
                                setLockPreset('manual');
                              }
                            }}
                            className={`min-h-[40px] rounded-xl px-2.5 py-1.5 text-left text-[11px] font-bold border transition ${
                              selected
                                ? 'bg-[#15803D] text-white border-[#15803D]'
                                : 'bg-white text-[#1C1917] border-[#DDD5C7]'
                            }`}
                          >
                            {reason}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="lock-custom-reason"
                      className="block text-xs font-extrabold text-[#1F2937] mb-1"
                    >
                      Custom Note
                    </label>
                    <input
                      id="lock-custom-reason"
                      type="text"
                      value={lockReason}
                      onChange={(e) => {
                        setLockReason(e.target.value);
                        setLockError('');
                      }}
                      placeholder="e.g. Fresh batch arriving Friday morning"
                      className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-sm text-[#1F2937]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-extrabold text-[#1F2937]">Reopen Time</p>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {(
                        [
                          { id: 'manual', label: 'When Stock Arrives / Manual Unlock' },
                          { id: '1h', label: 'In 1 Hour' },
                          { id: '2h', label: 'In 2 Hours' },
                          { id: 'tomorrow9', label: 'Tomorrow 9:00 AM' },
                          { id: 'custom', label: 'Custom Date & Time' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setLockPreset(opt.id);
                            setLockError('');
                          }}
                          className={`min-h-[44px] rounded-xl px-2.5 text-xs font-bold border transition ${
                            opt.id === 'manual' ? 'sm:col-span-2' : ''
                          } ${
                            lockPreset === opt.id
                              ? 'bg-[#15803D] text-white border-[#15803D]'
                              : 'bg-white text-[#1C1917] border-[#DDD5C7]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {lockPreset === 'custom' && (
                      <input
                        type="datetime-local"
                        value={lockCustomDateTime}
                        onChange={(e) => {
                          setLockCustomDateTime(e.target.value);
                          setLockError('');
                        }}
                        aria-label="Custom reopen date and time"
                        className="mt-1.5 w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-sm text-[#1F2937]"
                      />
                    )}
                  </div>

                  {/* Allow Pre-Orders While Closed */}
                  <div className="rounded-2xl bg-[#FEF3C7]/60 p-3 border border-[#FDE68A] space-y-2.5">
                    <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#92400E]">
                          Allow Pre-Orders While Closed
                        </p>
                        <p className="text-xs font-medium text-[#B45309]">
                          Buyers can reserve items now; you confirm on WhatsApp after reopening
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={lockAllowPreorder}
                        onChange={(e) => {
                          setLockAllowPreorder(e.target.checked);
                          setLockError('');
                        }}
                        className="h-5 w-5 shrink-0 accent-[#B45309]"
                      />
                    </label>

                    {lockAllowPreorder && (
                      <div>
                        <label
                          htmlFor="lock-preorder-note"
                          className="block text-xs font-bold text-[#92400E] mb-1"
                        >
                          Pre-Order Note (optional)
                        </label>
                        <input
                          id="lock-preorder-note"
                          type="text"
                          value={lockPreorderNote}
                          onChange={(e) => setLockPreorderNote(e.target.value)}
                          placeholder="e.g. Orders confirmed on WhatsApp when we reopen"
                          className="w-full min-h-[48px] rounded-xl border border-[#FDE68A] bg-white px-3 text-base text-[#1F2937]"
                        />
                      </div>
                    )}
                  </div>

                  {lockError && (
                    <p
                      role="alert"
                      className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#991B1B] border border-[#FECACA]"
                    >
                      {lockError}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={lockSaving}
                      onClick={() => {
                        setLockError('');
                        setLockPanelOpen(false);
                      }}
                      className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-white px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7] disabled:opacity-60"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={lockSaving}
                      onClick={() => {
                        void (async () => {
                          setLockError('');
                          setLockSuccess('');
                          let reopenAt: string | null = null;
                          const now = new Date();
                          if (lockPreset === '1h') {
                            reopenAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
                          } else if (lockPreset === '2h') {
                            reopenAt = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
                          } else if (lockPreset === 'tomorrow9') {
                            const t = new Date(now);
                            t.setDate(t.getDate() + 1);
                            t.setHours(9, 0, 0, 0);
                            reopenAt = t.toISOString();
                          } else if (lockPreset === 'custom') {
                            if (!lockCustomDateTime.trim()) {
                              setLockError('Please choose a valid future reopen date and time.');
                              return;
                            }
                            const parsed = new Date(lockCustomDateTime);
                            if (!Number.isFinite(parsed.getTime())) {
                              setLockError('Invalid reopen date and time.');
                              return;
                            }
                            if (parsed.getTime() <= now.getTime()) {
                              setLockError('Reopen date and time must be in the future.');
                              return;
                            }
                            reopenAt = parsed.toISOString();
                          }

                          const nextConfig: ShopConfig = {
                            ...draft,
                            is_locked: true,
                            locked_at: now.toISOString(),
                            reopen_at: reopenAt,
                            closed_reason: lockReason.trim() || null,
                            allow_preorder: lockAllowPreorder,
                            preorder_note: lockAllowPreorder
                              ? lockPreorderNote.trim() || null
                              : null,
                            shop_status: 'LOCKED',
                          };

                          setLockSaving(true);
                          const err = await onSave(nextConfig);
                          setLockSaving(false);
                          if (err) {
                            setLockError(err);
                            return;
                          }
                          setDraft(nextConfig);
                          setLockPanelOpen(false);
                          setLockSuccess(
                            draft.is_locked ? 'Lock settings saved.' : 'Shop locked.'
                          );
                          window.setTimeout(() => setLockSuccess(''), 3000);
                        })();
                      }}
                      className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#991B1B] px-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#7F1D1D] disabled:opacity-60"
                    >
                      {lockSaving ? 'Saving...' : draft.is_locked ? 'Save Lock' : 'Lock Shop'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <ShareShopButtons
              shopName={draft.shop_name || shopSlug}
              shopSlug={shopSlug}
              showLinkText
            />
            {/* PWA install shown ONLY to verified sellers after login */}
            {config.is_verified && <InstallAppButton />}
          </div>
        )}
      </header>

      {/* Admin Navigation Tabs — 10-box rainbow grid (2-col mobile / 5-col desktop) */}
      <nav
        aria-label="Admin sections"
        className="no-print grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-3xl bg-white p-2.5 shadow-sm border border-[#E6DFD3]"
      >
        {adminTabs.map((tab) => {
          const Icon = tab.icon;
          const active = adminTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAdminTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              style={
                active
                  ? {
                      backgroundColor: tab.color,
                      borderColor: tab.color,
                      color: '#FFFFFF',
                    }
                  : {
                      backgroundColor: tab.tintBg,
                      borderColor: tab.tintBorder,
                      color: '#1F2937',
                    }
              }
              className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border-2 px-2 py-2 text-xs font-extrabold transition active:scale-[0.98] ${
                active ? 'shadow-md' : 'hover:brightness-[0.97]'
              }`}
            >
              <Icon
                className="h-4 w-4 shrink-0"
                style={{ color: active ? '#FFFFFF' : tab.color }}
              />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {adminTab === 'dashboard' && (
        <AdminDashboardTab
          shopId={shopId}
          shopSlug={shopSlug || ''}
          adminPassword={adminPassword}
          plan={effectivePlan}
          shopName={draft.shop_name || config.shop_name}
          shopLocation={draft.town || config.town}
          shopPhoto={draft.shop_photo || config.shop_photo}
          shopStatus={draft.shop_status}
          openTime={draft.open_time}
          closeTime={draft.close_time}
          products={visibleItems}
          onRestockClick={() => setAdminTab('products')}
          onOrdersLoaded={(orders) => setCachedOrders(orders)}
          onGoToTab={(tab) => setAdminTab(tab)}
        />
      )}

      {adminTab === 'ask' && (
        <AskMyShopPanel
          shopId={shopId}
          plan={effectivePlan}
          shopName={draft.shop_name || config.shop_name}
          shopSlug={shopSlug || ''}
          shopPhoto={draft.shop_photo || config.shop_photo}
          shopStatus={draft.shop_status}
          openTime={draft.open_time}
          closeTime={draft.close_time}
          products={visibleItems}
          orders={cachedOrders}
          onGoToTab={(tab) => setAdminTab(tab)}
          onOpenSubscription={openSubscriptionModal}
        />
      )}

      {adminTab === 'manage' && (
        <>
          {/* Shop Details */}
          <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
            <h2 className="text-base font-extrabold text-[#1F2937]">Shop Details</h2>

            <div>
              <label htmlFor="adm-shop-name" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Shop Name
              </label>
              <input
                id="adm-shop-name"
                type="text"
                value={draft.shop_name}
                onChange={(e) => updateField('shop_name', e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="adm-shop-photo" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Personalized Shop DP / Logo
              </label>
              {effectivePlan === 'Free' ? (
                <div className="flex items-start gap-3 rounded-2xl bg-[#FAF7F2] p-3 border border-[#DDD5C7]">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#ECFDF5] border border-[#BBF7D0]">
                    <SafeImage src="" alt={draft.shop_name || 'Shop'} kind="shop" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-xs font-extrabold text-[#1F2937]">
                      Upgrade to Premium for Personalized Shop DP
                    </p>
                    <p className="text-[11px] font-medium text-[#57534E]">
                      Basic shops display a clean initials avatar. Upgrade to Premium (₹199 / 6
                      months) or Gold to upload your own logo.
                    </p>
                    <button
                      type="button"
                      onClick={openSubscriptionModal}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white"
                    >
                      <span>Upgrade in My Subscription</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2.5">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#E7E5E4] border border-[#DDD5C7]">
                    <SafeImage src={draft.shop_photo} alt={draft.shop_name || 'Shop'} kind="shop" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <input
                      id="adm-shop-photo"
                      type="text"
                      value={draft.shop_photo}
                      onChange={(e) => {
                        setLogoError('');
                        updateField('shop_photo', e.target.value);
                      }}
                      placeholder="https://..."
                      className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
                    />
                    <label className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EFE9DF] px-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]">
                      <Upload className="h-4 w-4 shrink-0" />
                      <span>Upload Logo</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => {
                          void handleLogoUpload(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <p className="text-[11px] font-medium text-[#57534E]">{IMAGE_HELPER_TEXT}</p>
                    {logoError && (
                      <p
                        role="alert"
                        className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#991B1B] border border-[#FECACA]"
                      >
                        {logoError}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="adm-wa-number" className="block text-sm font-semibold text-[#1F2937] mb-1">
                WhatsApp Number
              </label>
              <div className="flex gap-2">
                <input
                  id="adm-wa-number"
                  type={showNumber ? 'tel' : 'password'}
                  inputMode="numeric"
                  autoComplete="off"
                  value={draft.whatsapp_number}
                  onChange={(e) => updateField('whatsapp_number', e.target.value)}
                  placeholder="9198XXXXXXXX"
                  className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNumber((s) => !s)}
                  aria-label={showNumber ? 'Hide WhatsApp number' : 'Show WhatsApp number'}
                  className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
                >
                  {showNumber ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-[#57534E]">
                Storefront uses this only inside https://wa.me/ buttons.
              </p>
            </div>

            <div>
              <label htmlFor="adm-upi" className="block text-sm font-semibold text-[#1F2937] mb-1">
                UPI ID
              </label>
              <input
                id="adm-upi"
                type="text"
                value={draft.upi_id}
                onChange={(e) => updateField('upi_id', e.target.value)}
                placeholder="name@upi (kept in admin config only)"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="adm-slip-text" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Slip Text
              </label>
              <textarea
                id="adm-slip-text"
                rows={2}
                value={draft.slip_text}
                onChange={(e) => updateField('slip_text', e.target.value)}
                placeholder="Footer text shown on Order Slip PNG"
                className="w-full rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 py-2.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="adm-location" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Shop Location (City / Area)
              </label>
              <input
                id="adm-location"
                type="text"
                value={draft.town}
                onChange={(e) => updateField('town', e.target.value)}
                placeholder="e.g. Chumoukedima Town"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#1F2937]">Owner Map Pin</span>
                {draft.map_lat !== null && draft.map_lng !== null && (
                  <span className="text-[11px] font-bold text-[#15803D]">
                    {draft.map_lat.toFixed(4)}, {draft.map_lng.toFixed(4)}
                  </span>
                )}
              </div>

              <input
                type="text"
                value={draft.map_address}
                onChange={(e) => updateField('map_address', e.target.value)}
                placeholder="Map address (e.g. Chumoukedima Town)"
                aria-label="Owner map address"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3.5 text-base text-[#1F2937]"
              />

              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={ownerLocating}
                className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#EFE9DF] px-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9] disabled:opacity-60"
              >
                <MapPin className="h-4 w-4 text-[#15803D]" />
                <span>{ownerLocating ? 'Getting Location...' : 'Use My Current Location'}</span>
              </button>

              {ownerLocMsg && (
                <p className="text-xs font-semibold text-[#57534E]">{ownerLocMsg}</p>
              )}
            </div>

            <div className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-2.5">
              <span className="block text-sm font-bold text-[#1F2937]">
                Shop Status &amp; Timings (LOCK &gt; TIMING &gt; SETUP)
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['SETUP', 'LIVE'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateField('shop_status', st)}
                    className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                      draft.shop_status === st
                        ? 'bg-[#15803D] text-white border-[#15803D]'
                        : 'bg-[#EFE9DF] text-[#1C1917] border-[#DDD5C7]'
                    }`}
                  >
                    {st === 'SETUP' ? 'Setup (Coming Soon)' : 'Open Shop (LIVE)'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Open Time
                  </label>
                  <input
                    type="time"
                    value={draft.open_time}
                    onChange={(e) => updateField('open_time', e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#DDD5C7] bg-white px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#57534E] mb-1">
                    Close Time
                  </label>
                  <input
                    type="time"
                    value={draft.close_time}
                    onChange={(e) => updateField('close_time', e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#DDD5C7] bg-white px-2.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <span className="block text-[11px] font-semibold text-[#57534E] mb-1">
                  Closed Days
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => {
                    const closed = draft.closed_days.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() =>
                          updateField(
                            'closed_days',
                            closed
                              ? draft.closed_days.filter((d) => d !== day)
                              : [...draft.closed_days, day]
                          )
                        }
                        className={`min-h-[36px] rounded-lg px-2.5 text-xs font-bold border ${
                          closed
                            ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                            : 'bg-white text-[#57534E] border-[#DDD5C7]'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-[#1F2937]">
                <input
                  type="checkbox"
                  checked={draft.watermark_enabled}
                  onChange={(e) => updateField('watermark_enabled', e.target.checked)}
                  className="h-4 w-4 accent-[#15803D]"
                />
                <span>Add shop name watermark on product images</span>
              </label>
            </div>

            <div className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="adm-shop-pass" className="text-sm font-bold text-[#1F2937]">
                  Shop Password
                </label>
                <button
                  type="button"
                  onClick={() => setPasswordEditing((v) => !v)}
                  className="inline-flex min-h-[40px] items-center rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
                >
                  {passwordEditing ? 'Cancel' : 'Change Password'}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  id="adm-shop-pass"
                  type={showShopPassword ? 'text' : 'password'}
                  readOnly={!passwordEditing}
                  value={passwordEditing ? newPassword : passwordHash || ''}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={passwordEditing ? 'Enter new password (min 6 chars)' : '••••••••'}
                  className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3.5 text-base text-[#1F2937]"
                />
                <button
                  type="button"
                  onClick={() => setShowShopPassword((s) => !s)}
                  aria-label={showShopPassword ? 'Hide shop password' : 'Show shop password'}
                  className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
                >
                  {showShopPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>

              <div className="pt-2 border-t border-[#E6DFD3] space-y-1.5">
                <span className="block text-xs font-bold text-[#57534E]">
                  Admin Login Session (stay signed in)
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {[5, 15, 30, 60].map((mins) => {
                    const active = sessionMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => handleSessionMinutesChange(mins)}
                        className={`min-h-[44px] rounded-xl text-xs font-bold border transition ${
                          active
                            ? 'bg-[#15803D] text-white border-[#15803D]'
                            : 'bg-[#EFE9DF] text-[#1C1917] border-[#DDD5C7]'
                        }`}
                      >
                        {mins} min
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="adm-status-text" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Status Text (Top Offer)
              </label>
              <textarea
                id="adm-status-text"
                rows={2}
                value={draft.top_offer}
                onChange={(e) => updateField('top_offer', e.target.value)}
                placeholder="Offer text shown on 9:16 WhatsApp Status Card"
                className="w-full rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 py-2.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
              />
            </div>
          </section>

          {/* Delivery & Fulfilment Settings */}
          <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
            <h2 className="text-base font-extrabold text-[#1F2937]">Fulfilment & Delivery Settings</h2>

            <div>
              <span className="block text-xs font-semibold text-[#57534E] mb-1.5">
                Fulfilment Mode
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Pickup Only', pickup: true, delivery: false },
                  { label: 'Delivery Only', pickup: false, delivery: true },
                  { label: 'Both', pickup: true, delivery: true },
                ].map((opt) => {
                  const active =
                    draft.pickup_available === opt.pickup &&
                    draft.delivery_available === opt.delivery;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          pickup_available: opt.pickup,
                          delivery_available: opt.delivery,
                        }))
                      }
                      className={`min-h-[48px] rounded-xl px-2 text-xs font-bold border transition ${
                        active
                          ? 'bg-[#15803D] text-white border-[#15803D]'
                          : 'bg-[#EFE9DF] text-[#1C1917] border-[#DDD5C7]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="adm-pickup-addr" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Pickup Address
              </label>
              <input
                id="adm-pickup-addr"
                type="text"
                value={draft.pickup_address}
                onChange={(e) => updateField('pickup_address', e.target.value)}
                placeholder="e.g. Main Market Road, Shop #4"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="adm-del-fee" className="block text-xs font-semibold text-[#57534E] mb-1">
                  Delivery Fee (₹, 0 = Free)
                </label>
                <input
                  id="adm-del-fee"
                  type="number"
                  min={0}
                  value={draft.delivery_fee}
                  onChange={(e) =>
                    updateField('delivery_fee', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="adm-free-above" className="block text-xs font-semibold text-[#57534E] mb-1">
                  Free Delivery Above (₹)
                </label>
                <input
                  id="adm-free-above"
                  type="number"
                  min={0}
                  value={draft.free_delivery_above}
                  onChange={(e) =>
                    updateField('free_delivery_above', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="adm-del-areas" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Delivery Areas
              </label>
              <input
                id="adm-del-areas"
                type="text"
                value={draft.delivery_areas}
                onChange={(e) => updateField('delivery_areas', e.target.value)}
                placeholder="e.g. Chumoukedima, Nagaland"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="adm-del-time" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Delivery Time
              </label>
              <input
                id="adm-del-time"
                type="text"
                value={draft.delivery_time}
                onChange={(e) => updateField('delivery_time', e.target.value)}
                placeholder="e.g. 30-45 mins / Same day"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
              />
            </div>
          </section>

          {/* Save / Export / Reset Actions (Shop Settings) */}
          <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-2.5">
            {saveError && (
              <p
                role="alert"
                className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-bold text-[#991B1B] border border-[#FECACA]"
              >
                {saveError}
              </p>
            )}
            <button
              type="button"
              onClick={() => void handleSave()}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534]"
            >
              {savedNotice ? (
                <>
                  <Check className="h-5 w-5" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Save className="h-5 w-5" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </section>
        </>
      )}

      {adminTab === 'products' && (
        <>
          {/* Dedicated Products & Catalogue Tab */}
          <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-extrabold text-[#1F2937]">
                  Products &amp; Catalogue ({usedCount}/{productLimit})
                </h2>
                <p className="text-xs font-medium text-[#57534E]">
                  {PLAN_LABELS[effectivePlan]} Plan · live quota bar
                </p>
              </div>
              <button
                type="button"
                onClick={addProduct}
                disabled={!canAddMore}
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0891B2] px-3.5 text-sm font-bold text-white transition hover:bg-[#0E7490] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>Add</span>
              </button>
            </div>

            {/* Live X / limit quota bar */}
            <div className="mb-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#57534E]">
                <span>{usedCount} / {productLimit} products used</span>
                <span>{PLAN_LABELS[effectivePlan]}</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E6DFD3]">
                <div
                  className={`h-full rounded-full transition-all ${
                    usedCount >= productLimit ? 'bg-[#D97706]' : 'bg-[#0891B2]'
                  }`}
                  style={{ width: `${Math.min(100, Math.round((usedCount / Math.max(1, productLimit)) * 100))}%` }}
                />
              </div>
            </div>

            {/* Plan usage banner & in-app Upgrade CTA */}
            <div className="mb-3 rounded-2xl bg-[#EFE9DF] p-3 border border-[#DDD5C7] space-y-2">
              <p className="text-sm font-bold text-[#1C1917]">{usageLabel}</p>
              {nextTierLabel && (
                <button
                  type="button"
                  onClick={openSubscriptionModal}
                  className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534]"
                >
                  <span>Upgrade to {nextTierLabel} in My Subscription</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              {visibleItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#57534E]">Product #{idx + 1}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateProduct(idx, { in_stock: !item.in_stock })}
                        className={`min-h-[48px] rounded-xl px-3 text-xs font-bold border transition ${
                          item.in_stock
                            ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                            : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                        }`}
                      >
                        {item.in_stock ? 'In Stock' : 'Out of Stock'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteProduct(idx)}
                        aria-label={`Delete ${item.name}`}
                        className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl bg-white text-[#991B1B] border border-[#FECACA]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#57534E] mb-1">Name</label>
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => updateProduct(idx, { name: e.target.value })}
                      placeholder="Product name"
                      className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
                    />
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#57534E] mb-1">Price (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={item.price}
                        onChange={(e) =>
                          updateProduct(idx, { price: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-[#57534E] mb-1">
                          Quantity
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={parseUnitValue(item.size).qty}
                          onChange={(e) => {
                            const current = parseUnitValue(item.size);
                            updateProduct(idx, {
                              size: formatUnitValue(e.target.value, current.unit),
                            });
                          }}
                          placeholder="e.g. 250"
                          className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#57534E] mb-1">
                          Unit
                        </label>
                        <select
                          value={parseUnitValue(item.size).unit}
                          onChange={(e) => {
                            const current = parseUnitValue(item.size);
                            updateProduct(idx, {
                              size: formatUnitValue(current.qty, e.target.value),
                            });
                          }}
                          aria-label={`Unit for ${item.name}`}
                          className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
                        >
                          {UNIT_OPTIONS.map((unitOpt) => (
                            <option key={unitOpt} value={unitOpt}>
                              {unitOpt}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-[#57534E] mb-1">
                          Total Stock Available
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={item.stock_qty ?? 0}
                          onChange={(e) => {
                            const nextStock = Math.max(0, parseInt(e.target.value, 10) || 0);
                            updateProduct(idx, {
                              stock_qty: nextStock,
                              track_stock: true,
                              in_stock: nextStock > 0,
                            });
                          }}
                          className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() =>
                            updateProduct(idx, { track_stock: item.track_stock === false })
                          }
                          className={`inline-flex w-full min-h-[48px] items-center justify-center rounded-xl px-2 text-xs font-bold border ${
                            item.track_stock !== false
                              ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                              : 'bg-[#EFE9DF] text-[#57534E] border-[#DDD5C7]'
                          }`}
                        >
                          {item.track_stock !== false ? 'Stock Tracked' : 'Unlimited'}
                        </button>
                      </div>
                    </div>

                    {/* Offer / Coupon per item */}
                    {(() => {
                      const offerType: OfferType = item.offer_type || 'none';
                      const offerVal = Number(item.offer_value) || 0;
                      const preview = computeDiscountedPrice(item.price, offerType, offerVal);
                      const invalidPercent =
                        offerType === 'percent' && (offerVal < 1 || offerVal > 90);
                      const invalidFlat =
                        offerType === 'flat' && (offerVal <= 0 || offerVal >= item.price);
                      return (
                        <div className="rounded-xl bg-white p-2.5 border border-[#E6DFD3] space-y-2">
                          <span className="block text-xs font-bold text-[#57534E]">
                            Item Offer / Discount
                          </span>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { id: 'none', label: 'No Offer' },
                                { id: 'flat', label: '₹ Off' },
                                { id: 'percent', label: '% Off' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  updateProduct(idx, {
                                    offer_type: opt.id,
                                    offer_value: opt.id === 'none' ? 0 : item.offer_value || 10,
                                  })
                                }
                                className={`min-h-[40px] rounded-lg px-2 text-xs font-bold border ${
                                  offerType === opt.id
                                    ? 'bg-[#15803D] text-white border-[#15803D]'
                                    : 'bg-[#EFE9DF] text-[#1C1917] border-[#DDD5C7]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          {offerType !== 'none' && (
                            <div className="space-y-1">
                              <input
                                type="number"
                                min={1}
                                value={offerVal}
                                onChange={(e) =>
                                  updateProduct(idx, {
                                    offer_value: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                placeholder={offerType === 'percent' ? '1 - 90' : 'Amount ₹'}
                                className="w-full min-h-[44px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3 text-base text-[#1F2937]"
                              />
                              {invalidPercent && (
                                <p className="text-[11px] font-bold text-[#991B1B]">
                                  Percent must be between 1 and 90.
                                </p>
                              )}
                              {invalidFlat && (
                                <p className="text-[11px] font-bold text-[#991B1B]">
                                  ₹ Off must be less than Price (₹{item.price}).
                                </p>
                              )}
                              {!invalidPercent && !invalidFlat && (
                                <p className="text-xs font-bold text-[#15803D]">
                                  Buyer pays ₹{preview.finalPrice}
                                  {preview.savings > 0 ? ` (Saves ₹${preview.savings})` : ''}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#57534E] mb-1">Image URL</label>
                    <div className="flex items-start gap-2.5">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#E7E5E4] border border-[#DDD5C7]">
                        <SafeImage src={item.photo} alt={item.name} kind="product" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-2">
                        <input
                          type="text"
                          value={item.photo}
                          onChange={(e) => {
                            setProductImageErrors((prev) => ({ ...prev, [item.id]: '' }));
                            updateProduct(idx, { photo: e.target.value });
                          }}
                          placeholder="https://..."
                          className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
                        />
                        <label className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]">
                          <Upload className="h-4 w-4 shrink-0" />
                          <span>Upload Photo</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) => {
                              void handleProductUpload(idx, item.id, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <p className="text-[11px] font-medium text-[#57534E]">{IMAGE_HELPER_TEXT}</p>
                        {productImageErrors[item.id] && (
                          <p
                            role="alert"
                            className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#991B1B] border border-[#FECACA]"
                          >
                            {productImageErrors[item.id]}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Save / Export / Reset Actions */}
          <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-2.5">
            {saveError && (
              <p
                role="alert"
                className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-bold text-[#991B1B] border border-[#FECACA]"
              >
                {saveError}
              </p>
            )}
            <button
              type="button"
              onClick={() => void handleSave({ productsOnly: true })}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534]"
            >
              {savedNotice ? (
                <>
                  <Check className="h-5 w-5" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Save className="h-5 w-5" />
                  <span>Save Changes</span>
                </>
              )}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExportConfig()}
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[#EFE9DF] px-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
              >
                {exportedNotice ? (
                  <Check className="h-4 w-4 text-[#15803D]" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>{exportedNotice ? 'Copied!' : 'Export Config'}</span>
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[#EFE9DF] px-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Reset to Default</span>
              </button>
            </div>

            {exportPreview && (
              <div className="pt-1">
                <p className="text-xs font-semibold text-[#57534E] mb-1">
                  Exported JSON (paste into src/config/shopConfig.ts in GitHub):
                </p>
                <textarea
                  readOnly
                  rows={6}
                  value={exportPreview}
                  className="w-full rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] p-2.5 font-mono text-xs text-[#1F2937]"
                />
              </div>
            )}
          </section>
        </>
      )}

      {adminTab === 'orders' && (
        <AdminOrdersTab
          shopId={shopId}
          adminPassword={adminPassword}
          shopName={draft.shop_name || config.shop_name}
          config={config}
          slipData={slipData}
          onSlipChange={onSlipChange}
          onAddToTracker={handleLogSlipToTracker}
          filterPhone={ordersFilterPhone}
          onClearFilter={() => setOrdersFilterPhone('')}
        />
      )}

      {adminTab === 'profile' && (
        <AdminProfileTab
          shopId={shopId}
          shopSlug={shopSlug || ''}
          shopName={draft.shop_name || config.shop_name}
          shopPhoto={draft.shop_photo || config.shop_photo}
          shopWhatsapp={draft.whatsapp_number || config.whatsapp_number}
          shopVillage={draft.village || config.village}
          shopLocation={draft.town || config.town}
          plan={effectivePlan}
          adminPassword={adminPassword}
          renewalDate={draft.renewal_date ?? config.renewal_date ?? null}
          openSubscriptionPicker={openSubPicker}
          onSubscriptionPickerOpened={() => setOpenSubPicker(false)}
          deletionRequestedAt={
            draft.deletion_requested_at ?? config.deletion_requested_at ?? null
          }
          deletionRequestReason={
            draft.deletion_request_reason ?? config.deletion_request_reason ?? null
          }
          onDeletionRequested={(requestedAt, reason) =>
            setDraft((prev) => ({
              ...prev,
              deletion_requested_at: requestedAt,
              deletion_request_reason: reason || null,
            }))
          }
          passwordHash={passwordHash}
          sessionMinutes={sessionMinutes}
          onSessionMinutesChange={handleSessionMinutesChange}
          onPasswordChanged={handleLogout}
          onLogoutAll={handleLogout}
        />
      )}

      {adminTab === 'customers' && (
        <AdminCustomersTab
          shopId={shopId}
          adminPassword={adminPassword}
          shopSlug={shopSlug || ''}
          shopName={draft.shop_name || config.shop_name}
          onViewOrders={(phone) => {
            setOrdersFilterPhone(phone);
            setAdminTab('orders');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {adminTab === 'status' && (
        <StatusCard
          config={config}
          shopId={shopId}
          shopSlug={shopSlug || ''}
          onOpenSubscription={openSubscriptionModal}
        />
      )}

      {adminTab === 'order-kit' && (
        <Suspense
          fallback={
            <div className="rounded-3xl bg-white p-6 text-center shadow-sm border border-[#E6DFD3]">
              <p className="text-sm font-bold text-[#57534E]">Loading Order Kit generator…</p>
            </div>
          }
        >
          <AdminOrderKitTab
            config={draft}
            shopSlug={shopSlug || ''}
            shopId={shopId}
            onOpenSubscription={openSubscriptionModal}
          />
        </Suspense>
      )}

      {adminTab === 'tracker' && (
        <div className="space-y-4">
          <Tracker
            entries={trackerEntries}
            items={visibleItems}
            onAdd={onAddTrackerEntry}
            onUpdateStatus={onUpdateTrackerStatus}
            onDelete={onDeleteTrackerEntry}
          />
          <MessageBlocks config={config} slipData={slipData} />
        </div>
      )}

      <SiteFooter />
    </main>
  );
}
