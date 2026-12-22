import { useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';

export const PUBLIC_APP_ORIGIN = 'https://dominionwafirst.vercel.app';

export function buildPublicShopUrl(shopSlug: string): string {
  return `${PUBLIC_APP_ORIGIN}/shop/${shopSlug}`;
}

interface ShareShopButtonsProps {
  shopName: string;
  shopSlug: string;
  showLinkText?: boolean;
}

export function ShareShopButtons({
  shopName,
  shopSlug,
  showLinkText = false,
}: ShareShopButtonsProps) {
  const [copied, setCopied] = useState(false);
  const shopUrl = buildPublicShopUrl(shopSlug);
  const shareText = `Check my shop ${shopName} ${shopUrl}`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shopUrl);
    } catch {
      const el = document.createElement('textarea');
      el.value = shopUrl;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-2">
      {showLinkText && (
        <div className="space-y-1">
          <label
            htmlFor="admin-shop-url"
            className="block text-xs font-semibold text-[#57534E]"
          >
            Shop URL (auto-filled)
          </label>
          <div className="flex gap-2">
            <input
              id="admin-shop-url"
              type="text"
              readOnly
              value={shopUrl}
              className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3 text-sm font-semibold text-[#15803D]"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3.5 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-[#15803D]" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {showLinkText ? (
        <a
          href={whatsappShareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534]"
        >
          <Share2 className="h-4 w-4 shrink-0" />
          <span>Share on WhatsApp</span>
        </a>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 shrink-0 text-[#15803D]" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 shrink-0" />
                <span>Copy Shop Link</span>
              </>
            )}
          </button>

          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#166534]"
          >
            <Share2 className="h-4 w-4 shrink-0" />
            <span>Share on WhatsApp</span>
          </a>
        </div>
      )}
    </div>
  );
}
