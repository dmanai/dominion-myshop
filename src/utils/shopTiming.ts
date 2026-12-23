import { ShopConfig } from '../types';

export type EffectiveShopState = 'SETUP' | 'LOCKED' | 'CLOSED' | 'OPEN';

export interface ShopAvailability {
  state: EffectiveShopState;
  canOrder: boolean;
  isPreOrderOpen: boolean;
  badgeText: string;
  subText: string;
  autoUnlocked: boolean;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

function formatTime12(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? 'pm' : 'am';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour12}${suffix}` : `${hour12}:${String(m).padStart(2, '0')}${suffix}`;
}

function parseMinutes(hhmm: string, fallback: number): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  return h * 60 + m;
}

function formatDiff(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, minutes)} min${minutes === 1 ? '' : 's'}`;
  const hrs = Math.round(minutes / 60);
  return `${hrs} hr${hrs === 1 ? '' : 's'}`;
}

export function formatReopenTime(reopenIso: string, now: Date = new Date()): string {
  const target = new Date(reopenIso);
  if (!Number.isFinite(target.getTime())) return '';
  const timeStr = target.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const sameDay =
    target.getFullYear() === now.getFullYear() &&
    target.getMonth() === now.getMonth() &&
    target.getDate() === now.getDate();
  if (sameDay) return `Today at ${timeStr}`;

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    target.getFullYear() === tomorrow.getFullYear() &&
    target.getMonth() === tomorrow.getMonth() &&
    target.getDate() === tomorrow.getDate();
  if (isTomorrow) return `Tomorrow at ${timeStr}`;

  const dateStr = target.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${dateStr} at ${timeStr}`;
}

export function formatReopenCountdown(msRemaining: number): string {
  const totalSecs = Math.max(0, Math.floor(msRemaining / 1000));
  const days = Math.floor(totalSecs / 86400);
  const hrs = Math.floor((totalSecs % 86400) / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hrs)}h ${pad(mins)}m`;
  }
  return `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
}

/**
 * Evaluates shop availability with strict priority:
 *   LOCK > TIMING > SETUP
 *
 * Auto-unlock rules:
 *   - If reopen_at is set and <= now, auto-unlocks immediately.
 *   - If locked for > 12 hours without reopen_at, lock expires at next Open Time.
 */
export function evaluateShopAvailability(
  config: Pick<
    ShopConfig,
    | 'shop_status'
    | 'is_locked'
    | 'locked_at'
    | 'reopen_at'
    | 'closed_reason'
    | 'allow_preorder'
    | 'preorder_note'
    | 'open_time'
    | 'close_time'
    | 'closed_days'
  >,
  now: Date = new Date()
): ShopAvailability {
  const openTime = config.open_time || '09:00';
  const closeTime = config.close_time || '20:00';
  const closedDays = Array.isArray(config.closed_days) ? config.closed_days : [];

  const openMins = parseMinutes(openTime, 9 * 60);
  const closeMins = parseMinutes(closeTime, 20 * 60);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const todayName = DAY_NAMES[now.getDay()];
  const isClosedDay = closedDays.some(
    (d) => d.trim().toLowerCase() === todayName.toLowerCase()
  );

  // 1. Check LOCK priority (with reopen_at auto-unlock & 12h anti-forget fallback)
  let effectiveLocked = Boolean(
    config.is_locked || config.shop_status === 'LOCKED' || config.shop_status === 'PAUSED'
  );
  let autoUnlocked = false;
  const reopenMs = config.reopen_at ? new Date(config.reopen_at).getTime() : NaN;
  const hasValidReopen = Number.isFinite(reopenMs);

  if (effectiveLocked && hasValidReopen) {
    if (reopenMs <= now.getTime()) {
      effectiveLocked = false;
      autoUnlocked = true;
    }
  } else if (effectiveLocked && config.locked_at) {
    const lockedMs = new Date(config.locked_at).getTime();
    if (Number.isFinite(lockedMs) && now.getTime() - lockedMs >= TWELVE_HOURS_MS) {
      // Auto-unlock once next open time arrives after 12h lock
      if (!isClosedDay && nowMins >= openMins && nowMins < closeMins) {
        effectiveLocked = false;
        autoUnlocked = true;
      }
    }
  }

  if (effectiveLocked) {
    const reason = (config.closed_reason || '').trim();
    const isPreOrderOpen = Boolean(config.allow_preorder);
    let badgeText = 'Closed by Owner';
    if (isPreOrderOpen) {
      badgeText =
        hasValidReopen && config.reopen_at
          ? `Pre-Orders Open · Reopens ${formatReopenTime(config.reopen_at, now)}`
          : 'Pre-Orders Open';
    } else if (hasValidReopen && config.reopen_at) {
      badgeText = `Reopens ${formatReopenTime(config.reopen_at, now)}`;
    } else if (/^out of stock/i.test(reason)) {
      badgeText = 'Out of Stock';
    }
    return {
      state: 'LOCKED',
      canOrder: isPreOrderOpen,
      isPreOrderOpen,
      badgeText,
      subText: reason || 'Orders are temporarily paused by the shop owner.',
      autoUnlocked: false,
    };
  }

  // 2. Check SETUP state
  if (config.shop_status === 'SETUP') {
    return {
      state: 'SETUP',
      canOrder: false,
      isPreOrderOpen: false,
      badgeText: 'Shop is being set up, coming soon',
      subText: 'The owner is preparing products. Please check back shortly.',
      autoUnlocked,
    };
  }

  // 3. Check TIMING (Open/Close hours + Closed days)
  const openLabel = formatTime12(openTime);
  const closeLabel = formatTime12(closeTime);

  if (isClosedDay) {
    return {
      state: 'CLOSED',
      canOrder: false,
      isPreOrderOpen: false,
      badgeText: `🔴 Closed today - Opens ${openLabel} next open day`,
      subText: `Closed on ${todayName}.`,
      autoUnlocked,
    };
  }

  if (nowMins < openMins) {
    const diff = openMins - nowMins;
    return {
      state: 'CLOSED',
      canOrder: false,
      isPreOrderOpen: false,
      badgeText: `🔴 Closed - Opens in ${formatDiff(diff)} (${openLabel})`,
      subText: `Shop hours: ${openLabel} – ${closeLabel}`,
      autoUnlocked,
    };
  }

  if (nowMins >= closeMins) {
    return {
      state: 'CLOSED',
      canOrder: false,
      isPreOrderOpen: false,
      badgeText: `🔴 Closed - Opens ${openLabel} Tomorrow`,
      subText: `Shop hours: ${openLabel} – ${closeLabel}`,
      autoUnlocked,
    };
  }

  const remaining = closeMins - nowMins;
  if (remaining <= 45) {
    return {
      state: 'OPEN',
      canOrder: true,
      isPreOrderOpen: false,
      badgeText: `🟢 Open Now - Closes in ${formatDiff(remaining)}`,
      subText: `Shop hours: ${openLabel} – ${closeLabel}`,
      autoUnlocked,
    };
  }

  return {
    state: 'OPEN',
    canOrder: true,
    isPreOrderOpen: false,
    badgeText: `🟢 Open Now - Closes ${closeLabel}`,
    subText: `Shop hours: ${openLabel} – ${closeLabel}`,
    autoUnlocked,
  };
}
