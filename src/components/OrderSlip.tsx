import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardPlus, Download, FileImage, CheckCircle2, MessageCircle } from 'lucide-react';
import { OrderSlipData, PLAN_LIMITS, ShopConfig } from '../types';
import { downloadDataUrl, drawRoundedRect, wrapTextLines } from '../utils/canvasDraw';
import { buildWhatsAppUrl, formatINR } from '../utils/whatsapp';
import { formatReopenTime } from '../utils/shopTiming';

export interface OrderSlipOverride {
  orderCode: string;
  itemsText: string;
  total: number;
  buyerPhone: string;
  isPreOrder?: boolean;
  expectedReopenAt?: string | null;
}

interface OrderSlipProps {
  config: ShopConfig;
  slipData: OrderSlipData;
  onChange: (next: OrderSlipData) => void;
  onAddToTracker?: (slip: OrderSlipData, itemName: string) => void;
  orderOverride?: OrderSlipOverride | null;
  autoGenerateTrigger?: number;
}

function toIndianWaNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length > 10) return digits;
  return '';
}

export function OrderSlip({
  config,
  slipData,
  onChange,
  onAddToTracker,
  orderOverride = null,
  autoGenerateTrigger = 0,
}: OrderSlipProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pngUrl, setPngUrl] = useState<string>('');
  const [justGenerated, setJustGenerated] = useState(false);

  const effectiveLimit = config.product_limit || PLAN_LIMITS[config.plan] || PLAN_LIMITS.Free;
  const availableItems = config.items.slice(0, effectiveLimit);
  const selectedItem =
    availableItems.find((i) => i.id === slipData.item_id) || availableItems[0] || null;
  const qty = Math.max(1, Number(slipData.qty) || 1);
  const total = orderOverride ? orderOverride.total : selectedItem ? selectedItem.price * qty : 0;

  useEffect(() => {
    // Keep selected item valid within the active plan limit
    if (availableItems.length > 0 && !availableItems.some((i) => i.id === slipData.item_id)) {
      onChange({ ...slipData, item_id: availableItems[0].id });
    }
  }, [availableItems, slipData, onChange]);

  const generateSlipPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = 720;
    const height = 920;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Warm creamy background
    ctx.fillStyle = '#FAF7F2';
    ctx.fillRect(0, 0, width, height);

    // Subtle decorative top band in Forest Green
    ctx.fillStyle = '#15803D';
    ctx.fillRect(0, 0, width, 16);

    // Main white card
    drawRoundedRect(ctx, 40, 46, width - 80, height - 92, 30);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#E6DFD3';
    ctx.stroke();

    // Header pill
    drawRoundedRect(ctx, 76, 86, orderOverride?.isPreOrder ? 236 : 196, 40, 20);
    ctx.fillStyle = orderOverride?.isPreOrder ? '#FEF3C7' : '#ECFDF5';
    ctx.fill();
    ctx.strokeStyle = orderOverride?.isPreOrder ? '#FDE68A' : '#BBF7D0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = orderOverride?.isPreOrder ? '#92400E' : '#15803D';
    ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(orderOverride?.isPreOrder ? 'PRE-ORDER SLIP' : 'ORDER SLIP', 102, 113);

    // Timestamp badge on right
    const slipDate = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    ctx.fillStyle = '#57534E';
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(slipDate, width - 76, 113);

    // Shop name & town (NO phone number ever drawn on PNG)
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1F2937';
    ctx.font = '800 38px "Plus Jakarta Sans", system-ui, sans-serif';
    const shopLines = wrapTextLines(ctx, config.shop_name, width - 152, 2);
    let y = 176;
    shopLines.forEach((line) => {
      ctx.fillText(line, 76, y);
      y += 44;
    });

    ctx.fillStyle = '#57534E';
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(config.town, 76, y + 2);
    y += 38;

    // Divider
    ctx.strokeStyle = '#EFE9DF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(76, y);
    ctx.lineTo(width - 76, y);
    ctx.stroke();
    y += 38;

    // Details box
    const drawRow = (label: string, value: string, highlight = false) => {
      ctx.fillStyle = '#57534E';
      ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(label, 76, y);

      ctx.fillStyle = highlight ? '#15803D' : '#1F2937';
      ctx.font = highlight
        ? '800 24px "Plus Jakarta Sans", system-ui, sans-serif'
        : '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
      const lines = wrapTextLines(ctx, value, width - 152, 2);
      y += 32;
      lines.forEach((line) => {
        ctx.fillText(line, 76, y);
        y += 30;
      });
      y += 18;
    };

    drawRow('Buyer Name', slipData.buyer_name.trim() || 'Walk-in / WhatsApp Buyer');
    drawRow(
      orderOverride ? `Order ${orderOverride.orderCode} Items` : 'Item Selected',
      orderOverride
        ? orderOverride.itemsText
        : selectedItem
        ? `${selectedItem.name} (${selectedItem.size})`
        : 'Not selected'
    );
    drawRow('Quantity', `${qty} ${qty === 1 ? 'unit' : 'units'}`);
    drawRow('Payment Mode', slipData.payment_mode === 'Advance' ? 'Advance' : 'Cash on Delivery (COD)');
    drawRow('Delivery Date', slipData.delivery_date || 'To be confirmed on WhatsApp');
    if (orderOverride?.isPreOrder && orderOverride.expectedReopenAt) {
      drawRow('Expected Reopen', formatReopenTime(orderOverride.expectedReopenAt));
    }

    // Total beige box
    drawRoundedRect(ctx, 76, y + 4, width - 152, 92, 20);
    ctx.fillStyle = '#EFE9DF';
    ctx.fill();

    ctx.fillStyle = '#57534E';
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Estimated Total', 106, y + 44);

    ctx.fillStyle = '#15803D';
    ctx.font = '800 40px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(formatINR(total), width - 106, y + 66);

    y += 132;

    // Footer note (explicitly NO phone number, NO bank/PIN/OTP)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#57534E';
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      config.slip_text || 'Please share this slip inside the WhatsApp chat to confirm.',
      width / 2,
      height - 110
    );

    if (config.footer_link) {
      ctx.fillStyle = '#15803D';
      ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(config.footer_link, width / 2, height - 76);
    }

    const dataUrl = canvas.toDataURL('image/png');
    setPngUrl(dataUrl);
    setJustGenerated(true);
    window.setTimeout(() => setJustGenerated(false), 2000);
  }, [config, orderOverride, qty, selectedItem, slipData, total]);

  useEffect(() => {
    if (autoGenerateTrigger > 0) {
      generateSlipPng();
    }
  }, [autoGenerateTrigger, generateSlipPng]);

  const buyerWaPhone = orderOverride ? toIndianWaNumber(orderOverride.buyerPhone) : '';
  const buyerWaUrl = buyerWaPhone
    ? buildWhatsAppUrl(
        buyerWaPhone,
        `Hello ${slipData.buyer_name.trim() || 'Customer'}, here is your ${
          orderOverride?.isPreOrder ? 'pre-order' : 'order'
        } slip${orderOverride ? ` (${orderOverride.orderCode})` : ''} from ${config.shop_name}. ${
          orderOverride ? `Items: ${orderOverride.itemsText}. ` : ''
        }Total: ${formatINR(total)}.${
          orderOverride?.isPreOrder && orderOverride.expectedReopenAt
            ? ` Expected reopen: ${formatReopenTime(orderOverride.expectedReopenAt)}.`
            : ''
        } Thank you!`
      )
    : '';

  const handleDownload = () => {
    if (!pngUrl) return;
    const safeBuyer = (slipData.buyer_name || 'customer')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    downloadDataUrl(pngUrl, `order-slip-${safeBuyer || 'order'}.png`);
  };

  return (
    <section
      id="order-slip-section"
      aria-labelledby="order-slip-heading"
      className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3]"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="order-slip-heading" className="text-lg font-extrabold text-[#1F2937]">
            Order Slip (PNG)
          </h2>
          <p className="text-xs text-[#57534E]">
            Create a clean slip to send in WhatsApp. No phone number is included in the PNG.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-[#EFE9DF] px-2.5 py-1 text-[11px] font-bold text-[#57534E]">
          Canvas
        </span>
      </div>

      <div className="mt-4 space-y-3">
        <div>
          <label htmlFor="slip-buyer" className="block text-sm font-semibold text-[#1F2937] mb-1">
            Buyer Name
          </label>
          <input
            id="slip-buyer"
            type="text"
            value={slipData.buyer_name}
            onChange={(e) => onChange({ ...slipData, buyer_name: e.target.value })}
            placeholder="e.g. Arenla Jamir"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] placeholder:text-[#8C8478] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
          />
        </div>

        <div>
          <label htmlFor="slip-item" className="block text-sm font-semibold text-[#1F2937] mb-1">
            Item
          </label>
          <select
            id="slip-item"
            value={selectedItem?.id || ''}
            onChange={(e) => onChange({ ...slipData, item_id: e.target.value })}
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
          >
            {availableItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} — {item.size} ({formatINR(item.price)})
                {item.in_stock ? '' : ' [Out of Stock]'}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="slip-qty" className="block text-sm font-semibold text-[#1F2937] mb-1">
              Qty
            </label>
            <input
              id="slip-qty"
              type="number"
              min={1}
              max={99}
              value={slipData.qty}
              onChange={(e) =>
                onChange({ ...slipData, qty: Math.max(1, parseInt(e.target.value, 10) || 1) })
              }
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
            />
          </div>

          <div>
            <span className="block text-sm font-semibold text-[#1F2937] mb-1">Payment</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['Advance', 'COD'] as const).map((mode) => {
                const active = slipData.payment_mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChange({ ...slipData, payment_mode: mode })}
                    className={`min-h-[48px] rounded-xl text-sm font-bold border transition ${
                      active
                        ? 'bg-[#15803D] text-white border-[#15803D]'
                        : 'bg-[#EFE9DF] text-[#1C1917] border-[#E6DFD3]'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="slip-date" className="block text-sm font-semibold text-[#1F2937] mb-1">
            Delivery Date
          </label>
          <input
            id="slip-date"
            type="date"
            value={slipData.delivery_date}
            onChange={(e) => onChange({ ...slipData, delivery_date: e.target.value })}
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
          />
        </div>

        <div className="flex items-center justify-between rounded-2xl bg-[#EFE9DF] px-4 py-3">
          <span className="text-sm font-semibold text-[#57534E]">Estimated Total</span>
          <span className="text-xl font-extrabold text-[#15803D]">{formatINR(total)}</span>
        </div>

        <div className="no-print space-y-2 pt-1">
          <button
            type="button"
            onClick={generateSlipPng}
            className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#166534] active:scale-[0.99]"
          >
            {justGenerated ? (
              <>
                <CheckCircle2 className="h-5 w-5" />
                <span>Slip Ready!</span>
              </>
            ) : (
              <>
                <FileImage className="h-5 w-5" />
                <span>Generate PNG</span>
              </>
            )}
          </button>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!pngUrl}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 py-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7] transition hover:bg-[#E5DEC9] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Download PNG</span>
            </button>

            {onAddToTracker && (
              <button
                type="button"
                onClick={() => onAddToTracker(slipData, selectedItem?.name || 'Item')}
                className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#FFFFFF] px-4 py-3 text-sm font-bold text-[#15803D] border border-[#15803D] transition hover:bg-[#ECFDF5]"
              >
                <ClipboardPlus className="h-4 w-4" />
                <span>Save to Tracker</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Hidden source canvas */}
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      {pngUrl && (
        <div className="mt-4 rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#57534E]">PNG Preview (no phone number)</p>
            {orderOverride?.isPreOrder && (
              <span className="inline-flex items-center rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E] border border-[#FDE68A]">
                Pre-Order
                {orderOverride.expectedReopenAt
                  ? ` · ${formatReopenTime(orderOverride.expectedReopenAt)}`
                  : ''}
              </span>
            )}
          </div>
          <img
            src={pngUrl}
            alt="Generated Order Slip Preview"
            className="mx-auto w-full max-w-[300px] rounded-xl border border-[#E6DFD3] shadow-sm"
          />
          {buyerWaUrl && (
            <a
              href={buyerWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#166534]"
            >
              <MessageCircle className="h-5 w-5 shrink-0" />
              <span>Send to Buyer on WhatsApp</span>
            </a>
          )}
        </div>
      )}
    </section>
  );
}
