import { useState } from 'react';
import { MapPin, Minus, Phone, Plus } from 'lucide-react';
import { ShopConfig } from '../types';
import { sanitizePhoneDigits } from '../utils/whatsapp';

interface ShopFaqProps {
  config: ShopConfig;
  onTrackClick: () => void;
}

interface FaqItem {
  id: string;
  q: string;
  content: React.ReactNode;
}

export function ShopFaq({ config, onTrackClick }: ShopFaqProps) {
  const [sectionOpen, setSectionOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const phoneDigits = sanitizePhoneDigits(config.whatsapp_number);
  const displayPhone =
    phoneDigits.length >= 10
      ? `+${phoneDigits.startsWith('91') ? phoneDigits : `91${phoneDigits}`}`
      : '';
  const telHref = displayPhone ? `tel:${displayPhone}` : '';

  const pickupAddr = config.pickup_address.trim();
  const mapQuery =
    config.map_lat !== null && config.map_lng !== null
      ? `${config.map_lat},${config.map_lng}`
      : config.map_address.trim() || pickupAddr || config.town.trim();
  const mapHref = mapQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`
    : '';

  const modeAnswer = (() => {
    const canPickup = config.pickup_available;
    const canDelivery = config.delivery_available;
    const pickupPart = pickupAddr
      ? `Pickup (Free, Collect from ${pickupAddr})`
      : 'Pickup (Free)';
    const deliveryPart =
      config.delivery_fee > 0 ? `Delivery (₹${config.delivery_fee})` : 'Delivery (Free)';

    if (canPickup && canDelivery) {
      return `Both ${pickupPart} and ${deliveryPart} available.`;
    }
    if (canPickup) {
      return `${pickupPart} only.`;
    }
    return `${deliveryPart} only.`;
  })();

  const items: FaqItem[] = [
    {
      id: 'order',
      q: 'How do I order?',
      content: (
        <p>Tap Order on product, fill Name + Phone, and Send on WhatsApp.</p>
      ),
    },
    {
      id: 'pay',
      q: 'How do I pay?',
      content: (
        <p>
          Pay on Pickup / Delivery or as agreed with owner on WhatsApp.
        </p>
      ),
    },
    {
      id: 'mode',
      q: 'Delivery or Pickup?',
      content: <p>{modeAnswer}</p>,
    },
    {
      id: 'location',
      q: 'Where is shop located?',
      content: (
        <div className="space-y-2">
          {config.town && <p>{config.town}</p>}
          {pickupAddr && <p>Pickup Address: {pickupAddr}</p>}
          {mapHref && (
            <a
              href={mapHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3.5 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
            >
              <MapPin className="h-4 w-4 text-[#15803D]" />
              <span>Open Google Maps</span>
            </a>
          )}
        </div>
      ),
    },
    {
      id: 'track',
      q: 'How do I track my order?',
      content: (
        <div className="space-y-2">
          <p>
            Track on our Track page using <strong>both</strong> your exact Order Code (from your
            WhatsApp order message) and your full 10-digit phone number.
          </p>
          <a
            href="/track"
            onClick={(e) => {
              e.preventDefault();
              onTrackClick();
            }}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#EFE9DF] px-3.5 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
          >
            Open /track
          </a>
        </div>
      ),
    },
    {
      id: 'call',
      q: 'Can I call owner directly?',
      content: telHref ? (
        <a
          href={telHref}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-3.5 text-xs font-bold text-white"
        >
          <Phone className="h-4 w-4" />
          <span>📞 Call Owner: {displayPhone}</span>
        </a>
      ) : (
        <p>Use the Chat on WhatsApp button to contact the owner.</p>
      ),
    },
    {
      id: 'confirm',
      q: 'When will my order be confirmed?',
      content: (
        <p>Owner confirms on WhatsApp within a few minutes. You can also check the Track page.</p>
      ),
    },
  ];

  return (
    <section
      aria-labelledby="faq-heading"
      className="rounded-3xl bg-white p-3.5 shadow-sm border border-[#E6DFD3]"
    >
      <button
        type="button"
        aria-expanded={sectionOpen}
        onClick={() => setSectionOpen((prev) => !prev)}
        className="flex w-full min-h-[48px] items-center justify-between gap-2 px-1 text-left transition"
      >
        <span id="faq-heading" className="text-sm font-extrabold text-[#1F2937]">
          Need Help? Frequently Asked Questions
        </span>
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#15803D] border border-[#DDD5C7]">
          {sectionOpen ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
        </span>
      </button>

      {sectionOpen && (
        <div className="mt-2.5 space-y-2">
          {items.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-[#FAF7F2] border border-[#E6DFD3] overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="flex w-full min-h-[48px] items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-bold text-[#1F2937] transition"
                >
                  <span>{item.q}</span>
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EFE9DF] text-[#15803D] border border-[#DDD5C7]">
                    {isOpen ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  </span>
                </button>
                <div
                  className={`grid transition-all duration-200 ease-in-out ${
                    isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="px-3.5 pb-3.5 text-xs leading-relaxed text-[#57534E]">
                      {item.content}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
