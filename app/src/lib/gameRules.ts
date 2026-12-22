import type { Mode, RankTier } from './types';

export interface DivisionInfo {
  tier: RankTier;
  minRating: number;
  maxRating: number | null;
  labelKey:
    | 'divisions.rookie'
    | 'divisions.bronze'
    | 'divisions.silver'
    | 'divisions.gold'
    | 'divisions.platinum'
    | 'divisions.diamond'
    | 'divisions.master';
}

export const DIVISIONS: DivisionInfo[] = [
  { tier: 'rookie', minRating: 0, maxRating: 999, labelKey: 'divisions.rookie' },
  { tier: 'bronze', minRating: 1000, maxRating: 1199, labelKey: 'divisions.bronze' },
  { tier: 'silver', minRating: 1200, maxRating: 1399, labelKey: 'divisions.silver' },
  { tier: 'gold', minRating: 1400, maxRating: 1599, labelKey: 'divisions.gold' },
  { tier: 'platinum', minRating: 1600, maxRating: 1799, labelKey: 'divisions.platinum' },
  { tier: 'diamond', minRating: 1800, maxRating: 1999, labelKey: 'divisions.diamond' },
  { tier: 'master', minRating: 2000, maxRating: null, labelKey: 'divisions.master' },
];

export function divisionFromRating(rating: number): RankTier {
  if (rating >= 2000) return 'master';
  if (rating >= 1800) return 'diamond';
  if (rating >= 1600) return 'platinum';
  if (rating >= 1400) return 'gold';
  if (rating >= 1200) return 'silver';
  if (rating >= 1000) return 'bronze';
  return 'rookie';
}

export function getDivisionProgress(rating: number): {
  tier: RankTier;
  nextTier: RankTier | null;
  progress: number;
} {
  const tier = divisionFromRating(rating);
  const idx = DIVISIONS.findIndex((d) => d.tier === tier);
  const current = DIVISIONS[idx];
  if (!current || current.maxRating === null) {
    return { tier, nextTier: null, progress: 1 };
  }
  const span = current.maxRating - current.minRating + 1;
  const raw = (rating - current.minRating) / span;
  const next = DIVISIONS[idx + 1] ?? null;
  return {
    tier,
    nextTier: next ? next.tier : null,
    progress: Math.max(0, Math.min(1, raw)),
  };
}

export function formatElapsedMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  const clamped = Math.max(0, ms);
  return `${(clamped / 1000).toFixed(2)} SEC`;
}

export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds)) return '0';
  const s = Math.max(0, Math.ceil(seconds));
  return String(s);
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface ModeMetadata {
  mode: Mode;
  playerCount: number;
  teamCount: number;
  teamSize: number;
  labelKey: 'modes.1v1' | 'modes.2v2' | 'modes.ffa3' | 'modes.ffa4';
}

const MODE_METADATA: Record<Mode, ModeMetadata> = {
  '1v1': { mode: '1v1', playerCount: 2, teamCount: 2, teamSize: 1, labelKey: 'modes.1v1' },
  '2v2': { mode: '2v2', playerCount: 4, teamCount: 2, teamSize: 2, labelKey: 'modes.2v2' },
  ffa3: { mode: 'ffa3', playerCount: 3, teamCount: 3, teamSize: 1, labelKey: 'modes.ffa3' },
  ffa4: { mode: 'ffa4', playerCount: 4, teamCount: 4, teamSize: 1, labelKey: 'modes.ffa4' },
};

export function getModeMetadata(mode: Mode): ModeMetadata {
  return MODE_METADATA[mode];
}

export interface ClockSample {
  /** Client epoch ms before request */
  t0: number;
  /** Client epoch ms after response */
  t1: number;
  /** Server epoch ms returned by RPC */
  serverMs: number;
}

/**
 * NTP-style best-of-N clock offset calculation.
 * Returns offset = serverMs - (t0 + t1) / 2 from the sample with the lowest RTT.
 */
export function computeClockOffset(samples: ClockSample[]): number {
  const valid = samples.filter(
    (s) =>
      Number.isFinite(s.t0) &&
      Number.isFinite(s.t1) &&
      Number.isFinite(s.serverMs) &&
      s.t1 >= s.t0
  );
  if (valid.length === 0) return 0;
  let best = valid[0];
  let bestRtt = best.t1 - best.t0;
  for (let i = 1; i < valid.length; i++) {
    const rtt = valid[i].t1 - valid[i].t0;
    if (rtt < bestRtt) {
      best = valid[i];
      bestRtt = rtt;
    }
  }
  return Math.round(best.serverMs - (best.t0 + best.t1) / 2);
}

export function clampElapsedMs(ms: number, maxSeconds = 45): number {
  if (!Number.isFinite(ms)) return 0;
  const maxMs = Math.max(0, maxSeconds) * 1000;
  return Math.max(0, Math.min(maxMs, Math.round(ms)));
}

export function isUrgentTime(remainingSeconds: number, thresholdSeconds = 10): boolean {
  return remainingSeconds > 0 && remainingSeconds <= thresholdSeconds;
}

export function isValidUsername(username: string): boolean {
  return /^[a-z0-9_]{3,20}$/.test(username.trim().toLowerCase());
}

export function formatRatingDelta(delta: number | null | undefined): string {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return '0';
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

export function formatPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '0%';
  return `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
}

export function computeWinRate(wins: number, losses: number, draws: number): number {
  const total = wins + losses + draws;
  if (total <= 0) return 0;
  return wins / total;
}

export function isRoundDrawDelta(bestMs: number, secondBestMs: number, thresholdMs = 750): boolean {
  return Math.abs(secondBestMs - bestMs) < thresholdMs;
}
