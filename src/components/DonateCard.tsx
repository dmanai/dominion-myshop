import { useState } from 'react';
import { CheckCircle2, Heart, Smartphone } from 'lucide-react';

interface DonateCardProps {
  qrUrl?: string;
  upiId?: string;
}

const DONATE_KEY = 'donate_click';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function wasDonatedRecently(): boolean {
  try {
    const raw = localStorage.getItem(DONATE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < THIRTY_DAYS_MS;
  } catch {
    return false;
  }
}

export function DonateCard({ qrUrl = '', upiId = '' }: DonateCardProps) {
  const [hidden, setHidden] = useState<boolean>(() => wasDonatedRecently());
  const [thankYou, setThankYou] = useState(false);

  // Hide unfinished donation card when no QR image is configured
  if ((hidden && !thankYou) || !qrUrl.trim()) {
    return null;
  }

  const cleanUpi = upiId.trim();
  const upiHref = cleanUpi
    ? `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent('Hornbill AI Studio')}`
    : '';

  const handleDonated = () => {
    try {
      localStorage.setItem(DONATE_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
    setThankYou(true);
    setHidden(true);
  };

  if (thankYou) {
    return (
      <section className="rounded-3xl bg-[#ECFDF5] p-5 shadow-sm border border-[#BBF7D0] text-center space-y-2.5">
        <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#15803D] text-white shadow-sm">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <p className="text-base font-extrabold text-[#15803D]">
          Thank you! 🙏 Your donation keeps MyShop free for Nagaland shops.
        </p>
        <p className="text-xs font-bold text-[#166534]">- Hornbill AI Studio</p>
      </section>
    );
  }

  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3 text-center">
      <div className="flex items-center justify-center gap-2">
        <Heart className="h-5 w-5 text-[#15803D]" />
        <h2 className="text-sm font-extrabold text-[#1F2937]">
          ❤️ Donate to Developer - Support MyShop Free for Nagaland
        </h2>
      </div>

      <div className="mx-auto w-full max-w-[200px] overflow-hidden rounded-2xl border border-[#E6DFD3] bg-[#FAF7F2] p-3">
        {qrUrl.trim() ? (
          <img
            src={qrUrl}
            alt="Donate QR Code"
            className="mx-auto h-40 w-40 rounded-xl object-contain"
          />
        ) : (
          <div className="flex h-40 w-full flex-col items-center justify-center rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#57534E]">
            <span>QR coming soon</span>
            <span className="mt-1 font-medium">Contact Hornbill AI Studio</span>
          </div>
        )}
      </div>

      {cleanUpi && (
        <p className="text-xs font-bold text-[#1F2937] break-all">UPI: {cleanUpi}</p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {upiHref && (
          <a
            href={upiHref}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm"
          >
            <Smartphone className="h-4 w-4" />
            <span>📱 Pay via UPI</span>
          </a>
        )}
        <button
          type="button"
          onClick={handleDonated}
          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7]"
        >
          <span>I Donated ✅</span>
        </button>
      </div>
    </section>
  );
}
