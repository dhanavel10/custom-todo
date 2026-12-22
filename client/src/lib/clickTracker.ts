export type ClickScope = 'ideapad' | 'studyplan';

export interface ClickEvent {
  category: string;
  itemId?: string;
  ts: number;
}

export interface FavCategoryStat {
  name: string;
  itemId?: string;
  clicks: number;
}

export interface ClickStats {
  totalClicks: number;
  favCategory: FavCategoryStat | null;
  countsByCategory: Record<string, number>;
}

const STORAGE_PREFIX = 'pi.clicks.v1.';
export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function readEvents(scope: ClickScope, now = Date.now()): ClickEvent[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${scope}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = now - SEVEN_DAYS_MS;
    return parsed.filter(
      (e): e is ClickEvent =>
        Boolean(e) &&
        typeof e.category === 'string' &&
        e.category.trim().length > 0 &&
        typeof e.ts === 'number' &&
        e.ts >= cutoff
    );
  } catch {
    return [];
  }
}

function writeEvents(scope: ClickScope, events: ClickEvent[]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${scope}`, JSON.stringify(events));
  } catch {
    /* storage unavailable */
  }
}

/** Records a click for a category (and optional item ID) in the given scope, pruning events older than 7 days. */
export function recordClick(scope: ClickScope, category: string, itemId?: string, now = Date.now()): ClickEvent[] {
  const trimmed = category.trim();
  if (!trimmed) return readEvents(scope, now);
  const events = readEvents(scope, now);
  events.push({ category: trimmed, itemId, ts: now });
  writeEvents(scope, events);
  return events;
}

/** Computes 7-day click count and favorite category (most clicks, tie-broken by most recent click). */
export function getClickStats(scope: ClickScope, now = Date.now()): ClickStats {
  const events = readEvents(scope, now);
  const buckets = new Map<string, { name: string; itemId?: string; clicks: number; lastTs: number }>();

  for (const ev of events) {
    const key = ev.itemId ? `id:${ev.itemId}` : `cat:${ev.category.toLowerCase()}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.clicks += 1;
      existing.name = ev.category;
      if (ev.ts > existing.lastTs) existing.lastTs = ev.ts;
    } else {
      buckets.set(key, { name: ev.category, itemId: ev.itemId, clicks: 1, lastTs: ev.ts });
    }
  }

  const countsByCategory: Record<string, number> = {};
  let favCategory: FavCategoryStat | null = null;
  let bestLastTs = -1;

  for (const entry of buckets.values()) {
    countsByCategory[entry.name] = (countsByCategory[entry.name] ?? 0) + entry.clicks;
    if (
      !favCategory ||
      entry.clicks > favCategory.clicks ||
      (entry.clicks === favCategory.clicks && entry.lastTs > bestLastTs)
    ) {
      favCategory = { name: entry.name, itemId: entry.itemId, clicks: entry.clicks };
      bestLastTs = entry.lastTs;
    }
  }

  return {
    totalClicks: events.length,
    favCategory,
    countsByCategory
  };
}
