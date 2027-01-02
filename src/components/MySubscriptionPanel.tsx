import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Landmark,
  Mail,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  PlatformBillingSettings,
  ShopSubscriptionData,
  getPlatformBillingSettings,
  getShopSubscriptionAdmin,
  submitShopPaymentClaim,
  submitSkyHeroPinClaim,
} from '../lib/shopService';
import { PLAN_LABELS, PlanTier } from '../types';

interface MySubscriptionPanelProps {
  shopId: string | null;
  shopSlug: string;
  shopName: string;
  adminPassword: string;
  currentPlan: PlanTier;
  fallbackRenewalDate?: string | null;
  initialOpenPicker?: boolean;
  onPickerOpened?: () => void;
}

interface TierSpec {
  id: PlanTier;
  name: string;
  amount: number;
  tagline: string;
  badge?: string;
  features: string[];
}

const TIER_SPECS: TierSpec[] = [
  {
    id: 'Free',
    name: 'Basic',
    amount: 99,
    tagline: 'Our introductory plan',
    features: [
      'Up to 4 products',
      '10 Status cards / month',
      '10 Order Kits / month',
      '15 Ask MyShop questions / month',
    ],
  },
  {
    id: 'Premium',
    name: 'Premium',
    amount: 199,
    tagline: 'Everything in Basic, and:',
    badge: 'Most Popular',
    features: [
      '2× products (up to 8)',
      '4× Ask MyShop (60 / month)',
      '3× Order Kits (30 / month) & 20 Status cards / month',
      'Personalized Shop DP & Silver Badge',
    ],
  },
  {
    id: 'Gold',
    name: 'Gold',
    amount: 499,
    tagline: 'Everything in Premium, and:',
    features: [
      'Up to 25 products',
      'Unlimited Status cards, Order Kits & Ask MyShop',
      'Personalized Shop DP',
      'Gold Badge + Verified by Tribal Harvest',
    ],
  },
];

interface HeroPinPackage {
  days: number;
  amount: number;
  title: string;
  subtitle: string;
  popular?: boolean;
}

const HERO_PIN_PACKAGES: HeroPinPackage[] = [
  {
    days: 3,
    amount: 49,
    title: '3 Days — ₹49',
    subtitle: 'Weekend / Fresh Batch Boost',
  },
  {
    days: 15,
    amount: 199,
    title: '15 Days — ₹199',
    subtitle: 'Fortnight Promo',
    popular: true,
  },
  {
    days: 30,
    amount: 299,
    title: '30 Days — ₹299',
    subtitle: 'Full-Month Flagship Billboard',
  },
];

function formatIstDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function addSixMonthsIso(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  d.setMonth(d.getMonth() + 6);
  return d.toISOString();
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      return true;
    } catch {
      return false;
    }
  }
}

function buildUpiDeepLink(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  return `upi://pay?pa=${encodeURIComponent(params.upiId.trim())}&pn=${encodeURIComponent(
    params.payeeName || 'MyShop'
  )}&am=${params.amount}&cu=INR&tn=${encodeURIComponent(params.note)}`;
}

async function downloadQrImage(url: string, filename: string): Promise<void> {
  try {
    if (url.startsWith('data:')) {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    const res = await fetch(url);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function MySubscriptionPanel({
  shopId,
  shopSlug,
  shopName,
  adminPassword,
  currentPlan,
  fallbackRenewalDate = null,
  initialOpenPicker = false,
  onPickerOpened,
}: MySubscriptionPanelProps) {
  const [sub, setSub] = useState<ShopSubscriptionData>({
    plan: currentPlan,
    activatedAt: null,
    introEndsAt: null,
    renewalDate: fallbackRenewalDate,
    platformStatus: 'active',
    pendingPaymentUtr: null,
    pendingPaymentPlan: null,
    pendingPaymentAmount: null,
    pendingPaymentAt: null,
  });

  const [pickerOpen, setPickerOpen] = useState<boolean>(initialOpenPicker);
  const [selectedTier, setSelectedTier] = useState<PlanTier>(
    currentPlan === 'Free' ? 'Premium' : currentPlan === 'Premium' ? 'Gold' : 'Gold'
  );
  const [paymentOpen, setPaymentOpen] = useState<boolean>(false);
  const [billing, setBilling] = useState<PlatformBillingSettings | null>(null);
  const [bankOpen, setBankOpen] = useState<boolean>(false);

  const [utr, setUtr] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [payError, setPayError] = useState<string>('');
  const [submittedClaim, setSubmittedClaim] = useState<{
    utr: string;
    planLabel: string;
    amount: number;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Pin to SKY Hero spotlight state
  const [heroModalOpen, setHeroModalOpen] = useState<boolean>(false);
  const [selectedHeroPkg, setSelectedHeroPkg] = useState<HeroPinPackage>(HERO_PIN_PACKAGES[1]);
  const [heroPaymentStep, setHeroPaymentStep] = useState<boolean>(false);
  const [heroBankOpen, setHeroBankOpen] = useState<boolean>(false);
  const [heroUtr, setHeroUtr] = useState<string>('');
  const [heroSubmitting, setHeroSubmitting] = useState<boolean>(false);
  const [heroError, setHeroError] = useState<string>('');
  const [heroSubmitted, setHeroSubmitted] = useState<{
    utr: string;
    days: number;
    amount: number;
  } | null>(null);

  const loadSubscription = useCallback(async () => {
    if (!shopId || !adminPassword) return;
    const res = await getShopSubscriptionAdmin(shopId, adminPassword);
    if (res.ok) {
      setSub(res.data);
    }
  }, [shopId, adminPassword]);

  useEffect(() => {
    void loadSubscription();
  }, [loadSubscription]);

  useEffect(() => {
    if (initialOpenPicker) {
      setPickerOpen(true);
      setPaymentOpen(false);
      setSubmittedClaim(null);
      setSelectedTier(currentPlan === 'Free' ? 'Premium' : 'Gold');
      onPickerOpened?.();
    }
  }, [initialOpenPicker, currentPlan, onPickerOpened]);

  const openPaymentSheet = async (tier: PlanTier) => {
    setSelectedTier(tier);
    setPayError('');
    setSubmittedClaim(null);
    setPaymentOpen(true);
    if (!billing) {
      const settings = await getPlatformBillingSettings();
      setBilling(settings);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    if (!value) return;
    const ok = await copyText(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    }
  };

  const activeTier = TIER_SPECS.find((t) => t.id === sub.plan) || TIER_SPECS[0];
  const viewedTier = TIER_SPECS.find((t) => t.id === selectedTier) || TIER_SPECS[1];

  const renewalMs = sub.renewalDate ? new Date(sub.renewalDate).getTime() : NaN;
  const isRenewalDue =
    sub.platformStatus === 'paused_billing' ||
    (Number.isFinite(renewalMs) && renewalMs <= Date.now() + 7 * 24 * 60 * 60 * 1000);

  const effectiveIntroEnd = sub.introEndsAt || addSixMonthsIso(sub.activatedAt);
  const introEndMs = effectiveIntroEnd ? new Date(effectiveIntroEnd).getTime() : NaN;
  const inIntroPeriod = Number.isFinite(introEndMs) && introEndMs > Date.now();

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopId) return;
    setPayError('');
    if (utr.trim().length < 6) {
      setPayError('Please enter your valid UPI UTR / Transaction Reference number.');
      return;
    }
    setSubmitting(true);
    const res = await submitShopPaymentClaim({
      shopId,
      adminPassword,
      requestedPlan: viewedTier.name,
      amount: viewedTier.amount,
      utr,
      note,
    });
    setSubmitting(false);
    if (!res.ok) {
      setPayError(res.error);
      return;
    }
    setSub((prev) => ({
      ...prev,
      pendingPaymentUtr: res.utr,
      pendingPaymentPlan: viewedTier.name,
      pendingPaymentAmount: viewedTier.amount,
      pendingPaymentAt: res.submittedAt,
    }));
    setSubmittedClaim({
      utr: res.utr,
      planLabel: viewedTier.name,
      amount: viewedTier.amount,
    });
    setUtr('');
    setNote('');
  };

  const openHeroModal = async () => {
    setHeroPaymentStep(false);
    setHeroError('');
    setHeroSubmitted(null);
    setHeroModalOpen(true);
    if (!billing) {
      const settings = await getPlatformBillingSettings();
      setBilling(settings);
    }
  };

  const handleSubmitHeroClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopId) return;
    setHeroError('');
    if (heroUtr.trim().length < 6) {
      setHeroError('Please enter your valid UPI UTR / Transaction Reference number.');
      return;
    }
    setHeroSubmitting(true);
    const res = await submitSkyHeroPinClaim({
      shopId,
      adminPassword,
      days: selectedHeroPkg.days,
      amount: selectedHeroPkg.amount,
      utr: heroUtr,
    });
    setHeroSubmitting(false);
    if (!res.ok) {
      setHeroError(res.error);
      return;
    }
    setSub((prev) => ({
      ...prev,
      pendingHeroPinUtr: res.utr,
      pendingHeroPinDays: selectedHeroPkg.days,
      pendingHeroPinAmount: selectedHeroPkg.amount,
    }));
    setHeroSubmitted({
      utr: res.utr,
      days: selectedHeroPkg.days,
      amount: selectedHeroPkg.amount,
    });
    setHeroUtr('');
  };

  const isHeroPinnedLive = (() => {
    if (!sub.pinToSkyHero || !sub.skyHeroPinnedUntil) return false;
    const until = new Date(sub.skyHeroPinnedUntil).getTime();
    if (!Number.isFinite(until)) return false;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return until >= todayStart.getTime();
  })();

  const supportEmail = billing?.supportEmail || 'hornbillaistudio@gmail.com';
  const heroMailtoHref = heroSubmitted
    ? `mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent(
        `SKY Hero Pin Verification — ${shopName} (${shopSlug})`
      )}&body=${encodeURIComponent(
        `Hello Dominion HQ,\n\nI submitted a Hero Pin payment for verification:\n- Shop: ${shopName}\n- Slug: ${shopSlug}\n- Package: ${heroSubmitted.days} Days\n- Amount: ₹${heroSubmitted.amount}\n- UPI UTR / Ref: ${heroSubmitted.utr}\n\nThank you!`
      )}`
    : `mailto:${encodeURIComponent(supportEmail)}`;
  const mailtoHref = submittedClaim
    ? `mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent(
        `Billing Verification — ${shopName} (${shopSlug})`
      )}&body=${encodeURIComponent(
        `Hello Dominion HQ,\n\nI submitted a payment for verification:\n- Shop: ${shopName}\n- Slug: ${shopSlug}\n- Requested Plan: ${submittedClaim.planLabel}\n- Amount: ₹${submittedClaim.amount}\n- UPI UTR / Ref: ${submittedClaim.utr}\n\nThank you!`
      )}`
    : `mailto:${encodeURIComponent(supportEmail)}`;

  return (
    <>
      {/* 1. Manage Your Subscription Summary Card */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#57534E]">
              My Subscription
            </p>
            <h2 className="mt-0.5 text-lg font-extrabold text-[#1F2937] flex items-center gap-1.5">
              <span>{PLAN_LABELS[sub.plan] || sub.plan}</span>
              {sub.plan === 'Gold' && (
                <Award className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
              )}
              {sub.plan === 'Premium' && (
                <Award className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
              )}
            </h2>
            <p className="text-xs font-semibold text-[#15803D]">
              ₹{activeTier.amount}{' '}
              {inIntroPeriod ? '/ 6 months intro' : '/ 3 months'}
            </p>
          </div>
          {isRenewalDue && (
            <span className="shrink-0 rounded-full bg-[#FEF3C7] px-2.5 py-1 text-[10px] font-extrabold text-[#92400E] border border-[#F59E0B]">
              Renewal Due
            </span>
          )}
        </div>

        <div className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#57534E]">Activated on</span>
            <span className="font-bold text-[#1F2937]">{formatIstDate(sub.activatedAt)}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#57534E]">Introductory rate valid until</span>
            <span className="font-bold text-[#1F2937]">{formatIstDate(effectiveIntroEnd)}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#57534E]">Next billing cycle starts on</span>
            <span className="font-bold text-[#1F2937]">
              {formatIstDate(sub.renewalDate)}{' '}
              <span className="text-[#57534E] font-semibold">(₹{activeTier.amount} / 3 mo)</span>
            </span>
          </div>
        </div>

        {sub.pendingPaymentUtr && (
          <div
            role="status"
            className="rounded-2xl bg-[#FEF3C7] px-3 py-2.5 border border-[#FDE68A] text-xs font-extrabold text-[#92400E]"
          >
            Payment Pending Verification · UTR: {sub.pendingPaymentUtr}
            {sub.pendingPaymentPlan ? ` (${sub.pendingPaymentPlan})` : ''}
          </div>
        )}

        {sub.invite_code && (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#FAF7F2] px-3 py-2 border border-[#E6DFD3]">
            <div className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wide text-[#78716C]">
                Shop Recovery Code
              </span>
              <span className="block font-mono text-xs font-extrabold text-[#1F2937] truncate">
                {sub.invite_code}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy('recovery-code', sub.invite_code || '')}
              className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1 rounded-xl bg-[#EFE9DF] px-2.5 text-[11px] font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
            >
              {copiedKey === 'recovery-code' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#15803D]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setSelectedTier(isRenewalDue ? sub.plan : sub.plan === 'Free' ? 'Premium' : 'Gold');
            setPaymentOpen(false);
            setSubmittedClaim(null);
            setPickerOpen(true);
          }}
          className="flex w-full min-h-[48px] items-center justify-between rounded-2xl bg-[#EFE9DF] px-4 text-sm font-extrabold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
        >
          <span>{isRenewalDue ? 'Renew Plan' : 'Upgrade / Manage Subscription'}</span>
          <ChevronRight className="h-4 w-4 text-[#57534E]" />
        </button>
      </section>

      {/* Paid "Pin Shop to DOMINION SKY Hero" Card */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-start gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309] border border-[#FCD34D]">
            <Sparkles className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-[#1F2937]">
              Pin Shop to DOMINION SKY Hero
            </h3>
            <p className="text-xs text-[#57534E]">
              Feature your shop at the top of DOMINION SKY for more local buyers.
            </p>
          </div>
        </div>

        {isHeroPinnedLive && (
          <div className="rounded-2xl bg-[#FEF3C7] px-3 py-2 border border-[#F59E0B] text-xs font-extrabold text-[#92400E] flex items-center gap-1.5">
            <Award className="h-4 w-4 shrink-0 text-[#D97706]" />
            <span>Live on SKY Hero until {formatIstDate(sub.skyHeroPinnedUntil)}</span>
          </div>
        )}

        {sub.pendingHeroPinUtr && (
          <div
            role="status"
            className="rounded-2xl bg-[#FFFBEB] px-3 py-2 border border-[#FDE68A] text-xs font-extrabold text-[#92400E]"
          >
            Hero Pin Payment Pending Verification · UTR: {sub.pendingHeroPinUtr}
          </div>
        )}

        {!isHeroPinnedLive && (
          <button
            type="button"
            onClick={() => void openHeroModal()}
            className="flex w-full min-h-[48px] items-center justify-between rounded-2xl bg-[#FFFBEB] px-4 text-sm font-extrabold text-[#92400E] border-2 border-[#F59E0B] transition hover:bg-[#FEF3C7]"
          >
            <span>Pin to SKY Hero — from ₹49</span>
            <ChevronRight className="h-4 w-4 text-[#B45309]" />
          </button>
        )}
      </section>

      {/* Pin to SKY Hero 3-Package Selector & Payment Modal */}
      {heroModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="hero-pin-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3"
          onClick={() => setHeroModalOpen(false)}
        >
          <div
            className="w-full max-w-[440px] rounded-3xl bg-white p-5 shadow-2xl border border-[#E6DFD3] space-y-4 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="hero-pin-title" className="text-lg font-extrabold text-[#1F2937]">
                  {heroPaymentStep
                    ? `Pay ₹${selectedHeroPkg.amount} · ${selectedHeroPkg.days} Days`
                    : 'Pin to DOMINION SKY Hero'}
                </h2>
                <p className="text-xs text-[#57534E]">
                  {heroPaymentStep
                    ? 'Privacy-first UPI / Bank transfer verified by Dominion HQ.'
                    : 'Pick a spotlight duration for your shop.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHeroModalOpen(false)}
                aria-label="Close Hero Pin modal"
                className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!heroPaymentStep ? (
              <div className="space-y-2.5">
                {HERO_PIN_PACKAGES.map((pkg) => {
                  const active = selectedHeroPkg.days === pkg.days;
                  return (
                    <button
                      key={pkg.days}
                      type="button"
                      onClick={() => {
                        setSelectedHeroPkg(pkg);
                        setHeroPaymentStep(true);
                      }}
                      className={`flex w-full min-h-[64px] items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left transition ${
                        active || pkg.popular
                          ? 'border-[#F59E0B] bg-[#FFFBEB] hover:bg-[#FEF3C7]'
                          : 'border-[#E6DFD3] bg-[#FAF7F2] hover:bg-[#EFE9DF]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold text-[#1F2937]">{pkg.title}</span>
                          {pkg.popular && (
                            <span className="rounded-full bg-[#B45309] px-2 py-0.5 text-[10px] font-extrabold text-white">
                              Popular
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-medium text-[#57534E]">{pkg.subtitle}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#57534E]" />
                    </button>
                  );
                })}
              </div>
            ) : heroSubmitted ? (
              <div className="space-y-3 text-center">
                <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h3 className="text-base font-extrabold text-[#1F2937]">
                  Hero Pin payment submitted!
                </h3>
                <p className="text-xs leading-relaxed text-[#57534E]">
                  Hero Pin payment submitted! Dominion HQ will verify your UTR (
                  <strong className="text-[#1F2937]">{heroSubmitted.utr}</strong>) and pin your shop
                  to DOMINION SKY Hero. For any billing questions, email{' '}
                  <strong className="text-[#1F2937]">{supportEmail}</strong>.
                </p>

                <a
                  href={heroMailtoHref}
                  className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white"
                >
                  <Mail className="h-4 w-4 shrink-0" />
                  <span>Email Billing Receipt ({supportEmail})</span>
                </a>

                <button
                  type="button"
                  onClick={() => setHeroModalOpen(false)}
                  className="inline-flex w-full min-h-[44px] items-center justify-center rounded-2xl bg-[#EFE9DF] text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmitHeroClaim(e)} className="space-y-3">
                <div className="flex items-center justify-between rounded-2xl bg-[#FFFBEB] px-3.5 py-2.5 border border-[#F59E0B] text-xs">
                  <span className="font-bold text-[#92400E]">
                    SKY Hero Pin · {selectedHeroPkg.days} Days
                  </span>
                  <span className="text-base font-extrabold text-[#B45309]">
                    ₹{selectedHeroPkg.amount}
                  </span>
                </div>

                {/* Live Platform Billing UPI QR + Copy ID */}
                <div className="rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3] space-y-2.5 text-center">
                  {billing?.upiQrUrl ? (
                    <div className="space-y-2">
                      <img
                        src={billing.upiQrUrl}
                        alt="Platform UPI QR Code"
                        className="mx-auto h-40 w-40 rounded-xl border border-[#DDD5C7] bg-white object-contain p-1"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void downloadQrImage(
                            billing.upiQrUrl,
                            `myshop-upi-qr-hero-${selectedHeroPkg.days}d.png`
                          )
                        }
                        className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg bg-white px-3 text-[11px] font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#EFE9DF]"
                      >
                        <Download className="h-3.5 w-3.5 text-[#15803D]" />
                        <span>Save QR</span>
                      </button>
                    </div>
                  ) : (
                    <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-2xl bg-white border border-[#DDD5C7] text-[#57534E]">
                      <QrCode className="h-12 w-12" />
                    </div>
                  )}

                  {billing?.payeeName && (
                    <p className="text-xs font-bold text-[#1F2937]">{billing.payeeName}</p>
                  )}

                  {billing?.upiId ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 border border-[#DDD5C7]">
                      <span className="truncate font-mono text-xs font-bold text-[#1F2937]">
                        {billing.upiId}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy('hero-upi', billing.upiId)}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-[#EFE9DF] px-2.5 text-[11px] font-bold text-[#1C1917]"
                      >
                        {copiedKey === 'hero-upi' ? (
                          <Check className="h-3.5 w-3.5 text-[#15803D]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === 'hero-upi' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] font-medium text-[#57534E]">
                      UPI details are managed by HQ. Email{' '}
                      <strong className="text-[#1F2937]">{supportEmail}</strong> for payment help.
                    </p>
                  )}
                </div>

                {/* 1-Tap UPI App Deep Link */}
                {billing?.upiId && (
                  <div className="space-y-1.5">
                    <a
                      href={buildUpiDeepLink({
                        upiId: billing.upiId,
                        payeeName: billing.payeeName || 'MyShop',
                        amount: selectedHeroPkg.amount,
                        note: `SKY Hero Pin ${selectedHeroPkg.days}d - ${shopSlug}`,
                      })}
                      className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#166534]"
                    >
                      <Smartphone className="h-4 w-4 shrink-0" />
                      <span>Pay ₹{selectedHeroPkg.amount} via UPI App</span>
                    </a>
                    <p className="text-center text-[11px] leading-snug text-[#57534E]">
                      Opens GPay, PhonePe, Paytm, or BHIM on mobile. After paying, paste your
                      12-digit UTR below.
                    </p>
                  </div>
                )}

                {/* Collapsible Bank Details */}
                {(billing?.bankName || billing?.accountNumber || billing?.ifscCode) && (
                  <div className="rounded-2xl bg-[#FAF7F2] border border-[#E6DFD3] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setHeroBankOpen((o) => !o)}
                      className="flex w-full min-h-[44px] items-center justify-between px-3.5 text-xs font-bold text-[#1F2937]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Landmark className="h-4 w-4 text-[#15803D]" />
                        <span>Bank Transfer Details</span>
                      </span>
                      {heroBankOpen ? (
                        <ChevronUp className="h-4 w-4 text-[#57534E]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#57534E]" />
                      )}
                    </button>
                    {heroBankOpen && (
                      <div className="px-3.5 pb-3 space-y-1.5 text-xs border-t border-[#E6DFD3] pt-2">
                        {billing.bankName && (
                          <p className="text-[#57534E]">
                            Bank: <strong className="text-[#1F2937]">{billing.bankName}</strong>
                          </p>
                        )}
                        {billing.accountNumber && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#57534E]">
                              A/C: <strong className="font-mono text-[#1F2937]">{billing.accountNumber}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy('hero-acct', billing.accountNumber)}
                              className="text-[11px] font-bold text-[#15803D]"
                            >
                              {copiedKey === 'hero-acct' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        )}
                        {billing.ifscCode && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#57534E]">
                              IFSC: <strong className="font-mono text-[#1F2937]">{billing.ifscCode}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy('hero-ifsc', billing.ifscCode)}
                              className="text-[11px] font-bold text-[#15803D]"
                            >
                              {copiedKey === 'hero-ifsc' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label htmlFor="hero-utr" className="block text-xs font-bold text-[#1F2937] mb-1">
                    UPI UTR / Transaction Reference Number *
                  </label>
                  <input
                    id="hero-utr"
                    type="text"
                    required
                    value={heroUtr}
                    onChange={(e) => setHeroUtr(e.target.value.toUpperCase())}
                    placeholder="e.g. 412345678901"
                    className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base font-bold text-[#1F2937]"
                  />
                </div>

                {heroError && (
                  <p role="alert" className="text-xs font-bold text-[#991B1B]">
                    {heroError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={heroSubmitting}
                  className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-sm font-extrabold text-white shadow-sm disabled:opacity-60"
                >
                  {heroSubmitting ? 'Submitting…' : 'Submit Hero Pin Payment'}
                </button>

                <button
                  type="button"
                  onClick={() => setHeroPaymentStep(false)}
                  className="inline-flex w-full min-h-[40px] items-center justify-center text-xs font-bold text-[#57534E]"
                >
                  ← Back to Packages
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* 2. 3-Tab Segmented Plan Picker Modal (X/Grok-style) */}
      {pickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sub-picker-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full max-w-[440px] rounded-3xl bg-white p-5 shadow-2xl border border-[#E6DFD3] space-y-4 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="sub-picker-title" className="text-lg font-extrabold text-[#1F2937]">
                  {paymentOpen ? `Pay for ${viewedTier.name}` : 'My Subscription'}
                </h2>
                <p className="text-xs text-[#57534E]">
                  {paymentOpen
                    ? 'Privacy-first UPI / Bank transfer verified by Dominion HQ.'
                    : 'Choose the right plan for your shop.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close subscription picker"
                className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!paymentOpen ? (
              <>
                {/* Segmented Pill Switcher: Basic | Premium | Gold */}
                <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#EFE9DF] p-1 border border-[#E6DFD3]">
                  {TIER_SPECS.map((tier) => {
                    const active = selectedTier === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setSelectedTier(tier.id)}
                        className={`min-h-[44px] rounded-xl text-xs font-extrabold transition ${
                          active
                            ? 'bg-[#1F2937] text-white shadow-sm'
                            : 'bg-transparent text-[#57534E] hover:text-[#1F2937]'
                        }`}
                      >
                        {tier.name}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Tier Card */}
                <div className="rounded-2xl bg-[#FAF7F2] p-4 border-2 border-[#E6DFD3] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xl font-extrabold text-[#1F2937] flex items-center gap-1.5">
                      <span>{viewedTier.name}</span>
                      {viewedTier.id === 'Gold' && (
                        <ShieldCheck className="h-5 w-5 text-[#15803D]" />
                      )}
                    </h3>
                    {viewedTier.badge && (
                      <span className="rounded-full bg-[#15803D] px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                        {viewedTier.badge}
                      </span>
                    )}
                  </div>

                  {/* Price Box */}
                  <div className="rounded-xl bg-white p-3 border border-[#E6DFD3]">
                    <p className="text-lg font-extrabold text-[#1F2937]">
                      ₹{viewedTier.amount}{' '}
                      <span className="text-xs font-bold text-[#57534E]">for 6 months</span>
                    </p>
                    <p className="text-xs font-medium text-[#57534E]">
                      then ₹{viewedTier.amount} every 3 months
                    </p>
                  </div>

                  <p className="text-xs font-bold text-[#1F2937]">{viewedTier.tagline}</p>

                  <ul className="space-y-2">
                    {viewedTier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2 text-xs text-[#1F2937]">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Bottom CTA */}
                {(() => {
                  const isCurrent = sub.plan === viewedTier.id;
                  if (isCurrent && !isRenewalDue) {
                    return (
                      <button
                        type="button"
                        disabled
                        className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#E6DFD3] px-4 text-sm font-bold text-[#57534E] cursor-not-allowed"
                      >
                        Your current plan
                      </button>
                    );
                  }
                  if (isCurrent && isRenewalDue) {
                    return (
                      <button
                        type="button"
                        onClick={() => void openPaymentSheet(viewedTier.id)}
                        className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#B45309] px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#92400E]"
                      >
                        Renew Now — ₹{viewedTier.amount}
                      </button>
                    );
                  }
                  return (
                    <button
                      type="button"
                      onClick={() => void openPaymentSheet(viewedTier.id)}
                      className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#166534]"
                    >
                      Upgrade to {viewedTier.name} — ₹{viewedTier.amount}
                    </button>
                  );
                })()}
              </>
            ) : submittedClaim ? (
              /* Confirmation Card after submitting UTR */
              <div className="space-y-3 text-center">
                <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h3 className="text-base font-extrabold text-[#1F2937]">
                  Payment submitted!
                </h3>
                <p className="text-xs leading-relaxed text-[#57534E]">
                  Dominion HQ will verify your UTR (
                  <strong className="text-[#1F2937]">{submittedClaim.utr}</strong>) and activate your{' '}
                  <strong className="text-[#1F2937]">{submittedClaim.planLabel}</strong> plan
                  shortly. For any billing questions, email{' '}
                  <strong className="text-[#1F2937]">{supportEmail}</strong>.
                </p>

                <a
                  href={mailtoHref}
                  className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white"
                >
                  <Mail className="h-4 w-4 shrink-0" />
                  <span>Email Billing Receipt ({supportEmail})</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentOpen(false);
                    setPickerOpen(false);
                  }}
                  className="inline-flex w-full min-h-[44px] items-center justify-center rounded-2xl bg-[#EFE9DF] text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
                >
                  Done
                </button>
              </div>
            ) : (
              /* 3. Privacy-First UPI / Bank Payment Sheet */
              <form onSubmit={(e) => void handleSubmitPayment(e)} className="space-y-3">
                <div className="flex items-center justify-between rounded-2xl bg-[#ECFDF5] px-3.5 py-2.5 border border-[#BBF7D0] text-xs">
                  <span className="font-bold text-[#15803D]">{viewedTier.name} Plan</span>
                  <span className="text-base font-extrabold text-[#15803D]">
                    ₹{viewedTier.amount}
                  </span>
                </div>

                {/* UPI QR + UPI ID */}
                <div className="rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3] space-y-2.5 text-center">
                  {billing?.upiQrUrl ? (
                    <div className="space-y-2">
                      <img
                        src={billing.upiQrUrl}
                        alt="Platform UPI QR Code"
                        className="mx-auto h-40 w-40 rounded-xl border border-[#DDD5C7] bg-white object-contain p-1"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void downloadQrImage(
                            billing.upiQrUrl,
                            `myshop-upi-qr-${viewedTier.name.toLowerCase()}.png`
                          )
                        }
                        className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg bg-white px-3 text-[11px] font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#EFE9DF]"
                      >
                        <Download className="h-3.5 w-3.5 text-[#15803D]" />
                        <span>Save QR</span>
                      </button>
                    </div>
                  ) : (
                    <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-2xl bg-white border border-[#DDD5C7] text-[#57534E]">
                      <QrCode className="h-12 w-12" />
                    </div>
                  )}

                  {billing?.payeeName && (
                    <p className="text-xs font-bold text-[#1F2937]">{billing.payeeName}</p>
                  )}

                  {billing?.upiId ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 border border-[#DDD5C7]">
                      <span className="truncate font-mono text-xs font-bold text-[#1F2937]">
                        {billing.upiId}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy('upi', billing.upiId)}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-[#EFE9DF] px-2.5 text-[11px] font-bold text-[#1C1917]"
                      >
                        {copiedKey === 'upi' ? (
                          <Check className="h-3.5 w-3.5 text-[#15803D]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === 'upi' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] font-medium text-[#57534E]">
                      UPI details are managed by HQ. Email{' '}
                      <strong className="text-[#1F2937]">{supportEmail}</strong> for payment help.
                    </p>
                  )}
                </div>

                {/* 1-Tap UPI App Deep Link */}
                {billing?.upiId && (
                  <div className="space-y-1.5">
                    <a
                      href={buildUpiDeepLink({
                        upiId: billing.upiId,
                        payeeName: billing.payeeName || 'MyShop',
                        amount: viewedTier.amount,
                        note: `MyShop ${viewedTier.name} - ${shopSlug}`,
                      })}
                      className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#166534]"
                    >
                      <Smartphone className="h-4 w-4 shrink-0" />
                      <span>Pay ₹{viewedTier.amount} via UPI App</span>
                    </a>
                    <p className="text-center text-[11px] leading-snug text-[#57534E]">
                      Opens GPay, PhonePe, Paytm, or BHIM on mobile. After paying, paste your
                      12-digit UTR below.
                    </p>
                  </div>
                )}

                {/* Collapsible Bank Transfer Details */}
                {(billing?.bankName || billing?.accountNumber || billing?.ifscCode) && (
                  <div className="rounded-2xl bg-[#FAF7F2] border border-[#E6DFD3] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setBankOpen((o) => !o)}
                      className="flex w-full min-h-[44px] items-center justify-between px-3.5 text-xs font-bold text-[#1F2937]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Landmark className="h-4 w-4 text-[#15803D]" />
                        <span>Bank Transfer Details</span>
                      </span>
                      {bankOpen ? (
                        <ChevronUp className="h-4 w-4 text-[#57534E]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#57534E]" />
                      )}
                    </button>
                    {bankOpen && (
                      <div className="px-3.5 pb-3 space-y-1.5 text-xs border-t border-[#E6DFD3] pt-2">
                        {billing.payeeName && (
                          <p className="text-[#57534E]">
                            Payee: <strong className="text-[#1F2937]">{billing.payeeName}</strong>
                          </p>
                        )}
                        {billing.bankName && (
                          <p className="text-[#57534E]">
                            Bank: <strong className="text-[#1F2937]">{billing.bankName}</strong>
                          </p>
                        )}
                        {billing.accountNumber && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#57534E]">
                              A/C: <strong className="font-mono text-[#1F2937]">{billing.accountNumber}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy('acct', billing.accountNumber)}
                              className="text-[11px] font-bold text-[#15803D]"
                            >
                              {copiedKey === 'acct' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        )}
                        {billing.ifscCode && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#57534E]">
                              IFSC: <strong className="font-mono text-[#1F2937]">{billing.ifscCode}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy('ifsc', billing.ifscCode)}
                              className="text-[11px] font-bold text-[#15803D]"
                            >
                              {copiedKey === 'ifsc' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label htmlFor="pay-utr" className="block text-xs font-bold text-[#1F2937] mb-1">
                    UPI UTR / Transaction Reference Number *
                  </label>
                  <input
                    id="pay-utr"
                    type="text"
                    required
                    value={utr}
                    onChange={(e) => setUtr(e.target.value.toUpperCase())}
                    placeholder="e.g. 412345678901"
                    className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base font-bold text-[#1F2937]"
                  />
                </div>

                <div>
                  <label htmlFor="pay-note" className="block text-xs font-semibold text-[#57534E] mb-1">
                    Note (optional)
                  </label>
                  <input
                    id="pay-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Paid via GPay"
                    className="w-full min-h-[44px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-sm text-[#1F2937]"
                  />
                </div>

                {payError && (
                  <p role="alert" className="text-xs font-bold text-[#991B1B]">
                    {payError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-sm font-extrabold text-white shadow-sm disabled:opacity-60"
                >
                  {submitting ? 'Submitting…' : 'Submit Payment for Verification'}
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentOpen(false)}
                  className="inline-flex w-full min-h-[40px] items-center justify-center text-xs font-bold text-[#57534E]"
                >
                  ← Back to Plans
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
