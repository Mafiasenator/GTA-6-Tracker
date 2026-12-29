/*
 * ============================================================================
 * FILE: src/utils/format.ts — Friendly Text, Numbers, Time & Color Labels
 * ============================================================================
 * In plain English:
 *   This small helper turns raw data values into clean, human-readable text
 *   and matching badge colors (for example: showing "$250,000" instead of
 *   "250000", "2h ago" instead of a raw timestamp, "3h 30m" instead of "210",
 *   and consistent labels/colors for Platinum, Gold, Silver, and Bronze).
 * ============================================================================
 */
import type { ConfidenceLabel, MissableRisk, TrophyGrade } from '../types';

export function formatNumber(value: number, isCurrency?: boolean): string {
  if (isCurrency) {
    return `$${value.toLocaleString()}`;
  }
  return value.toLocaleString();
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const MISSABLE_META: Record<
  MissableRisk,
  { label: string; shortLabel: string; tone: 'danger' | 'warning' | 'amber' | 'info' | 'success' }
> = {
  confirmed_missable: {
    label: 'Confirmed Missable / Lockout',
    shortLabel: 'Missable Risk',
    tone: 'danger',
  },
  story_decision: {
    label: 'Permanently Missable (Decision)',
    shortLabel: 'Story Decision',
    tone: 'danger',
  },
  disputed_potential: {
    label: 'Potentially Missable / Disputed',
    shortLabel: 'Disputed Risk',
    tone: 'warning',
  },
  time_sensitive: {
    label: 'Time-Sensitive',
    shortLabel: 'Time-Sensitive',
    tone: 'amber',
  },
  safe_post_game: {
    label: 'Confirmed Safe Post-Game',
    shortLabel: 'Post-Game Safe',
    tone: 'success',
  },
};

export const CONFIDENCE_META: Record<
  ConfidenceLabel,
  { label: string; tone: 'success' | 'info' | 'warning' | 'neutral' }
> = {
  confirmed: { label: 'Verified', tone: 'success' },
  community_reported: { label: 'Community-Reported', tone: 'info' },
  disputed: { label: 'Disputed', tone: 'warning' },
  unconfirmed: { label: 'Unconfirmed', tone: 'neutral' },
};

export const GRADE_META: Record<TrophyGrade, { label: string; color: string; bg: string; ring: string }> = {
  platinum: {
    label: 'Platinum',
    color: 'text-indigo-500 dark:text-indigo-300',
    bg: 'bg-indigo-500/12 border-indigo-500/25',
    ring: '#818cf8',
  },
  gold: {
    label: 'Gold',
    color: 'text-amber-600 dark:text-amber-300',
    bg: 'bg-amber-500/12 border-amber-500/25',
    ring: '#f59e0b',
  },
  silver: {
    label: 'Silver',
    color: 'text-slate-600 dark:text-slate-300',
    bg: 'bg-slate-400/14 border-slate-400/25',
    ring: '#94a3b8',
  },
  bronze: {
    label: 'Bronze',
    color: 'text-orange-700 dark:text-orange-300',
    bg: 'bg-orange-500/12 border-orange-500/25',
    ring: '#c2783c',
  },
};
