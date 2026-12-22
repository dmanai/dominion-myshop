import { useEffect, useState } from 'react';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  kind: 'shop' | 'product';
  className?: string;
  placeholderClassName?: string;
}

function getInitials(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'S';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Renders an <img> with automatic fallback on missing src OR load error.
 * NEVER displays a broken image icon.
 */
export function SafeImage({
  src,
  alt,
  kind,
  className = 'h-full w-full object-cover',
  placeholderClassName = '',
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const trimmed = src?.trim() || '';

  if (!trimmed || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex h-full w-full items-center justify-center bg-[#E7E5E4] text-[#57534E] select-none ${placeholderClassName}`}
      >
        {kind === 'shop' ? (
          <span className="text-xl font-extrabold tracking-tight text-[#57534E]">
            {getInitials(alt)}
          </span>
        ) : (
          <span className="text-3xl leading-none" aria-hidden="true">
            🛍️
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={trimmed}
      alt={alt}
      className={className}
      loading={kind === 'product' ? 'lazy' : undefined}
      onError={() => setFailed(true)}
    />
  );
}
