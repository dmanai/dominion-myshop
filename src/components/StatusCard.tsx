import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, RefreshCw, Sparkles } from 'lucide-react';
import { PLAN_LIMITS, PLAN_MONTHLY_QUOTAS, ShopConfig } from '../types';
import { SUPPORT_WHATSAPP } from '../config/shopConfig';
import { fetchMonthlyUsage, incrementMonthlyUsage, readLocalUsage } from '../utils/monthlyUsage';
import { downloadDataUrl, drawRoundedRect, loadImageSafe, wrapTextLines } from '../utils/canvasDraw';
import { buildWhatsAppUrl, formatINR } from '../utils/whatsapp';
import { ShareToCustomerModal } from './ShareToCustomerModal';

interface StatusCardProps {
  config: ShopConfig;
  shopId?: string | null;
  shopSlug?: string;
  onOpenSubscription?: () => void;
}

export function StatusCard({ config, shopId = null, shopSlug = '', onOpenSubscription }: StatusCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [offerText, setOfferText] = useState(config.top_offer);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState('');
  const [statusToast, setStatusToast] = useState('');
  const [shareCustomerOpen, setShareCustomerOpen] = useState(false);
  const [usageCount, setUsageCount] = useState<number>(() => readLocalUsage(shopId, 'status_cards'));
  const [limitHit, setLimitHit] = useState(false);

  const monthlyLimit = PLAN_MONTHLY_QUOTAS[config.plan]?.statusCards ?? null;

  useEffect(() => {
    let active = true;
    void fetchMonthlyUsage(shopId, 'status_cards').then((c) => {
      if (active) setUsageCount(c);
    });
    return () => {
      active = false;
    };
  }, [shopId]);

  const upgradeUrl = SUPPORT_WHATSAPP
    ? buildWhatsAppUrl(
        SUPPORT_WHATSAPP,
        `Hello Tribal Harvest! I reached my monthly Status Card limit for ${config.shop_name}${
          shopSlug ? ` (/shop/${shopSlug})` : ''
        } and want to upgrade my plan.`
      )
    : '';

  useEffect(() => {
    setOfferText(config.top_offer);
  }, [config.top_offer]);

  // Memoized so renderCanvas does NOT re-run in an infinite loop on every render
  const displayTop3 = useMemo(() => {
    const effectiveLimit = config.product_limit || PLAN_LIMITS[config.plan] || PLAN_LIMITS.Free;
    const planItems = config.items.slice(0, effectiveLimit);
    const inStock = planItems.filter((i) => i.in_stock).slice(0, 3);
    return inStock.length >= 3 ? inStock : planItems.slice(0, 3);
  }, [config.items, config.plan, config.product_limit]);

  const renderCanvas = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRendering(true);
    setRenderError('');

    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      setRendering(false);
      setRenderError('Poster took too long to load. Try again.');
    }, 10000);

    try {
      const W = 1080;
      const H = 1920;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas not available');
      }

      // Warm creamy background
      ctx.fillStyle = '#FAF7F2';
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = '#EFE9DF';
      ctx.beginPath();
      ctx.arc(980, 140, 260, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(100, 1780, 240, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#15803D';
      ctx.fillRect(0, 0, W, 28);

      const logoImg = await loadImageSafe(config.shop_photo);
      drawRoundedRect(ctx, 84, 96, 152, 152, 34);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#E6DFD3';
      ctx.stroke();

      if (logoImg) {
        ctx.save();
        drawRoundedRect(ctx, 88, 100, 144, 144, 30);
        ctx.clip();
        ctx.drawImage(logoImg, 88, 100, 144, 144);
        ctx.restore();
      } else {
        ctx.fillStyle = '#ECFDF5';
        drawRoundedRect(ctx, 88, 100, 144, 144, 30);
        ctx.fill();
        ctx.fillStyle = '#15803D';
        ctx.font = '800 52px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        const initials = (config.shop_name || 'MS')
          .split(/\s+/)
          .map((w) => w[0] || '')
          .join('')
          .slice(0, 2)
          .toUpperCase();
        ctx.fillText(initials, 160, 190);
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = '#1F2937';
      ctx.font = '800 56px "Plus Jakarta Sans", system-ui, sans-serif';
      const nameLines = wrapTextLines(ctx, config.shop_name || 'MyShop', 720, 2);
      let hy = 160;
      nameLines.forEach((line) => {
        ctx.fillText(line, 268, hy);
        hy += 62;
      });
      if (config.town) {
        ctx.fillStyle = '#15803D';
        ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(config.town, 268, hy + 2);
      }

      // TOP OFFER card
      drawRoundedRect(ctx, 84, 308, W - 168, 224, 36);
      ctx.fillStyle = '#ECFDF5';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#15803D';
      ctx.stroke();

      drawRoundedRect(ctx, 128, 342, 220, 48, 24);
      ctx.fillStyle = '#15803D';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TOP OFFER', 238, 375);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#1F2937';
      ctx.font = '800 40px "Plus Jakarta Sans", system-ui, sans-serif';
      const offerLines = wrapTextLines(
        ctx,
        offerText.trim() || 'Fresh stock ready — message us today!',
        W - 256,
        2
      );
      let oy = 446;
      offerLines.forEach((line) => {
        ctx.fillText(line, 128, oy);
        oy += 50;
      });

      ctx.fillStyle = '#57534E';
      ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('TOP 3 ITEMS TODAY', 84, 608);

      let cy = 640;
      for (let i = 0; i < displayTop3.length; i++) {
        const item = displayTop3[i];
        const cardH = 266;

        drawRoundedRect(ctx, 84, cy, W - 168, cardH, 34);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#E6DFD3';
        ctx.stroke();

        const thumbImg = await loadImageSafe(item.photo);
        drawRoundedRect(ctx, 114, cy + 30, 226, 206, 24);
        ctx.fillStyle = '#ECFDF5';
        ctx.fill();
        if (thumbImg) {
          ctx.save();
          drawRoundedRect(ctx, 114, cy + 30, 226, 206, 24);
          ctx.clip();
          ctx.drawImage(thumbImg, 114, cy + 30, 226, 206);
          ctx.restore();
        } else {
          ctx.fillStyle = '#15803D';
          ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText((item.name || 'P').slice(0, 2).toUpperCase(), 227, cy + 150);
          ctx.textAlign = 'left';
        }

        ctx.textAlign = 'left';
        ctx.fillStyle = '#1F2937';
        ctx.font = '800 38px "Plus Jakarta Sans", system-ui, sans-serif';
        const itemLines = wrapTextLines(ctx, item.name, 560, 2);
        let iy = cy + 92;
        itemLines.forEach((line) => {
          ctx.fillText(line, 376, iy);
          iy += 46;
        });

        ctx.fillStyle = '#57534E';
        ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(item.size, 376, iy + 6);

        ctx.fillStyle = '#15803D';
        ctx.font = '800 46px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(formatINR(item.price), 376, cy + 216);

        cy += cardH + 34;
      }

      const ctaY = 1580;
      drawRoundedRect(ctx, 84, ctaY, W - 168, 128, 64);
      ctx.fillStyle = '#15803D';
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 42px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Chat on WhatsApp to Order', W / 2, ctaY + 78);

      ctx.fillStyle = '#57534E';
      ctx.font = '700 30px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(config.footer_link || config.shop_name, W / 2, 1780);

      if (!timedOut) {
        setPreviewUrl(canvas.toDataURL('image/png'));
      }
    } catch {
      if (!timedOut) {
        setRenderError('Could not generate poster. Try again.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (!timedOut) {
        setRendering(false);
      }
    }
  }, [config.shop_name, config.shop_photo, config.town, config.footer_link, displayTop3, offerText]);

  // Render ONCE when inputs change — never loops
  useEffect(() => {
    void renderCanvas();
  }, [renderCanvas]);

  const consumeStatusQuota = async (): Promise<boolean> => {
    if (monthlyLimit !== null && usageCount >= monthlyLimit) {
      setLimitHit(true);
      return false;
    }
    setLimitHit(false);
    const next = await incrementMonthlyUsage(shopId, 'status_cards');
    setUsageCount(next);
    return true;
  };

  const handleDownload = async () => {
    if (!previewUrl) return;
    const allowed = await consumeStatusQuota();
    if (!allowed) return;
    const slug = (config.shop_name || 'myshop').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadDataUrl(previewUrl, `${slug}-status-9x16.png`);
  };

  const handleShareToStatus = async () => {
    const allowed = await consumeStatusQuota();
    if (!allowed) return;
    const link = shopSlug
      ? `https://myshop.hornbillaistudio.in/shop/${shopSlug}`
      : 'https://myshop.hornbillaistudio.in';
    const caption = `🛍️ ${config.shop_name} - ${offerText.trim() || 'Fresh today!'} | Fresh today! Order here: ${link}${
      config.whatsapp_number ? ` | Call: ${config.whatsapp_number}` : ''
    }`;

    // Copy caption
    try {
      await navigator.clipboard.writeText(caption);
    } catch {
      const el = document.createElement('textarea');
      el.value = caption;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }

    // Download poster PNG automatically
    if (previewUrl) {
      handleDownload();
    }

    // Try native mobile share with image + caption if available
    if (previewUrl && typeof navigator.share === 'function') {
      try {
        const res = await fetch(previewUrl);
        const blob = await res.blob();
        const file = new File([blob], 'status-poster.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], text: caption });
          setStatusToast('Shared! Paste caption in WhatsApp Status if needed.');
          window.setTimeout(() => setStatusToast(''), 4000);
          return;
        }
      } catch {
        // User cancelled or file share unsupported — fall through to wa.me
      }
    }

    window.open(
      `https://wa.me/?text=${encodeURIComponent(caption)}`,
      '_blank',
      'noopener,noreferrer'
    );
    setStatusToast(
      'Poster downloaded + caption copied. In WhatsApp, go to Status > Add > Select poster > Paste caption.'
    );
    window.setTimeout(() => setStatusToast(''), 6000);
  };

  return (
    <section
      aria-labelledby="status-card-heading"
      className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3]"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="status-card-heading" className="text-lg font-extrabold text-[#1F2937]">
            WhatsApp Status Card (9:16)
          </h2>
          <p className="text-xs text-[#57534E]">
            Top Offer + Top 3 items ready to post on WhatsApp Status.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#EFE9DF] px-2.5 py-1 text-[11px] font-bold text-[#57534E]">
            <Sparkles className="h-3 w-3 text-[#15803D]" />
            <span>1080×1920</span>
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
              monthlyLimit === null
                ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]'
                : usageCount >= monthlyLimit
                ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                : 'bg-[#FDF2F8] text-[#DB2777] border-[#FBCFE8]'
            }`}
          >
            {monthlyLimit === null
              ? 'Unlimited · Gold'
              : `${usageCount} / ${monthlyLimit} used this mo`}
          </span>
        </div>
      </div>

      {limitHit && monthlyLimit !== null && (
        <div
          role="alert"
          className="mt-3 rounded-2xl bg-[#FEF3C7] p-3 border border-[#FDE68A] space-y-2"
        >
          <p className="text-xs font-extrabold text-[#92400E]">
            Monthly limit reached ({monthlyLimit}/{monthlyLimit}) · Resets on the 1st
          </p>
          {onOpenSubscription ? (
            <button
              type="button"
              onClick={onOpenSubscription}
              className="inline-flex w-full min-h-[40px] items-center justify-center rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white"
            >
              Upgrade Plan in My Subscription
            </button>
          ) : upgradeUrl ? (
            <a
              href={upgradeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full min-h-[40px] items-center justify-center rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white"
            >
              Upgrade on WhatsApp
            </a>
          ) : null}
        </div>
      )}

      <div className="mt-3">
        <label htmlFor="status-offer" className="block text-sm font-semibold text-[#1F2937] mb-1">
          Top Offer Text
        </label>
        <input
          id="status-offer"
          type="text"
          value={offerText}
          onChange={(e) => setOfferText(e.target.value)}
          placeholder="e.g. Free town delivery on 2+ jars!"
          className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
        />
      </div>

      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      {renderError && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B] border border-[#FECACA]"
        >
          {renderError}
        </p>
      )}

      <div className="mt-4 flex justify-center rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3]">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="9:16 WhatsApp Status Card Preview"
            className="w-full max-w-[230px] aspect-[9/16] rounded-2xl border border-[#E6DFD3] shadow-sm"
          />
        ) : (
          <div className="flex w-full max-w-[230px] aspect-[9/16] items-center justify-center rounded-2xl bg-[#EFE9DF] text-xs font-semibold text-[#57534E]">
            {rendering ? 'Rendering preview...' : 'Tap Refresh to render'}
          </div>
        )}
      </div>

      {statusToast && (
        <p className="mt-3 rounded-xl bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-bold text-[#15803D] border border-[#BBF7D0]">
          {statusToast}
        </p>
      )}

      <div className="no-print mt-4 space-y-2">
        <button
          type="button"
          onClick={() => void handleShareToStatus()}
          disabled={rendering}
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:opacity-60"
        >
          <span>📱 Share to WhatsApp Status</span>
        </button>

        <button
          type="button"
          onClick={() => setShareCustomerOpen(true)}
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 py-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]"
        >
          <span>👥 Share to Customer</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void renderCanvas()}
            disabled={rendering}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[#EFE9DF] px-3 py-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${rendering ? 'animate-spin' : ''}`} />
            <span>{rendering ? 'Loading...' : renderError ? 'Try again' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={!previewUrl || rendering}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[#EFE9DF] px-3 py-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9] disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>Download PNG</span>
          </button>
        </div>
      </div>

      {shareCustomerOpen && (
        <ShareToCustomerModal
          shopId={shopId}
          shopSlug={shopSlug}
          shopName={config.shop_name}
          onClose={() => setShareCustomerOpen(false)}
        />
      )}
    </section>
  );
}
