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

export function isValidImageSrc(raw?: string | null): boolean {
  const trimmed = raw?.trim() || '';
  if (!trimmed) return false;
  return (
    /^https?:\/\//i.test(trimmed) ||
    /^data:image\//i.test(trimmed) ||
    trimmed.startsWith('/')
  );
}

/**
 * Renders an <img> with automatic green initials fallback on missing src,
 * invalid non-HTTP strings (e.g. a phone number saved in shop_photo), OR load error.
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
  const valid = isValidImageSrc(trimmed);

  if (!valid || failed) {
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
