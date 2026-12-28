import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  MessageSquareText,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { PLAN_LIMITS, PLAN_MONTHLY_QUOTAS, ShopConfig } from '../types';
import { SUPPORT_WHATSAPP } from '../config/shopConfig';
import { fetchMonthlyUsage, incrementMonthlyUsage, readLocalUsage } from '../utils/monthlyUsage';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { downloadDataUrl } from '../utils/canvasDraw';
import {
  ORDER_KIT_THEMES,
  OrderKitThemeId,
  buildLiveShopUrl,
  buildQuickReplies,
  buildShortShopUrl,
  formatDisplayWhatsApp,
  generateOrderKitA4Poster,
  generateOrderKitStatusCard,
} from '../utils/orderKitCanvas';

interface AdminOrderKitTabProps {
  config: ShopConfig;
  shopSlug: string;
  shopId?: string | null;
  onOpenSubscription?: () => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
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

export function AdminOrderKitTab({
  config,
  shopSlug,
  shopId = null,
  onOpenSubscription,
}: AdminOrderKitTabProps) {
  // 4 Simple Controls
  const [upiId, setUpiId] = useState<string>(config.upi_id || '');
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string>('');
  const [upiQrName, setUpiQrName] = useState<string>('');
  const [themeId, setThemeId] = useState<OrderKitThemeId>('naga-heritage');
  const [showWatermark, setShowWatermark] = useState<boolean>(true);
  const [usageCount, setUsageCount] = useState<number>(() => readLocalUsage(shopId, 'order_kits'));
  const [limitHit, setLimitHit] = useState<boolean>(false);

  const monthlyLimit = PLAN_MONTHLY_QUOTAS[config.plan]?.orderKits ?? null;

  useEffect(() => {
    let active = true;
    void fetchMonthlyUsage(shopId, 'order_kits').then((c) => {
      if (active) setUsageCount(c);
    });
    return () => {
      active = false;
    };
  }, [shopId]);

  const upgradeUrl = SUPPORT_WHATSAPP
    ? buildWhatsAppUrl(
        SUPPORT_WHATSAPP,
        `Hello Tribal Harvest! I reached my monthly Order Kit limit for ${config.shop_name}${
          shopSlug ? ` (/shop/${shopSlug})` : ''
        } and want to upgrade my plan.`
      )
    : '';

  const consumeKitQuota = async (): Promise<boolean> => {
    if (monthlyLimit !== null && usageCount >= monthlyLimit) {
      setLimitHit(true);
      return false;
    }
    setLimitHit(false);
    const next = await incrementMonthlyUsage(shopId, 'order_kits');
    setUsageCount(next);
    return true;
  };

  // Generated outputs
  const [a4DataUrl, setA4DataUrl] = useState<string>('');
  const [statusDataUrl, setStatusDataUrl] = useState<string>('');
  const [statusSizeKb, setStatusSizeKb] = useState<number>(0);
  const [rendering, setRendering] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string>('');
  const [qrUploadError, setQrUploadError] = useState<string>('');

  // Copy feedback states
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState<boolean>(false);

  // Sync UPI ID if config updates and user hasn't typed their own
  useEffect(() => {
    setUpiId((prev) => (prev ? prev : config.upi_id || ''));
  }, [config.upi_id]);

  const effectiveSlug = shopSlug.trim().toLowerCase();
  const shopUrl = useMemo(() => buildLiveShopUrl(effectiveSlug), [effectiveSlug]);
  const shortUrl = useMemo(() => buildShortShopUrl(effectiveSlug), [effectiveSlug]);
  const fileSlug = useMemo(
    () => (effectiveSlug || config.shop_name || 'shop').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    [effectiveSlug, config.shop_name]
  );

  // Derive tagline from existing shop fields cleanly
  const tagline = useMemo(() => {
    return (config.top_offer || config.delivery_note || config.slip_text || '').trim();
  }, [config.top_offer, config.delivery_note, config.slip_text]);

  // Up to 4 active products (fallback to available plan items if fewer than 4 in stock)
  const kitItems = useMemo(() => {
    const limit = config.product_limit || PLAN_LIMITS[config.plan] || PLAN_LIMITS.Free;
    const planItems = config.items.slice(0, limit);
    const active = planItems.filter((i) => i.in_stock);
    if (active.length >= 4) return active.slice(0, 4);
    const activeIds = new Set(active.map((i) => i.id));
    const rest = planItems.filter((i) => !activeIds.has(i.id));
    return [...active, ...rest].slice(0, 4);
  }, [config.items, config.plan, config.product_limit]);

  const quickReplies = useMemo(
    () =>
      buildQuickReplies({
        shopName: config.shop_name,
        shopUrl,
        upiId,
        whatsappNumber: config.whatsapp_number,
        deliveryAreas: config.delivery_areas,
        deliveryTime: config.delivery_time,
        deliveryFee: config.delivery_fee,
        freeDeliveryAbove: config.free_delivery_above,
      }),
    [
      config.shop_name,
      shopUrl,
      upiId,
      config.whatsapp_number,
      config.delivery_areas,
      config.delivery_time,
      config.delivery_fee,
      config.free_delivery_above,
    ]
  );

  const renderAllOutputs = useCallback(async () => {
    setRendering(true);
    setRenderError('');
    try {
      const [a4, status] = await Promise.all([
        generateOrderKitA4Poster({
          shopName: config.shop_name,
          tagline,
          town: config.town,
          whatsappNumber: config.whatsapp_number,
          shopUrl,
          shortUrl,
          upiId,
          upiQrDataUrl,
          themeId,
          showWatermark,
        }),
        generateOrderKitStatusCard({
          shopName: config.shop_name,
          town: config.town,
          whatsappNumber: config.whatsapp_number,
          shopUrl,
          shortUrl,
          items: kitItems,
          themeId,
          showWatermark,
        }),
      ]);
      setA4DataUrl(a4);
      setStatusDataUrl(status.dataUrl);
      setStatusSizeKb(Math.max(1, Math.round(status.sizeBytes / 1024)));
    } catch (err) {
      setRenderError(
        err instanceof Error ? err.message : 'Could not render Order Kit images. Please try again.'
      );
    } finally {
      setRendering(false);
    }
  }, [
    config.shop_name,
    config.town,
    config.whatsapp_number,
    tagline,
    shopUrl,
    shortUrl,
    upiId,
    upiQrDataUrl,
    themeId,
    showWatermark,
    kitItems,
  ]);

  // Debounced auto-regeneration when inputs change
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void renderAllOutputs();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [renderAllOutputs]);

  const handleUpiQrUpload = (file: File | undefined) => {
    if (!file) return;
    setQrUploadError('');
    if (!file.type.startsWith('image/')) {
      setQrUploadError('Please select a valid image file (PNG, JPG, or WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUpiQrDataUrl(reader.result);
        setUpiQrName(file.name);
      }
    };
    reader.onerror = () => {
      setQrUploadError('Could not read the selected image. Try another file.');
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadA4 = async () => {
    if (!a4DataUrl) return;
    if (!(await consumeKitQuota())) return;
    const suffix = showWatermark ? '-preview' : '';
    downloadDataUrl(a4DataUrl, `${fileSlug}-a4-poster-${themeId}${suffix}.png`);
  };

  const handlePrintA4 = async () => {
    if (!a4DataUrl) return;
    if (!(await consumeKitQuota())) return;
    const printWin = window.open('', '_blank', 'width=850,height=1100');
    if (!printWin) {
      window.print();
      return;
    }
    const safeTitle = (config.shop_name || 'Order Kit A4 Poster').replace(/[<>&"]/g, '');
    printWin.document.open();
    printWin.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle} — A4 Poster</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; background: #fff; display: flex; align-items: center; justify-content: center; }
    img { width: 100%; max-width: 210mm; max-height: 297mm; object-fit: contain; display: block; }
  </style>
</head>
<body>
  <img src="${a4DataUrl}" alt="${safeTitle} A4 Counter Poster" onload="window.focus(); window.print();" />
</body>
</html>`);
    printWin.document.close();
  };

  const handleDownloadStatus = async () => {
    if (!statusDataUrl) return;
    if (!(await consumeKitQuota())) return;
    const suffix = showWatermark ? '-preview' : '';
    downloadDataUrl(statusDataUrl, `${fileSlug}-status-card-${themeId}${suffix}.jpg`);
  };

  const handleCopyOne = async (id: string, text: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    }
  };

  const handleCopyAll = async () => {
    const combined = quickReplies
      .map((r) => `[${r.shortcut}] ${r.title}\n${r.text}`)
      .join('\n\n---\n\n');
    const ok = await copyTextSafe(combined);
    if (ok) {
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 2200);
    }
  };

  const displayPhone = formatDisplayWhatsApp(config.whatsapp_number);

  return (
    <div className="space-y-4">
      {/* Header & Controls Card */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#15803D] border border-[#BBF7D0]">
                100% Client-Side
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                  monthlyLimit === null
                    ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]'
                    : usageCount >= monthlyLimit
                    ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                    : 'bg-[#F5F3FF] text-[#7C3AED] border-[#DDD6FE]'
                }`}
              >
                {monthlyLimit === null
                  ? 'Unlimited · Gold'
                  : `${usageCount} / ${monthlyLimit} kits used this mo`}
              </span>
            </div>
            <h2 className="mt-1 text-lg font-extrabold text-[#1F2937]">Order Kit Generator</h2>
            <p className="text-xs text-[#57534E]">
              Auto-filled from your shop profile. Ready to print, share &amp; send in minutes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void renderAllOutputs()}
            disabled={rendering}
            aria-label="Refresh previews"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${rendering ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {limitHit && monthlyLimit !== null && (
          <div
            role="alert"
            className="rounded-2xl bg-[#FEF3C7] p-3 border border-[#FDE68A] space-y-2"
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

        {/* Auto-populated shop snapshot */}
        <div className="flex flex-wrap gap-1.5 rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] text-[11px] font-bold text-[#57534E]">
          <span className="rounded-lg bg-white px-2.5 py-1 border border-[#E6DFD3] text-[#1F2937]">
            {config.shop_name || 'Shop'}
          </span>
          {config.town && (
            <span className="rounded-lg bg-white px-2.5 py-1 border border-[#E6DFD3]">
              📍 {config.town}
            </span>
          )}
          {displayPhone && (
            <span className="rounded-lg bg-white px-2.5 py-1 border border-[#E6DFD3]">
              💬 {displayPhone}
            </span>
          )}
          <span className="rounded-lg bg-white px-2.5 py-1 border border-[#E6DFD3]">
            🛍️ {kitItems.length}/4 products
          </span>
        </div>

        {/* 4 Simple Controls */}
        <div className="space-y-3.5">
          {/* Control 1: UPI ID */}
          <div>
            <label htmlFor="kit-upi-id" className="block text-sm font-bold text-[#1F2937] mb-1">
              1. UPI ID <span className="text-xs font-medium text-[#57534E]">(optional)</span>
            </label>
            <input
              id="kit-upi-id"
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. yourshop@okaxis"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
            />
          </div>

          {/* Control 2: Upload UPI QR Image (local preview only) */}
          <div>
            <span className="block text-sm font-bold text-[#1F2937] mb-1">
              2. Upload UPI QR Image{' '}
              <span className="text-xs font-medium text-[#57534E]">(optional, local only)</span>
            </span>
            <div className="flex items-center gap-2.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#FAF7F2] border border-[#DDD5C7]">
                {upiQrDataUrl ? (
                  <img
                    src={upiQrDataUrl}
                    alt="Uploaded UPI QR preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <QrCode className="h-5 w-5 text-[#57534E]" />
                )}
              </div>
              <label className="inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EFE9DF] px-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9]">
                <Upload className="h-4 w-4 shrink-0" />
                <span className="truncate">{upiQrName || 'Choose UPI QR image'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    handleUpiQrUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {upiQrDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setUpiQrDataUrl('');
                    setUpiQrName('');
                    setQrUploadError('');
                  }}
                  aria-label="Remove UPI QR image"
                  className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            {qrUploadError && (
              <p role="alert" className="mt-1.5 text-xs font-bold text-[#991B1B]">
                {qrUploadError}
              </p>
            )}
          </div>

          {/* Control 3: Theme Selector */}
          <div>
            <span className="block text-sm font-bold text-[#1F2937] mb-1.5">3. Theme</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {ORDER_KIT_THEMES.map((theme) => {
                const active = themeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => setThemeId(theme.id)}
                    aria-pressed={active}
                    className={`flex min-h-[56px] items-center gap-2.5 rounded-2xl border px-3 py-2 text-left transition ${
                      active
                        ? 'border-[#15803D] bg-[#ECFDF5] ring-2 ring-[#15803D]/20'
                        : 'border-[#DDD5C7] bg-[#FAF7F2] hover:bg-white'
                    }`}
                  >
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/15"
                      style={{ backgroundColor: theme.swatchBg }}
                    >
                      <span
                        className="h-4 w-4 rounded-full"
                        style={{ backgroundColor: theme.swatchAccent }}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-extrabold text-[#1F2937] truncate">
                        {theme.label}
                      </span>
                      <span className="block text-[10px] font-medium text-[#57534E] truncate">
                        {theme.subtitle}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Control 4: Preview Watermark Toggle (default ON) */}
          <label className="flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 py-2.5">
            <div className="min-w-0">
              <span className="block text-sm font-extrabold text-[#1F2937]">
                4. Preview Watermark
              </span>
              <span className="block text-xs font-medium text-[#57534E]">
                {showWatermark
                  ? 'ON — diagonal PREVIEW stamped on downloads'
                  : 'OFF — clean, print-ready downloads'}
              </span>
            </div>
            <input
              type="checkbox"
              checked={showWatermark}
              onChange={(e) => setShowWatermark(e.target.checked)}
              className="h-5 w-5 shrink-0 accent-[#15803D]"
            />
          </label>
        </div>

        {renderError && (
          <p
            role="alert"
            className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B] border border-[#FECACA]"
          >
            {renderError}
          </p>
        )}
      </section>

      {/* Output 1: A4 Printable Counter Poster */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-[#1F2937]">
              Output 1 · A4 Counter Poster
            </h3>
            <p className="text-xs text-[#57534E]">
              Printable QR poster with shop name, URL, optional UPI QR &amp; WhatsApp number.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EFE9DF] px-2.5 py-1 text-[11px] font-bold text-[#57534E]">
            1240×1754
          </span>
        </div>

        <div className="flex justify-center rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3]">
          {a4DataUrl ? (
            <img
              src={a4DataUrl}
              alt="A4 Printable Counter Poster Preview"
              className="w-full max-w-[300px] aspect-[1240/1754] rounded-xl border border-[#DDD5C7] bg-white shadow-sm"
            />
          ) : (
            <div className="flex w-full max-w-[300px] aspect-[1240/1754] items-center justify-center rounded-xl bg-[#EFE9DF] text-xs font-semibold text-[#57534E]">
              {rendering ? 'Generating A4 poster…' : 'Ready to render'}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void handleDownloadA4()}
            disabled={!a4DataUrl || rendering}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:opacity-50"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Download A4 PNG</span>
          </button>

          <button
            type="button"
            onClick={() => void handlePrintA4()}
            disabled={!a4DataUrl || rendering}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9] disabled:opacity-50"
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span>Print / Save as PDF</span>
          </button>
        </div>
      </section>

      {/* Output 2: 9:16 WhatsApp Status / Story Card */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-[#1F2937]">
              Output 2 · 9:16 Status / Story Card
            </h3>
            <p className="text-xs text-[#57534E]">
              2×2 grid of up to 4 products with ₹ price pills + scannable catalogue QR.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#EFE9DF] px-2.5 py-0.5 text-[11px] font-bold text-[#57534E]">
              <ImageIcon className="h-3 w-3 text-[#15803D]" />
              1080×1920
            </span>
            {statusSizeKb > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  statusSizeKb <= 300
                    ? 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]'
                    : 'bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]'
                }`}
              >
                {statusSizeKb} KB JPEG
              </span>
            )}
          </div>
        </div>

        <div className="flex justify-center rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3]">
          {statusDataUrl ? (
            <img
              src={statusDataUrl}
              alt="9:16 WhatsApp Status Card Preview"
              className="w-full max-w-[240px] aspect-[9/16] rounded-2xl border border-[#DDD5C7] bg-white shadow-sm"
            />
          ) : (
            <div className="flex w-full max-w-[240px] aspect-[9/16] items-center justify-center rounded-2xl bg-[#EFE9DF] text-xs font-semibold text-[#57534E]">
              {rendering ? 'Generating Status card…' : 'Ready to render'}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleDownloadStatus()}
          disabled={!statusDataUrl || rendering}
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:opacity-50"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>Download Status Card{statusSizeKb ? ` (${statusSizeKb} KB)` : ''}</span>
        </button>
      </section>

      {/* Output 3: Auto-Filled WhatsApp Quick Replies Panel */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-1.5 text-base font-extrabold text-[#1F2937]">
              <MessageSquareText className="h-4 w-4 text-[#15803D]" />
              <span>Output 3 · WhatsApp Quick Replies</span>
            </h3>
            <p className="text-xs text-[#57534E]">
              Paste these into WhatsApp Business → Business tools → Quick replies.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyAll()}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-[#15803D] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#166534]"
          >
            {copiedAll ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copiedAll ? 'Copied All 6!' : 'Copy All 6 Replies'}</span>
          </button>
        </div>

        <div className="space-y-2.5">
          {quickReplies.map((reply) => {
            const isCopied = copiedId === reply.id;
            return (
              <div
                key={reply.id}
                className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex shrink-0 items-center rounded-lg bg-[#ECFDF5] px-2 py-0.5 font-mono text-xs font-extrabold text-[#15803D] border border-[#BBF7D0]">
                      {reply.shortcut}
                    </span>
                    <span className="text-xs font-bold text-[#1F2937] truncate">{reply.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyOne(reply.id, reply.text)}
                    className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold border transition ${
                      isCopied
                        ? 'bg-[#15803D] text-white border-[#15803D]'
                        : 'bg-white text-[#1C1917] border-[#DDD5C7] hover:bg-[#EFE9DF]'
                    }`}
                  >
                    {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{isCopied ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={Math.min(5, Math.max(3, reply.text.split('\n').length))}
                  value={reply.text}
                  aria-label={`${reply.shortcut} ${reply.title}`}
                  className="w-full resize-none rounded-xl border border-[#DDD5C7] bg-white p-2.5 text-sm leading-relaxed text-[#1F2937]"
                />
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
