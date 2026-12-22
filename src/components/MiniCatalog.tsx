import { CheckCircle2, MessageCircle, PackageX } from 'lucide-react';
import { PLAN_LIMITS, ShopConfig } from '../types';
import { buildWhatsAppUrl, formatINR } from '../utils/whatsapp';
import { SafeImage } from './SafeImage';

interface MiniCatalogProps {
  config: ShopConfig;
}

export function MiniCatalog({ config }: MiniCatalogProps) {
  const effectiveLimit = config.product_limit || PLAN_LIMITS[config.plan] || PLAN_LIMITS.Free;
  const visibleItems = config.items.slice(0, effectiveLimit);
  const inStockCount = visibleItems.filter((item) => item.in_stock).length;

  return (
    <section aria-labelledby="catalog-heading" className="space-y-3">
      <div className="flex items-end justify-between gap-2 px-0.5">
        <div>
          <h2 id="catalog-heading" className="text-lg font-extrabold text-[#1F2937]">
            Mini Catalog
          </h2>
          <p className="text-xs font-medium text-[#57534E]">
            {inStockCount} in stock · {visibleItems.length}{' '}
            {visibleItems.length === 1 ? 'item' : 'items'}
          </p>
        </div>
        <span className="rounded-full bg-[#EFE9DF] px-2.5 py-1 text-xs font-semibold text-[#57534E]">
          Tap to order
        </span>
      </div>

      {visibleItems.length === 0 ? (
        <div className="rounded-3xl bg-white p-6 text-center border border-[#E6DFD3]">
          <p className="text-sm font-semibold text-[#1F2937]">No items added yet.</p>
          <p className="mt-1 text-xs text-[#57534E]">
            Please check back soon or chat on WhatsApp to enquire.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-stretch">
          {visibleItems.map((item) => {
            const orderMessage = [
              `Hello ${config.shop_name}!`,
              `I want to order:`,
              `• Item: ${item.name}`,
              `• Size: ${item.size}`,
              `• Price: ${formatINR(item.price)}`,
              `Please confirm availability and delivery in ${config.town}.`,
            ].join('\n');

            const orderUrl = buildWhatsAppUrl(config.whatsapp_number, orderMessage);
            const isOutOfStock = !item.in_stock;

            return (
              <article
                key={item.id}
                className={`flex h-full flex-col rounded-2xl bg-white p-2.5 border border-[#E6DFD3] shadow-sm transition ${
                  isOutOfStock ? 'opacity-60 grayscale-[20%]' : ''
                }`}
              >
                <div className="relative aspect-[5/4] w-full overflow-hidden rounded-xl bg-[#E7E5E4]">
                  <SafeImage src={item.photo} alt={item.name} kind="product" />
                  <span
                    className={`absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold shadow-sm border ${
                      item.in_stock
                        ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                        : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                    }`}
                  >
                    {item.in_stock ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                    ) : (
                      <PackageX className="h-3 w-3 shrink-0" />
                    )}
                    <span>{item.in_stock ? 'In Stock' : 'Out of Stock'}</span>
                  </span>
                </div>

                <div className="mt-2.5 flex flex-1 flex-col">
                  <h3 className="text-sm font-bold leading-snug text-[#1F2937] line-clamp-2">
                    {item.name}
                  </h3>
                  <p className="mt-0.5 text-xs font-medium text-[#57534E]">{item.size}</p>
                  <p className="mt-1.5 text-base font-extrabold text-[#15803D]">
                    {formatINR(item.price)}
                  </p>

                  <div className="mt-auto pt-2.5 space-y-1.5">
                    {item.in_stock ? (
                      <a
                        href={orderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-2.5 py-2 text-xs font-bold leading-tight text-white text-center transition hover:bg-[#166534] active:scale-[0.98]"
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" />
                        <span>Order on WhatsApp</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="inline-flex w-full min-h-[48px] cursor-not-allowed items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-2.5 py-2 text-xs font-bold leading-tight text-[#78716C] border border-[#E6DFD3]"
                      >
                        <PackageX className="h-4 w-4 shrink-0" />
                        <span>Out of Stock</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
