import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Store,
} from 'lucide-react';
import { checkSlugAvailable, createShopInSupabase } from '../lib/shopService';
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

export function JoinShopPage({ onNavigate }: JoinShopPageProps) {
  const [shopName, setShopName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [slugStatus, setSlugStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [slugError, setSlugError] = useState('');

  const [whatsapp10, setWhatsapp10] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Auto-generate slug from shop name until edited manually
  useEffect(() => {
    if (!slugEditedManually) {
      setSlug(toSlug(shopName));
    }
  }, [shopName, slugEditedManually]);

  // Debounced availability check against Supabase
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = shopName.trim();
    const cleanSlug = toSlug(slug);
    const digits = whatsapp10.replace(/\D/g, '');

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
      setFormError('Admin password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    const res = await createShopInSupabase({
      shopName: cleanName,
      slug: cleanSlug,
      whatsapp10: digits,
      password,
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

  if (createdSlug) {
    const publicLink = `dominion-whatsapp-first.vercel.app/shop/${createdSlug}`;
    const adminPath = `/shop/${createdSlug}/admin`;

    const handleCopy = async () => {
      try {
        await navigator.clipboard.writeText(`https://${publicLink}`);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      } catch {
        const el = document.createElement('textarea');
        el.value = `https://${publicLink}`;
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      }
    };

    return (
      <main className="mx-auto w-full max-w-[440px] px-4 py-8 overflow-x-hidden">
        <section className="rounded-3xl bg-white p-6 shadow-sm border border-[#E6DFD3] space-y-4 text-center">
          <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
            <CheckCircle2 className="h-8 w-8" />
          </div>

          <h1 className="text-2xl font-extrabold text-[#1F2937]">Shop Created!</h1>

          <div className="rounded-2xl bg-[#FAF7F2] p-4 border border-[#E6DFD3] text-left space-y-2 text-sm">
            <p className="font-semibold text-[#57534E]">Your link:</p>
            <p className="font-extrabold text-[#15803D] break-all">{publicLink}</p>
            <p className="pt-2 font-semibold text-[#57534E]">Your Admin:</p>
            <p className="font-bold text-[#1F2937] break-all">{adminPath}</p>
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 text-base font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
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
              onClick={() => onNavigate(adminPath)}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-base font-bold text-white shadow-sm transition hover:bg-[#166534]"
            >
              <span>Go to My Admin</span>
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[440px] px-4 pt-6 pb-36 overflow-x-hidden">
      <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#E6DFD3]">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
            <Store className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-[#1F2937]">
              Create Your Shop in 1 Minute
            </h1>
            <p className="text-xs font-medium text-[#57534E]">
              Free WhatsApp-first shop for Nagaland businesses.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-3.5">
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
              placeholder="e.g. Dimapur Fresh Mart"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
            />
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
              placeholder="dimapur-fresh-mart"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#57534E] break-all">
              /shop/{slug || 'your-shop'}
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
                className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="join-pass" className="block text-sm font-semibold text-[#1F2937] mb-1">
              Admin Password (min 6 characters)
            </label>
            <div className="flex gap-2">
              <input
                id="join-pass"
                type={showPassword ? 'text' : 'password'}
                minLength={6}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Set your admin password"
                className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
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

          <div className="rounded-2xl bg-[#EFE9DF] px-4 py-3 border border-[#DDD5C7]">
            <p className="text-xs font-semibold text-[#57534E]">Selected Plan</p>
            <p className="text-sm font-extrabold text-[#1C1917]">Free (4 products)</p>
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-bold text-[#991B1B] border border-[#FECACA]"
            >
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || slugStatus === 'taken'}
            className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{submitting ? 'Creating Shop...' : 'Create My Free Shop'}</span>
            <ArrowRight className="h-5 w-5" />
          </button>
        </form>

        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="mt-3 inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
        >
          Back to Home
        </button>
      </section>
      <div className="mt-4">
        <DonateCard />
      </div>
      <SiteFooter onJoinClick={() => onNavigate('/join')} />
    </main>
  );
}
