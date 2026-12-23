import { ExternalLink } from 'lucide-react';
import { FOOTER_COPYRIGHT } from '../utils/shopUrl';

interface SiteFooterProps {
  onJoinClick?: () => void;
  onTermsClick?: () => void;
  adminHref?: string;
  onAdminClick?: () => void;
  onProfileClick?: () => void;
}

export function SiteFooter({
  onTermsClick,
  adminHref,
  onAdminClick,
  onProfileClick,
}: SiteFooterProps) {
  return (
    <footer className="mt-4 rounded-3xl bg-[#EFE9DF] p-4 border border-[#E6DFD3] space-y-3">
      {/* Line 1: Subtle customer links row */}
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
      </div>

      {/* Line 2: Copyright + Hornbill AI Studio line + small Admin link on right */}
      <div className="flex items-center justify-between gap-2 border-t border-[#DDD5C7] pt-2.5">
        <div className="text-left space-y-0.5">
          <p className="text-[11px] font-medium text-[#57534E]">{FOOTER_COPYRIGHT}</p>
          <p className="text-[11px] font-semibold text-[#15803D]">
            A Hornbill AI Studio Product
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onTermsClick && (
            <button
              type="button"
              onClick={onTermsClick}
              className="no-print inline-flex min-h-[44px] items-center justify-center rounded-lg px-2 text-xs font-medium text-[#78716C] hover:text-[#1F2937] transition"
            >
              Terms
            </button>
          )}
          {onProfileClick && (
            <button
              type="button"
              onClick={onProfileClick}
              className="no-print inline-flex min-h-[44px] items-center justify-center rounded-lg px-2.5 text-xs font-medium text-[#78716C] hover:text-[#1F2937] transition"
            >
              My Profile
            </button>
          )}
          {adminHref && onAdminClick && (
            <a
              href={adminHref}
              onClick={(e) => {
                e.preventDefault();
                onAdminClick();
              }}
              className="no-print inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg px-3 text-xs font-medium text-[#78716C] hover:text-[#1F2937] transition"
            >
              Admin
            </a>
          )}
        </div>
      </div>
    </footer>
  );
}
