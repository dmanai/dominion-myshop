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
  if (words.length === 0) return 'MS';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Renders an <img> with automatic green initials fallback on missing src OR load error.
 * Never shows a broken image icon or blank white box.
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
        className={`flex h-full w-full items-center justify-center bg-[#ECFDF5] text-[#15803D] select-none ${placeholderClassName}`}
      >
        <span
          className={
            kind === 'shop'
              ? 'text-xl font-extrabold tracking-tight text-[#15803D]'
              : 'text-2xl font-extrabold tracking-tight text-[#15803D]'
          }
        >
          {getInitials(alt)}
        </span>
      </div>
    );
  }

  return (
    <img
      src={trimmed}
      alt={alt}
      className={className}
      loading={kind === 'product' ? 'lazy' : undefined}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
