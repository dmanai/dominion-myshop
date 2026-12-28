import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Landmark,
  Mail,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  PlatformBillingSettings,
  ShopSubscriptionData,
  getPlatformBillingSettings,
  getShopSubscriptionAdmin,
  submitShopPaymentClaim,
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

  const supportEmail = billing?.supportEmail || 'hornbillaistudio@gmail.com';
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
                    <img
                      src={billing.upiQrUrl}
                      alt="Platform UPI QR Code"
                      className="mx-auto h-40 w-40 rounded-xl border border-[#DDD5C7] bg-white object-contain p-1"
                    />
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
