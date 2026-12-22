interface BrandBarProps {
  onHomeClick?: () => void;
}

export function BrandBar({ onHomeClick }: BrandBarProps) {
  const handleClick = () => {
    if (onHomeClick) {
      onHomeClick();
      return;
    }
    window.history.pushState({}, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="no-print w-full flex items-center justify-center py-2.5 px-3">
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex min-h-[44px] items-center gap-2.5 rounded-2xl px-2 py-1 text-left transition hover:opacity-90"
      >
        <img
          src="/icon-192.svg"
          alt="MyShop logo"
          className="h-9 w-9 shrink-0 rounded-xl shadow-sm"
        />
        <span className="leading-tight">
          <span className="block text-base font-extrabold text-[#1F2937]">MyShop</span>
          <span className="block text-[11px] font-semibold text-[#57534E]">
            Hornbill AI Studio
          </span>
        </span>
      </button>
    </div>
  );
}
