import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { SiteFooter } from './SiteFooter';

interface TermsPageProps {
  onNavigate: (path: string) => void;
}

export function TermsPage({ onNavigate }: TermsPageProps) {
  return (
    <main className="mx-auto w-full max-w-[520px] px-4 pt-4 pb-10 space-y-4 overflow-x-hidden">
      <section className="rounded-3xl bg-white p-5 shadow-sm border border-[#E6DFD3] space-y-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-[#1F2937]">
              MyShop Terms & Guidelines
            </h1>
            <p className="text-xs font-medium text-[#57534E]">
              Simple English + Nagamese · Fair rules for every shop.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#ECFDF5] p-4 border border-[#BBF7D0] space-y-2 text-sm text-[#1F2937]">
          <p className="font-extrabold text-[#15803D]">Seller Pledge (English)</p>
          <p className="leading-relaxed">
            &ldquo;I will not sell banned items, I will not cheat customer, I will confirm orders
            honestly, I will follow FSSAI if food, I accept MyShop can warn/ban my shop if I break
            rules.&rdquo;
          </p>
        </div>

        <div className="rounded-2xl bg-[#EFE9DF] p-4 border border-[#DDD5C7] space-y-2 text-sm text-[#1F2937]">
          <p className="font-extrabold text-[#1C1917]">Seller Pledge (Nagamese)</p>
          <p className="leading-relaxed">
            &ldquo;Moi mana kora saman nabikbo, customer ke thoga nabekbo, order thik pora confirm
            koribo, khana saman ase koile FSSAI rule manibo, aru rule bhangile MyShop pora
            warning ya ban dibo pare koile mani loi ase.&rdquo;
          </p>
        </div>

        <div className="rounded-2xl bg-[#FEF2F2] p-4 border border-[#FECACA] space-y-2 text-xs text-[#991B1B]">
          <div className="flex items-center gap-1.5 font-extrabold text-sm">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Banned Items (Instant Ban — No Warning)</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 font-medium">
            <li>Endangered wildlife &amp; bushmeat (hornbill, pangolin, deer, wild animals)</li>
            <li>Forest products without valid permit (agarwood, red sandalwood, wild orchids)</li>
            <li>Alcohol / liquor / IMFL</li>
            <li>Drugs / narcotics / cannabis</li>
            <li>Tobacco / gutkha / khaini / cigarettes / vape</li>
          </ul>
        </div>

        <div className="rounded-2xl bg-[#FAF7F2] p-4 border border-[#E6DFD3] space-y-2 text-xs text-[#57534E]">
          <p className="font-extrabold text-sm text-[#1F2937]">
            Teach First, Ban Last
          </p>
          <p>
            Small mistakes (late reply, wrong price, missing stock update) receive a friendly
            warning and how-to message first. 3 warnings automatically lock a shop for review.
            Instant ban applies only to banned items or intentional cheating.
          </p>
        </div>

        <div className="rounded-2xl bg-[#FAF7F2] p-4 border border-[#E6DFD3] space-y-2 text-xs text-[#57534E]">
          <p className="font-extrabold text-sm text-[#1F2937]">
            Food Shops (FSSAI Checklist)
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Clean kitchen and safe storage</li>
            <li>Fresh stock only — no stale or spoiled food</li>
            <li>Expiry / best-before date on packets</li>
            <li>Optional FSSAI number displays a ✅ FSSAI badge on your shop</li>
          </ul>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/join')}
          className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white"
        >
          Back to Create Shop
        </button>
      </section>

      <SiteFooter onJoinClick={() => onNavigate('/join')} />
    </main>
  );
}
