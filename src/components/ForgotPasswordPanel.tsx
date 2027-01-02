import { useState } from 'react';
import { CheckCircle2, Mail, Send, X } from 'lucide-react';

interface ForgotPasswordPanelProps {
  shopName: string;
  shopSlug: string;
  initialContactNote?: string;
  onClose?: () => void;
}

const SUPPORT_EMAIL = 'hornbillaistudio@gmail.com';

export function ForgotPasswordPanel({
  shopName,
  shopSlug,
  initialContactNote = '',
  onClose,
}: ForgotPasswordPanelProps) {
  const [inviteCode, setInviteCode] = useState('');
  const [contactNote, setContactNote] = useState(initialContactNote);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [codeVerified, setCodeVerified] = useState(false);
  const [error, setError] = useState('');

  const displayShopName = shopName || shopSlug || 'My Shop';
  const cleanInviteCode = inviteCode.trim().toUpperCase();
  const apiBase = (
    import.meta.env.VITE_HQ_API_URL || 'https://hq.hornbillaistudio.in'
  ).replace(/\/+$/, '');

  const mailSubject = encodeURIComponent(`MyShop Password Reset — ${displayShopName}`);
  const mailBodyLines = [
    'Hello Hornbill AI Studio Support,',
    '',
    'Please help reset my Seller Dashboard password.',
    `Shop Name: ${displayShopName}`,
    `Shop Slug: ${shopSlug || 'N/A'}`,
    cleanInviteCode ? `Shop Invite Code: ${cleanInviteCode}` : '',
    contactNote.trim() ? `Registered Phone / Note: ${contactNote.trim()}` : '',
    '',
    'Thank you.',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
  const mailtoHref = `mailto:${SUPPORT_EMAIL}?subject=${mailSubject}&body=${encodeURIComponent(
    mailBodyLines
  )}`;

  const handleSendResetRequest = async () => {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`${apiBase}/api/myshop-public/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopSlug,
          shopName: displayShopName,
          inviteCode: cleanInviteCode,
          contactNote: contactNote.trim(),
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(
          errData?.error || 'Could not send reset request right now. Please try emailing support below.'
        );
      }
      const data = (await res.json().catch(() => null)) as { codeVerified?: boolean } | null;
      setCodeVerified(data?.codeVerified === true);
      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not send reset request right now. Please try emailing support below.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Reset Seller Dashboard password"
      className="mt-3 rounded-2xl bg-[#FAF7F2] p-4 border border-[#E6DFD3] space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold text-[#1F2937]">
            Reset Seller Dashboard password
          </h2>
          <p className="text-xs text-[#57534E]">
            Send a request to our support team to verify ownership and reset your password.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reset panel"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="rounded-xl bg-white p-3 border border-[#E6DFD3] text-xs space-y-1">
        <p className="text-[#57534E]">
          Shop Name: <span className="font-bold text-[#1F2937]">{displayShopName}</span>
        </p>
        <p className="text-[#57534E]">
          Shop Slug: <span className="font-mono font-bold text-[#1F2937]">{shopSlug || '—'}</span>
        </p>
      </div>

      {sent ? (
        <div
          role="status"
          className="rounded-xl bg-[#DCFCE7] border-2 border-[#16A34A] p-3.5 text-[#14532D] space-y-1"
        >
          <p className="flex items-start gap-2 text-sm font-bold">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" />
            <span>
              {codeVerified
                ? 'Shop code verified! A new Seller Dashboard password has been generated and sent to HQ support. They will share it with you shortly.'
                : 'Reset request sent to HQ support for manual verification.'}
            </span>
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="forgot-invite-code"
              className="block text-xs font-semibold text-[#1F2937] mb-1"
            >
              Shop Invite Code
            </label>
            <input
              id="forgot-invite-code"
              type="text"
              value={inviteCode}
              onChange={(e) => {
                setInviteCode(e.target.value.toUpperCase());
                if (error) setError('');
              }}
              placeholder="e.g. MS-4821"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3.5 text-base font-mono font-semibold text-[#1F2937] uppercase focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
            />
            <p className="mt-1 text-[11px] text-[#57534E]">
              Enter your Shop Invite Code for automatic password generation
            </p>
          </div>

          <div>
            <label
              htmlFor="forgot-contact-note"
              className="block text-xs font-semibold text-[#1F2937] mb-1"
            >
              Your registered phone number or note (optional)
            </label>
            <input
              id="forgot-contact-note"
              type="text"
              value={contactNote}
              onChange={(e) => {
                setContactNote(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. 9862XXXXXX or note for verification"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-bold text-[#7F1D1D] border border-[#DC2626]"
            >
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSendResetRequest()}
            className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:opacity-60"
          >
            <Send className="h-4 w-4 shrink-0" />
            <span>{submitting ? 'Sending Reset Request...' : 'Send Reset Request'}</span>
          </button>
        </div>
      )}

      <a
        href={mailtoHref}
        className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 text-xs font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
      >
        <Mail className="h-4 w-4 shrink-0 text-[#15803D]" />
        <span>Email {SUPPORT_EMAIL}</span>
      </a>
    </div>
  );
}
