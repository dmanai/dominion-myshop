import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type UsageMetric = 'status_cards' | 'order_kits' | 'ask_myshop';

/**
 * Returns the current IST (Asia/Kolkata) year-month key (e.g. "2026-12").
 * Monthly usage automatically resets on the 1st of each IST month.
 */
export function getIstMonthKey(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value || String(now.getUTCFullYear());
  const month =
    parts.find((p) => p.type === 'month')?.value ||
    String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function localKey(shopId: string, metric: UsageMetric, monthKey: string): string {
  return `myshop_usage_${shopId || 'local'}_${metric}_${monthKey}`;
}

export function readLocalUsage(shopId: string | null, metric: UsageMetric): number {
  const monthKey = getIstMonthKey();
  try {
    const raw = localStorage.getItem(localKey(shopId || 'local', metric, monthKey));
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeLocalUsage(shopId: string | null, metric: UsageMetric, value: number): void {
  const monthKey = getIstMonthKey();
  try {
    localStorage.setItem(localKey(shopId || 'local', metric, monthKey), String(Math.max(0, value)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Reads current monthly usage count from local cache first (instant UI)
 * and syncs from Supabase if available.
 */
export async function fetchMonthlyUsage(
  shopId: string | null,
  metric: UsageMetric
): Promise<number> {
  const localCount = readLocalUsage(shopId, metric);
  if (!shopId || !isSupabaseConfigured || !supabase) {
    return localCount;
  }

  const monthKey = getIstMonthKey();
  try {
    const { data, error } = await supabase
      .from('shop_monthly_usage')
      .select('count')
      .eq('shop_id', shopId)
      .eq('month_key', monthKey)
      .eq('metric', metric)
      .maybeSingle<{ count: number }>();
    if (!error && data && typeof data.count === 'number') {
      const serverCount = Math.max(0, Math.floor(data.count));
      writeLocalUsage(shopId, metric, serverCount);
      return serverCount;
    }
  } catch {
    // Table/migration may not be applied yet — graceful local fallback
  }
  return localCount;
}

/**
 * Increments monthly usage via `increment_shop_monthly_usage` RPC,
 * with graceful localStorage fallback if the SQL migration isn't run yet.
 */
export async function incrementMonthlyUsage(
  shopId: string | null,
  metric: UsageMetric
): Promise<number> {
  const monthKey = getIstMonthKey();

  if (shopId && isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('increment_shop_monthly_usage', {
        p_shop_id: shopId,
        p_metric: metric,
        p_month_key: monthKey,
      });
      if (!error && typeof data === 'number') {
        const nextCount = Math.max(0, Math.floor(data));
        writeLocalUsage(shopId, metric, nextCount);
        return nextCount;
      }
      if (!error && data && typeof data === 'object' && 'count' in data) {
        const nextCount = Math.max(0, Math.floor(Number((data as { count: number }).count) || 0));
        writeLocalUsage(shopId, metric, nextCount);
        return nextCount;
      }
    } catch {
      // Fall through to local fallback
    }
  }

  const nextLocal = readLocalUsage(shopId, metric) + 1;
  writeLocalUsage(shopId, metric, nextLocal);
  return nextLocal;
}
