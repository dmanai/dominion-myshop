const SESSION_KEY_PREFIX = 'myshop_seller_session_v1:';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

interface StoredSellerSession {
  slug: string;
  credential: string;
  expiresAt: number;
}

function getKey(slug: string): string {
  return `${SESSION_KEY_PREFIX}${slug.trim().toLowerCase()}`;
}

export function saveSellerSession(slug: string, credential: string): void {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug || !credential) return;
  try {
    const payload: StoredSellerSession = {
      slug: cleanSlug,
      credential,
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    window.localStorage.setItem(getKey(cleanSlug), JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadSellerSession(slug: string): string | null {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return null;
  try {
    const raw = window.localStorage.getItem(getKey(cleanSlug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSellerSession>;
    if (
      !parsed ||
      parsed.slug !== cleanSlug ||
      typeof parsed.credential !== 'string' ||
      !parsed.credential ||
      typeof parsed.expiresAt !== 'number' ||
      Date.now() >= parsed.expiresAt
    ) {
      window.localStorage.removeItem(getKey(cleanSlug));
      return null;
    }
    return parsed.credential;
  } catch {
    try {
      window.localStorage.removeItem(getKey(cleanSlug));
    } catch {
      // ignore
    }
    return null;
  }
}

export function clearSellerSession(slug: string): void {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return;
  try {
    window.localStorage.removeItem(getKey(cleanSlug));
  } catch {
    // ignore
  }
}
