import type { NewPlanItem, Plan, PlanItem, PlanSummary } from '../types';

/** Turn pasted lines into ordered concepts. Accepts "Day 3: Topic", "1. Topic", "- Topic" or just "Topic". */
export function parseConcepts(text: string): NewPlanItem[] {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/^\s*(day\s*\d+\s*[:.\-–]\s*|\d+[.)]\s*|[-*]\s*)/i, '').trim())
    .filter(Boolean);
  const nowIso = new Date().toISOString();

  return lines.map((title, idx) => ({
    title,
    dayNumber: idx + 1,
    scheduledAt: nowIso,
    durationMinutes: 60
  }));
}

export type PlanStatus = 'done' | 'active' | 'upcoming';

export function planStatus(p: PlanSummary): { key: PlanStatus; label: string; tone: string; tag: string } {
  if (p.totalItems > 0 && p.completedItems === p.totalItems) return { key: 'done', label: 'Completed', tone: 'var(--primary)', tag: 'tag-success' };
  if (p.completedItems > 0) return { key: 'active', label: 'In progress', tone: 'var(--primary)', tag: 'tag-primary' };
  return { key: 'upcoming', label: 'Not started', tone: 'var(--sky)', tag: 'tag-sky' };
}

/** The first uncompleted concept, in topic order. */
export function nextItem(plan: Plan): PlanItem | null {
  return [...plan.items]
    .filter((i) => i.status !== 'COMPLETED')
    .sort((a, b) => a.dayNumber - b.dayNumber || Date.parse(a.createdAt || a.scheduledAt) - Date.parse(b.createdAt || b.scheduledAt))[0] ?? null;
}
