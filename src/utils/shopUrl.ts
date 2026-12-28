const PRIMARY_DOMAIN = 'myshop.hornbillaistudio.in';
const FALLBACK_ORIGIN = 'https://myshop.hornbillaistudio.in';

/**
 * Builds the canonical shareable Shop URL using a single domain:
 * - Always returns https://myshop.hornbillaistudio.in/shop/{slug}
 */
export function buildDynamicShopUrl(shopSlug: string): string {
  const cleanSlug = shopSlug.trim().toLowerCase();
  if (typeof window !== 'undefined' && window.location.hostname.toLowerCase() === PRIMARY_DOMAIN) {
    return `https://${PRIMARY_DOMAIN}/shop/${cleanSlug}`;
  }
  return `${FALLBACK_ORIGIN}/shop/${cleanSlug}`;
}

export const FOOTER_COPYRIGHT =
  '© 2026 Dominion Core OS - Tribal Harvest Initiative. All rights reserved.';
