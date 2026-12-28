import { useState } from 'react';
import { ExternalLink, ShieldCheck, X } from 'lucide-react';
import { FOOTER_COPYRIGHT } from '../utils/shopUrl';

interface SiteFooterProps {
  onJoinClick?: () => void;
  onTermsClick?: () => void;
  adminHref?: string;
  onAdminClick?: () => void;
  onProfileClick?: () => void;
  /** True when inside an authenticated seller admin session */
  isSignedIn?: boolean;
  /** Override visibility of the "Live Demo Shop" footer link (auto-hidden on /shop/ routes) */
  showDemoLink?: boolean;
}

export function SiteFooter({
  onJoinClick,
  onTermsClick,
  adminHref,
  onAdminClick,
  onProfileClick,
  isSignedIn = false,
  showDemoLink,
}: SiteFooterProps) {
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const isOnShopRoute =
    typeof window !== 'undefined' &&
    window.location.pathname.toLowerCase().startsWith('/shop/');
  const shouldShowDemoLink = showDemoLink ?? !isOnShopRoute;

  const profileLabel = isSignedIn ? 'My Profile' : onAdminClick ? 'Seller Login' : 'Create Shop';
  const profileHref = isSignedIn
    ? adminHref
      ? `${adminHref}?tab=profile`
      : '/join'
    : onAdminClick && adminHref
    ? adminHref
    : '/join';

  return (
    <>
      <footer className="mt-4 rounded-3xl bg-[#EFE9DF] p-4 border border-[#E6DFD3] space-y-3">
        {/* Line 1: Subtle platform links row */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <a
            href="https://myshop.hornbillaistudio.in"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-medium text-[#57534E] transition hover:text-[#1C1917]"
          >
            <span>Visit MyShop</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
          </a>

          <a
            href="https://sky.hornbillaistudio.in"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-medium text-[#57534E] transition hover:text-[#1C1917]"
          >
            <span>Visit Sky</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
          </a>

          {shouldShowDemoLink && (
            <a
              href="/shop/beads"
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#15803D] transition hover:text-[#166534]"
            >
              <span>Live Demo Shop</span>
            </a>
          )}
        </div>

        {/* Line 2: Copyright + links */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DDD5C7] pt-2.5">
          <div className="text-left space-y-0.5">
            <p className="text-[11px] font-medium text-[#57534E]">{FOOTER_COPYRIGHT}</p>
            <p className="text-[11px] font-semibold text-[#15803D]">
              Powered by Tribal Harvest
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="no-print inline-flex min-h-[44px] items-center justify-center rounded-lg px-2 text-xs font-medium text-[#57534E] hover:text-[#1F2937] transition"
            >
              Privacy
            </button>

            {onTermsClick ? (
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  onTermsClick();
                }}
                className="no-print inline-flex min-h-[44px] items-center justify-center rounded-lg px-2 text-xs font-medium text-[#57534E] hover:text-[#1F2937] transition"
              >
                Terms
              </a>
            ) : (
              <a
                href="/terms"
                className="no-print inline-flex min-h-[44px] items-center justify-center rounded-lg px-2 text-xs font-medium text-[#57534E] hover:text-[#1F2937] transition"
              >
                Terms
              </a>
            )}

            {(onProfileClick || onJoinClick) && (
              <a
                href={profileHref}
                onClick={(e) => {
                  if (onProfileClick) {
                    e.preventDefault();
                    onProfileClick();
                  } else if (onJoinClick) {
                    e.preventDefault();
                    onJoinClick();
                  }
                }}
                className="no-print inline-flex min-h-[44px] items-center justify-center rounded-lg px-2.5 text-xs font-medium text-[#57534E] hover:text-[#1F2937] transition"
              >
                {profileLabel}
              </a>
            )}

            {adminHref && onAdminClick && (
              <a
                href={adminHref}
                onClick={(e) => {
                  e.preventDefault();
                  onAdminClick();
                }}
                className="no-print inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg px-3 text-xs font-medium text-[#57534E] hover:text-[#1F2937] transition"
              >
                Admin
              </a>
            )}
          </div>
        </div>
      </footer>

      {/* Privacy Modal */}
      {privacyOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={() => setPrivacyOpen(false)}
        >
          <div
            className="w-full max-w-[440px] rounded-3xl bg-white p-5 shadow-xl border border-[#E6DFD3] space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <h2 id="privacy-modal-title" className="text-lg font-extrabold text-[#1F2937]">
                  Privacy Notice
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPrivacyOpen(false)}
                aria-label="Close privacy notice"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5 text-sm leading-relaxed text-[#57534E]">
              <p>
                Your <strong className="text-[#1F2937]">name and phone number</strong> are used{' '}
                <strong className="text-[#1F2937]">only</strong> to send, track, and confirm your
                WhatsApp order directly with the seller.
              </p>
              <p>
                We do not sell your data or share it for advertising. To check an order on{' '}
                <strong className="text-[#1F2937]">/track</strong>, both your exact{' '}
                <strong className="text-[#1F2937]">Order Code</strong> and your full{' '}
                <strong className="text-[#1F2937]">10-digit phone number</strong> are required so
                nobody else can view your order details.
              </p>
              <p className="text-xs text-[#57534E]">
                If you have questions about your order data, message the seller directly on
                WhatsApp.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setPrivacyOpen(false)}
              className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
