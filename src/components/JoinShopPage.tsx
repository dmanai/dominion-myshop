import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Store,
  Upload,
  X,
} from 'lucide-react';
import {
  checkSlugAvailable,
  createShopInSupabase,
  lookupApprovedInviteByCode,
  submitInviteRequest,
} from '../lib/shopService';
import { PLAN_LABELS, PLAN_LIMITS, PlanTier, ShopType } from '../types';
import { processImageUpload } from '../utils/imageRule';
import { SiteFooter } from './SiteFooter';
import { DonateCard } from './DonateCard';

interface JoinShopPageProps {
  onNavigate: (path: string) => void;
}

function toSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

const SHOP_TYPES: ShopType[] = ['General', 'Food', 'Bakery', 'Farm', 'Craft'];

export function JoinShopPage({ onNavigate }: JoinShopPageProps) {
  const [mode, setMode] = useState<'request' | 'create'>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      // Smart URL auto-jump: approved invite links (?code=XXXX) go straight to Step 2
      if (params.get('code')?.trim()) return 'create';
      if (params.get('mode')?.trim().toLowerCase() === 'create') return 'create';
    } catch {
      // ignore
    }
    return 'request';
  });

  // Create Shop fields
  const [inviteCode, setInviteCode] = useState(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get('code') || '';
      return raw.trim().toUpperCase();
    } catch {
      return '';
    }
  });
  const [appliedUrlCode, setAppliedUrlCode] = useState<string | null>(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get('code') || '';
      const clean = raw.trim().toUpperCase();
      return clean || null;
    } catch {
      return null;
    }
  });
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [inviteLookupStatus, setInviteLookupStatus] = useState<'idle' | 'loading' | 'prefilled' | 'not_found'>('idle');
  const [shopPhoto, setShopPhoto] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [photoCompressing, setPhotoCompressing] = useState(false);
  const [slug, setSlug] = useState('');
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [slugStatus, setSlugStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [slugError, setSlugError] = useState('');
  const [village, setVillage] = useState('');
  const [shopType, setShopType] = useState<ShopType>('General');
  const [selectedPlan, setSelectedPlan] = useState<PlanTier>('Free');
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [fssaiChecks, setFssaiChecks] = useState({
    cleanKitchen: false,
    freshStock: false,
    expiryDate: false,
    noStale: false,
  });
  const [agreeTerms, setAgreeTerms] = useState(false);

  const [whatsapp10, setWhatsapp10] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Request Invite fields
  const [reqShopName, setReqShopName] = useState('');
  const [reqName, setReqName] = useState('');
  const [reqVillage, setReqVillage] = useState('');
  const [reqSells, setReqSells] = useState('');
  const [reqPhone, setReqPhone] = useState('');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqSuccess, setReqSuccess] = useState(false);
  const [reqCooldown, setReqCooldown] = useState(false);
  const [reqErr, setReqErr] = useState('');

  useEffect(() => {
    if (!slugEditedManually) {
      setSlug(toSlug(shopName));
    }
  }, [shopName, slugEditedManually]);

  // Automatically fetch & pre-fill approved seller details when a valid MS-XXXXXX code is entered
  useEffect(() => {
    const cleanCode = inviteCode.trim().toUpperCase();
    if (!/^MS-[A-Z0-9]{4,}$/i.test(cleanCode)) {
      setInviteLookupStatus('idle');
      return;
    }

    let active = true;
    setInviteLookupStatus('loading');
    const timer = window.setTimeout(() => {
      void lookupApprovedInviteByCode(cleanCode).then((res) => {
        if (!active) return;
        if (!res.ok) {
          setInviteLookupStatus('not_found');
          return;
        }
        const d = res.data;
        if (d.shopName) setShopName(d.shopName);
        if (d.ownerName) setOwnerName(d.ownerName);
        if (d.town) setVillage(d.town);
        if (d.whatsapp) {
          const digits10 = d.whatsapp.replace(/\D/g, '').slice(-10);
          if (digits10.length === 10) setWhatsapp10(digits10);
        }
        if (d.shopName || d.ownerName || d.town || d.whatsapp) {
          setAppliedUrlCode(d.code || cleanCode);
          setInviteLookupStatus('prefilled');
        } else {
          setInviteLookupStatus('idle');
        }
      });
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [inviteCode]);

  useEffect(() => {
    const clean = toSlug(slug);
    if (!clean) {
      setSlugStatus('idle');
      setSlugError('');
      return;
    }

    let active = true;
    setSlugStatus('checking');
    setSlugError('');

    const timer = window.setTimeout(() => {
      void checkSlugAvailable(clean).then((res) => {
        if (!active) return;
        if (res.error) {
          setSlugStatus('idle');
          setSlugError(res.error);
          return;
        }
        setSlugStatus(res.available ? 'available' : 'taken');
      });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [slug]);

  const isFoodShop = shopType === 'Food' || shopType === 'Bakery';
  const allFssaiChecked =
    fssaiChecks.cleanKitchen &&
    fssaiChecks.freshStock &&
    fssaiChecks.expiryDate &&
    fssaiChecks.noStale;

  const handleShopPhotoPick = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError('');
    if (!['image/jpeg', 'image/png', 'image/jpg'].includes(file.type.toLowerCase())) {
      setPhotoError('Please choose a JPG or PNG image.');
      return;
    }
    setPhotoCompressing(true);
    const res = await processImageUpload(file);
    setPhotoCompressing(false);
    if (!res.ok || !res.dataUrl) {
      setPhotoError(res.error || 'Could not process image.');
      return;
    }
    setShopPhoto(res.dataUrl);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = shopName.trim();
    const cleanSlug = toSlug(slug);
    const digits = whatsapp10.replace(/\D/g, '');
    const cleanInvite = inviteCode.trim().toUpperCase();

    if (!cleanInvite) {
      setFormError('Invite Code is required. No code? Tap "Request Invite" above.');
      return;
    }
    if (!cleanName) {
      setFormError('Please enter your Shop Name.');
      return;
    }
    if (!cleanSlug) {
      setFormError('Please enter a valid Shop Slug.');
      return;
    }
    if (slugStatus === 'taken') {
      setFormError('Taken, try another');
      return;
    }
    if (digits.length !== 10) {
      setFormError('Enter a valid 10-digit Indian WhatsApp number.');
      return;
    }
    if (password.length < 6) {
      setFormError('Seller Dashboard password must be at least 6 characters.');
      return;
    }
    if (isFoodShop && !allFssaiChecked) {
      setFormError('Please tick all Food Safety / FSSAI checklist boxes.');
      return;
    }
    if (!agreeTerms) {
      setFormError('Please agree to MyShop Terms & Guidelines before creating your shop.');
      return;
    }

    setSubmitting(true);
    const res = await createShopInSupabase({
      shopName: cleanName,
      slug: cleanSlug,
      whatsapp10: digits,
      password,
      ownerName: ownerName.trim() || cleanName,
      village: village.trim() || 'Chumoukedima',
      shopType,
      fssaiNumber: fssaiNumber.trim(),
      inviteCode: cleanInvite,
      shopPhoto,
    });
    setSubmitting(false);

    if (!res.ok) {
      setFormError(res.error);
      if (res.error.toLowerCase().includes('taken')) {
        setSlugStatus('taken');
      }
      return;
    }

    setCreatedSlug(res.slug);
  };

  const handleRequestInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqErr('');
    setReqSuccess(false);
    const digits = reqPhone.replace(/\D/g, '');
    if (!reqShopName.trim() || !reqName.trim() || !reqVillage.trim() || !reqSells.trim()) {
      setReqErr('Please fill Shop Name, Category, Town/Area, and Owner Name.');
      return;
    }
    if (digits.length !== 10) {
      setReqErr('Enter a valid 10-digit WhatsApp number.');
      return;
    }
    setReqSubmitting(true);
    const cleanTown = reqVillage.trim();
    const cleanCategory = reqSells.trim();
    const combinedName = `${reqShopName.trim()} (${reqName.trim()})`;
    const { requestId, error } = await submitInviteRequest({
      name: combinedName,
      village: cleanTown,
      whatTheySell: cleanCategory,
      phone: digits,
    });
    setReqSubmitting(false);
    if (error) {
      setReqErr(error);
      return;
    }

    // Non-blocking sanitized HQ Telegram Radar (ZERO owner name, phone, or invite code)
    void fetch('https://hq.hornbillaistudio.in/api/eden/alerts/myshop-invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId,
        town: cleanTown,
        category: cleanCategory,
      }),
    }).catch(() => {
      // Non-blocking: seller request is already saved in Supabase
    });

    // Keep form values visible so user sees what they submitted; block double-submit for 5s
    setReqSuccess(true);
    setReqCooldown(true);
    window.setTimeout(() => setReqCooldown(false), 5000);
  };

  if (createdSlug) {
    const publicLink = `myshop.hornbillaistudio.in/shop/${createdSlug}`;
    const adminPath = `/shop/${createdSlug}/admin`;
    const shopPath = `/shop/${createdSlug}`;

    const handleCopy = async () => {
      try {
        await navigator.clipboard.writeText(`https://${publicLink}`);
      } catch {
        const el = document.createElement('textarea');
        el.value = `https://${publicLink}`;
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    };

    return (
      <main className="mx-auto w-full max-w-[440px] px-4 py-8 overflow-x-hidden">
        <section className="rounded-3xl bg-white p-6 shadow-sm border border-[#E6DFD3] space-y-4 text-center">
          <div className="rounded-xl bg-[#DCFCE7] border-2 border-[#16A34A] p-4 text-left space-y-2">
            <p className="flex items-start gap-2 text-base font-extrabold text-[#14532D]">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" />
              <span>Shop Created! Your shop link: {publicLink}</span>
            </p>
            <p className="text-xs font-semibold text-[#14532D]">
              Seller Dashboard: {adminPath}
            </p>
          </div>

          <p className="text-xs font-medium text-[#57534E]">
            Your shop starts in <strong>SETUP</strong> mode. Add products in your Seller Dashboard,
            then tap <strong>Open Shop</strong> when ready.
          </p>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 text-base font-bold text-[#1C1917] border border-[#DDD5C7]"
            >
              {copiedLink ? (
                <>
                  <Check className="h-5 w-5 text-[#15803D]" />
                  <span>Copied Link!</span>
                </>
              ) : (
                <>
                  <Copy className="h-5 w-5" />
                  <span>Copy Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate(shopPath)}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white shadow-sm"
            >
              <span>Go to My Shop</span>
              <ArrowRight className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate(adminPath)}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-white px-4 text-sm font-bold text-[#15803D] border-2 border-[#15803D]"
            >
              <span>Go to Seller Dashboard</span>
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[440px] px-4 pt-4 pb-20 overflow-x-hidden">
      <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#E6DFD3] space-y-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
            <Store className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-[#1F2937]">
              Create Your Shop in 1 Minute
            </h1>
            <p className="text-xs font-medium text-[#57534E]">
              Invite-only &amp; fair for Nagaland sellers.
            </p>
          </div>
        </div>

        {/* Step indicator */}
        <div
          aria-label="Onboarding steps"
          className="flex items-center gap-1.5 rounded-2xl bg-[#FAF7F2] px-2.5 py-2.5 border border-[#E6DFD3] text-[10px] sm:text-[11px] font-bold"
        >
          <span
            className={`inline-flex min-w-0 items-center gap-1 ${
              mode === 'request' ? 'text-[#15803D]' : 'text-[#57534E]'
            }`}
          >
            <span
              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                mode === 'request'
                  ? 'bg-[#15803D] text-white'
                  : 'bg-[#DCFCE7] text-[#15803D]'
              }`}
            >
              1
            </span>
            <span className="truncate">Step 1: Register</span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#A8A29E]" />
          <span
            className={`inline-flex min-w-0 items-center gap-1 ${
              mode === 'create' ? 'text-[#15803D]' : 'text-[#57534E]'
            }`}
          >
            <span
              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                mode === 'create'
                  ? 'bg-[#15803D] text-white'
                  : 'bg-[#EFE9DF] text-[#57534E]'
              }`}
            >
              2
            </span>
            <span className="truncate">Step 2: Invite Code to Launch</span>
          </span>
        </div>

        {/* Toggle: Step 1 Register Your Shop / Step 2 Already Have an Invite Code */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#EFE9DF] p-1 border border-[#E6DFD3]">
          <button
            type="button"
            onClick={() => setMode('request')}
            className={`min-h-[44px] rounded-xl px-2 text-xs font-bold leading-tight transition ${
              mode === 'request'
                ? 'bg-[#15803D] text-white shadow-sm'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            Register Your Shop
          </button>
          <button
            type="button"
            onClick={() => setMode('create')}
            className={`min-h-[44px] rounded-xl px-2 text-xs font-bold leading-tight transition ${
              mode === 'create'
                ? 'bg-[#15803D] text-white shadow-sm'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            Already have a code?
          </button>
        </div>

        {mode === 'request' ? (
          <form onSubmit={(e) => void handleRequestInvite(e)} className="space-y-3">
            <div>
              <label className="block text-sm font-semibold text-[#1F2937] mb-1">Shop Name</label>
              <input
                type="text"
                required
                value={reqShopName}
                onChange={(e) => setReqShopName(e.target.value)}
                placeholder="e.g. Chumou Fresh Bakery"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#1F2937] mb-1">
                Category
              </label>
              <input
                type="text"
                required
                value={reqSells}
                onChange={(e) => setReqSells(e.target.value)}
                placeholder="e.g. Homemade pickles, bakery, local veggies"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#1F2937] mb-1">
                Town / Area
              </label>
              <input
                type="text"
                required
                value={reqVillage}
                onChange={(e) => setReqVillage(e.target.value)}
                placeholder="e.g. Chumoukedima, Nagaland"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#1F2937] mb-1">Owner Name</label>
              <input
                type="text"
                required
                value={reqName}
                onChange={(e) => setReqName(e.target.value)}
                placeholder="Full name"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#1F2937] mb-1">
                10-digit WhatsApp
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                value={reqPhone}
                onChange={(e) => setReqPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="9862XXXXXX"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              />
            </div>

            {reqErr && (
              <div
                role="alert"
                className="rounded-xl bg-[#FEE2E2] border-2 border-[#DC2626] p-4 text-base font-bold text-[#7F1D1D]"
              >
                {reqErr}
              </div>
            )}
            {reqSuccess && (
              <div
                role="status"
                className="rounded-xl bg-[#DCFCE7] border-2 border-[#16A34A] p-4 text-[#14532D] space-y-3"
              >
                <p className="flex items-start gap-2 text-base font-bold">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" />
                  <span>
                    Request Sent! Our team will review your shop and send your Invite Code shortly.
                  </span>
                </p>
                <p className="text-xs font-semibold text-[#14532D]">
                  Name: {reqName} · Phone: {reqPhone} · Village: {reqVillage}
                </p>
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setMode('create')}
                    className="inline-flex w-full min-h-[48px] items-center justify-center rounded-xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534]"
                  >
                    Already have an Invite Code? Activate Shop
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    className="inline-flex w-full min-h-[48px] items-center justify-center rounded-xl bg-white px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7]"
                  >
                    Back to Home
                  </button>
                  <p className="text-xs font-medium text-[#14532D]">
                    Once approved, you will receive an invite link that opens Step 2 automatically.
                  </p>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={reqSubmitting || reqCooldown}
              className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white shadow-sm disabled:opacity-70"
            >
              {reqSubmitting
                ? 'Sending...'
                : reqCooldown
                ? '✅ Request Sent'
                : 'Send Invite Request'}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <div>
              <label htmlFor="join-invite" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Invite Code
              </label>
              <input
                id="join-invite"
                type="text"
                required
                value={inviteCode}
                onChange={(e) => {
                  const next = e.target.value.toUpperCase();
                  setInviteCode(next);
                  if (appliedUrlCode && next.trim() !== appliedUrlCode) {
                    setAppliedUrlCode(null);
                  }
                }}
                placeholder="e.g. MS-123456 or TRIBAL-01"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base font-bold text-[#1F2937]"
              />
              {inviteLookupStatus === 'loading' && (
                <p className="mt-1.5 text-xs font-medium text-[#57534E]">
                  Checking invite code…
                </p>
              )}
              {inviteLookupStatus === 'prefilled' && (
                <div
                  role="status"
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] px-3 py-1.5 text-xs font-bold text-[#15803D]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Approved invite found — details pre-filled</span>
                </div>
              )}
              {appliedUrlCode && inviteLookupStatus !== 'prefilled' && (
                <div
                  role="status"
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] px-3 py-1.5 text-xs font-bold text-[#15803D]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Code {appliedUrlCode} applied</span>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="join-owner" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Owner Name
              </label>
              <input
                id="join-owner"
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Seller full name"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              />
            </div>

            <div>
              <label htmlFor="join-name" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Shop Name
              </label>
              <input
                id="join-name"
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="e.g. Tribal Harvest - Chumoukedima"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              />
            </div>

            {/* Optional Shop Photo */}
            <div className="space-y-2 rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3]">
              <label className="block text-sm font-semibold text-[#1F2937]">
                Shop Photo <span className="text-xs font-normal text-[#57534E]">(optional)</span>
              </label>

              <div className="flex items-center gap-3">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full bg-[#ECFDF5] border border-[#BBF7D0] flex items-center justify-center">
                  {shopPhoto ? (
                    <img
                      src={shopPhoto}
                      alt={shopName || 'Shop photo preview'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-lg font-extrabold text-[#15803D]">
                      {(shopName.trim() || 'TH')
                        .split(/\s+/)
                        .map((w) => w[0] || '')
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 flex flex-wrap gap-2">
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3.5 text-xs font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]">
                    <Upload className="h-4 w-4 shrink-0" />
                    <span>{photoCompressing ? 'Compressing...' : 'Choose Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      className="sr-only"
                      onChange={(e) => {
                        void handleShopPhotoPick(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {shopPhoto && (
                    <button
                      type="button"
                      onClick={() => setShopPhoto('')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-white px-3 text-xs font-bold text-[#991B1B] border border-[#FECACA]"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[11px] font-medium text-[#57534E]">
                Shop front / stall / logo - Customers trust shops with photo. Example: Tribal
                Harvest, Chumoukedima
              </p>
              {!shopPhoto && (
                <p className="text-[11px] font-semibold text-[#15803D]">
                  You can add photo later in My Profile
                </p>
              )}
              {photoError && (
                <p role="alert" className="text-xs font-bold text-[#991B1B]">
                  {photoError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="join-slug" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Shop Slug (your shop link)
              </label>
              <input
                id="join-slug"
                type="text"
                required
                value={slug}
                onChange={(e) => {
                  setSlugEditedManually(true);
                  setSlug(toSlug(e.target.value));
                }}
                placeholder="your-shop-name"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              />
              <p className="mt-1 text-xs text-[#57534E] break-all">
                /shop/{slug || 'your-shop-name'}
              </p>
              {slugStatus === 'checking' && (
                <p className="mt-1 text-xs font-medium text-[#57534E]">Checking availability...</p>
              )}
              {slugStatus === 'available' && (
                <p className="mt-1 text-xs font-bold text-[#15803D]">Available!</p>
              )}
              {slugStatus === 'taken' && (
                <p role="alert" className="mt-1 text-xs font-bold text-[#991B1B]">
                  Taken, try another
                </p>
              )}
              {slugError && (
                <p role="alert" className="mt-1 text-xs font-bold text-[#991B1B]">
                  {slugError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="join-village" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Village / Town
              </label>
              <input
                id="join-village"
                type="text"
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                placeholder="e.g. Chumoukedima"
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              />
            </div>

            <div>
              <label htmlFor="join-type" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Shop Type
              </label>
              <select
                id="join-type"
                value={shopType}
                onChange={(e) => setShopType(e.target.value as ShopType)}
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
              >
                {SHOP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {isFoodShop && (
              <div className="rounded-2xl bg-[#FEF3C7] p-3.5 border border-[#FDE68A] space-y-2">
                <p className="text-xs font-extrabold text-[#92400E]">
                  Food Safety / FSSAI Checklist (required)
                </p>
                {[
                  { key: 'cleanKitchen', label: 'Clean kitchen & safe storage' },
                  { key: 'freshStock', label: 'Fresh stock prepared cleanly' },
                  { key: 'expiryDate', label: 'Expiry / date on packet' },
                  { key: 'noStale', label: 'No stale or spoiled food' },
                ].map((c) => (
                  <label key={c.key} className="flex items-center gap-2 text-xs font-semibold text-[#1F2937]">
                    <input
                      type="checkbox"
                      checked={fssaiChecks[c.key as keyof typeof fssaiChecks]}
                      onChange={(e) =>
                        setFssaiChecks((prev) => ({ ...prev, [c.key]: e.target.checked }))
                      }
                      className="h-4 w-4 accent-[#15803D]"
                    />
                    <span>{c.label}</span>
                  </label>
                ))}
                <input
                  type="text"
                  value={fssaiNumber}
                  onChange={(e) => setFssaiNumber(e.target.value)}
                  placeholder="FSSAI Number (optional — shows ✅ FSSAI badge)"
                  className="w-full min-h-[44px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
                />
              </div>
            )}

            <div>
              <label htmlFor="join-wa" className="block text-sm font-semibold text-[#1F2937] mb-1">
                WhatsApp Number (10-digit Indian)
              </label>
              <div className="flex items-center gap-2">
                <span className="inline-flex min-h-[48px] shrink-0 items-center rounded-xl bg-[#EFE9DF] px-3 text-base font-bold text-[#1C1917] border border-[#DDD5C7]">
                  +91
                </span>
                <input
                  id="join-wa"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  value={whatsapp10}
                  onChange={(e) => setWhatsapp10(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9862XXXXXX"
                  className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="join-pass" className="block text-sm font-semibold text-[#1F2937] mb-1">
                Seller Dashboard Password (min 6 characters)
              </label>
              <div className="flex gap-2">
                <input
                  id="join-pass"
                  type={showPassword ? 'text' : 'password'}
                  minLength={6}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Set your Seller Dashboard password"
                  className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3]">
              <p className="text-sm font-semibold text-[#1F2937]">Choose Plan</p>
              <div className="grid grid-cols-1 gap-2">
                {(['Free', 'Premium', 'Gold'] as PlanTier[]).map((tier) => {
                  const active = selectedPlan === tier;
                  const limit = PLAN_LIMITS[tier];
                  const label = PLAN_LABELS[tier];
                  const priceLine =
                    tier === 'Free'
                      ? '₹99 for 6 mo (then ₹99 / 3 mo)'
                      : tier === 'Premium'
                      ? '₹199 for 6 mo (then ₹199 / 3 mo)'
                      : '₹499 for 6 mo (then ₹499 / 3 mo)';
                  const desc =
                    tier === 'Free'
                      ? `Up to ${limit} products · 10 Status/mo · 10 Order Kits/mo · 15 Ask MyShop/mo`
                      : tier === 'Premium'
                      ? `Up to ${limit} products · 20 Status/mo · 30 Order Kits/mo · 60 Ask MyShop/mo · Shop DP · Silver Badge`
                      : `Up to ${limit} products · Unlimited tools · Shop DP · Gold Badge + Verified by Tribal Harvest`;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setSelectedPlan(tier)}
                      aria-pressed={active}
                      className={`flex min-h-[56px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${
                        active
                          ? 'border-[#15803D] bg-[#ECFDF5] ring-2 ring-[#15803D]/20'
                          : 'border-[#DDD5C7] bg-white hover:bg-[#EFE9DF]/60'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-extrabold text-[#1F2937]">
                          {label}{' '}
                          <span className="text-xs font-bold text-[#15803D]">· {priceLine}</span>
                        </span>
                        <span className="block text-[11px] font-medium text-[#57534E]">{desc}</span>
                      </span>
                      <span
                        className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                          active
                            ? 'border-[#15803D] bg-[#15803D]'
                            : 'border-[#DDD5C7] bg-white'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              {selectedPlan !== 'Free' && (
                <p className="text-[11px] font-medium text-[#57534E]">
                  Your shop starts on Basic while Tribal Harvest / Dominion HQ confirms your{' '}
                  {PLAN_LABELS[selectedPlan]} plan activation on WhatsApp.
                </p>
              )}
            </div>

            <label className="flex items-start gap-2.5 rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] text-xs font-semibold text-[#1F2937]">
              <input
                type="checkbox"
                checked={agreeTerms}
                onChange={(e) => setAgreeTerms(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-[#15803D]"
              />
              <span>
                I Agree to{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('/terms')}
                  className="font-bold text-[#15803D] underline"
                >
                  MyShop Terms &amp; Banned Items Rules
                </button>
                .
              </span>
            </label>

            {formError && (
              <div
                role="alert"
                className="rounded-xl bg-[#FEE2E2] border-2 border-[#DC2626] p-4 text-base font-bold text-[#7F1D1D]"
              >
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || slugStatus === 'taken'}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Creating Shop...'
                  : selectedPlan === 'Free'
                  ? 'Create My Free Shop'
                  : `Create Shop (${PLAN_LABELS[selectedPlan]})`}
              </span>
              <ArrowRight className="h-5 w-5" />
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7]"
        >
          Back to Home
        </button>
      </section>

      <div className="mt-4">
        <DonateCard />
      </div>
      <SiteFooter onJoinClick={() => onNavigate('/join')} onTermsClick={() => onNavigate('/terms')} />
    </main>
  );
}
