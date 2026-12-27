import { useState } from 'react';
import { Lock, MapPin, MessageCircle, ShieldCheck, Truck, Wallet, X } from 'lucide-react';
import { ShopConfig } from '../types';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { evaluateShopAvailability } from '../utils/shopTiming';
import { isDemoShopSlug } from '../utils/demoShop';
import { SafeImage } from './SafeImage';
import { ShareShopButtons } from './ShareShopButtons';

interface TrustHeaderProps {
  config: ShopConfig;
  shopSlug: string;
  onAdminClick?: () => void;
  now?: Date;
}

export function TrustHeader({ config, shopSlug, onAdminClick, now }: TrustHeaderProps) {
  const [demoChatOpen, setDemoChatOpen] = useState(false);
  const isDemo = isDemoShopSlug(shopSlug);
  const availability = evaluateShopAvailability(config, now);
  const chatMsg = `Hello ${config.shop_name}! I have a question about your shop.`;
  const chatUrl = buildWhatsAppUrl(config.whatsapp_number, chatMsg);
  const adminHref = shopSlug ? `/shop/${shopSlug}/admin` : '/join';

  return (
    <header className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3]">
      <div className="flex items-start gap-3.5">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-[#E7E5E4] border border-[#E6DFD3]">
          <SafeImage src={config.shop_photo} alt={config.shop_name} kind="shop" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {config.is_verified && (
                <div className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold text-[#15803D] border border-[#BBF7D0]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>✅ Verified Seller</span>
                </div>
              )}
              {config.fssai_number && (
                <div className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E] border border-[#FDE68A]">
                  <span>✅ FSSAI</span>
                </div>
              )}
            </div>

            {onAdminClick && (
              <a
                href={adminHref}
                onClick={(e) => {
                  e.preventDefault();
                  onAdminClick();
                }}
                aria-label="Admin login"
                className="no-print -mt-1.5 -mr-1.5 inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#57534E] transition hover:bg-[#EFE9DF] hover:text-[#1C1917]"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>Admin</span>
              </a>
            )}
          </div>

          <h1 className="mt-1 text-xl font-extrabold leading-tight text-[#1F2937] break-words">
            {config.shop_name}
          </h1>

          {/* Live Shop Status / Timing / Lock badge */}
          <div className="mt-1.5">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold border ${
                availability.isPreOrderOpen
                  ? 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                  : availability.state === 'OPEN'
                  ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                  : availability.state === 'SETUP'
                  ? 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                  : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
              }`}
            >
              {availability.badgeText}
            </span>
          </div>

          {(config.town || (config.map_lat !== null && config.map_lng !== null) || config.map_address) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-[#57534E]">
              {(config.map_address || config.town) && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-4 w-4 shrink-0 text-[#15803D]" />
                  <span>{config.map_address || config.town}</span>
                </span>
              )}
              {((config.map_lat !== null && config.map_lng !== null) || config.map_address) && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    config.map_lat !== null && config.map_lng !== null
                      ? `${config.map_lat},${config.map_lng}`
                      : config.map_address
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-bold text-[#15803D] underline underline-offset-2"
                >
                  View on Map
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-2 rounded-2xl bg-[#EFE9DF] p-3 text-sm text-[#1F2937]">
        <div className="flex items-start gap-2.5">
          <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
          <div className="leading-snug space-y-0.5">
            <p className="font-semibold text-[#1C1917]">
              {[
                config.delivery_available
                  ? config.delivery_fee > 0
                    ? `Delivery ₹${config.delivery_fee}`
                    : 'Free Delivery'
                  : 'Pickup Only',
                config.delivery_available && config.free_delivery_above > 0
                  ? `Free above ₹${config.free_delivery_above}`
                  : '',
                config.delivery_areas || '',
              ]
                .filter(Boolean)
                .join(' | ')}
            </p>
            {config.delivery_time && (
              <p className="text-xs text-[#57534E]">Time: {config.delivery_time}</p>
            )}
            {config.delivery_note && <p className="text-xs text-[#57534E]">{config.delivery_note}</p>}
          </div>
        </div>
        {config.payment_note && (
          <div className="flex items-start gap-2.5">
            <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
            <p className="leading-snug">{config.payment_note}</p>
          </div>
        )}
      </div>

      <div className="mt-4 space-y-2">
        {availability.state !== 'LOCKED' &&
          (isDemo ? (
            <button
              type="button"
              onClick={() => setDemoChatOpen(true)}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534] active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803D]"
            >
              <MessageCircle className="h-5 w-5 shrink-0" />
              <span>Chat on WhatsApp (Demo)</span>
            </button>
          ) : (
            <a
              href={chatUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534] active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803D]"
            >
              <MessageCircle className="h-5 w-5 shrink-0" />
              <span>Chat on WhatsApp</span>
            </a>
          ))}
        <ShareShopButtons shopName={config.shop_name} shopSlug={shopSlug} />
      </div>

      {demoChatOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={() => setDemoChatOpen(false)}
        >
          <div
            className="w-full max-w-[400px] rounded-3xl bg-white p-5 shadow-xl border border-[#E6DFD3] space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-base font-extrabold text-[#1F2937]">Demo WhatsApp Preview</h2>
              <button
                type="button"
                onClick={() => setDemoChatOpen(false)}
                aria-label="Close demo preview"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#57534E]">
              In a real shop, this button opens WhatsApp directly to the seller with this message:
            </p>
            <pre className="whitespace-pre-wrap rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] font-sans text-xs text-[#1F2937]">
              {chatMsg}
            </pre>
            <button
              type="button"
              onClick={() => setDemoChatOpen(false)}
              className="inline-flex w-full min-h-[44px] items-center justify-center rounded-xl bg-[#15803D] text-sm font-bold text-white"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
