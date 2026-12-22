import { describe, expect, it } from 'vitest';
import {
  clampElapsedMs,
  computeClockOffset,
  computeWinRate,
  divisionFromRating,
  formatDuration,
  formatElapsedMs,
  formatPercent,
  formatRatingDelta,
  formatSeconds,
  getDivisionProgress,
  getModeMetadata,
  isRoundDrawDelta,
  isUrgentTime,
  isValidUsername,
} from '../gameRules';

describe('divisionFromRating', () => {
  it('maps ratings to the correct division tier', () => {
    expect(divisionFromRating(0)).toBe('rookie');
    expect(divisionFromRating(999)).toBe('rookie');
    expect(divisionFromRating(1000)).toBe('bronze');
    expect(divisionFromRating(1199)).toBe('bronze');
    expect(divisionFromRating(1200)).toBe('silver');
    expect(divisionFromRating(1399)).toBe('silver');
    expect(divisionFromRating(1400)).toBe('gold');
    expect(divisionFromRating(1599)).toBe('gold');
    expect(divisionFromRating(1600)).toBe('platinum');
    expect(divisionFromRating(1799)).toBe('platinum');
    expect(divisionFromRating(1800)).toBe('diamond');
    expect(divisionFromRating(1999)).toBe('diamond');
    expect(divisionFromRating(2000)).toBe('master');
    expect(divisionFromRating(2650)).toBe('master');
  });

  it('computes division progress cleanly', () => {
    expect(getDivisionProgress(1100)).toEqual({
      tier: 'bronze',
      nextTier: 'silver',
      progress: 0.5,
    });
    expect(getDivisionProgress(2200)).toEqual({
      tier: 'master',
      nextTier: null,
      progress: 1,
    });
  });
});

describe('formatting helpers', () => {
  it('formats elapsed ms to two decimals with SEC suffix', () => {
    expect(formatElapsedMs(18420)).toBe('18.42 SEC');
    expect(formatElapsedMs(0)).toBe('0.00 SEC');
    expect(formatElapsedMs(-500)).toBe('0.00 SEC');
    expect(formatElapsedMs(null)).toBe('—');
    expect(formatElapsedMs(undefined)).toBe('—');
  });

  it('formats countdown seconds with ceil and clamps at zero', () => {
    expect(formatSeconds(44.1)).toBe('45');
    expect(formatSeconds(0.01)).toBe('1');
    expect(formatSeconds(0)).toBe('0');
    expect(formatSeconds(-3)).toBe('0');
  });

  it('formats duration, deltas, percentages, and win rates', () => {
    expect(formatDuration(125000)).toBe('2:05');
    expect(formatRatingDelta(24)).toBe('+24');
    expect(formatRatingDelta(-18)).toBe('-18');
    expect(formatRatingDelta(0)).toBe('0');
    expect(formatRatingDelta(null)).toBe('0');
    expect(formatPercent(0.824)).toBe('82%');
    expect(formatPercent(1.5)).toBe('100%');
    expect(computeWinRate(3, 1, 0)).toBe(0.75);
    expect(computeWinRate(0, 0, 0)).toBe(0);
  });
});

describe('getModeMetadata', () => {
  it('returns correct counts for all 4 game modes', () => {
    expect(getModeMetadata('1v1')).toMatchObject({ playerCount: 2, teamCount: 2, teamSize: 1 });
    expect(getModeMetadata('2v2')).toMatchObject({ playerCount: 4, teamCount: 2, teamSize: 2 });
    expect(getModeMetadata('ffa3')).toMatchObject({ playerCount: 3, teamCount: 3, teamSize: 1 });
    expect(getModeMetadata('ffa4')).toMatchObject({ playerCount: 4, teamCount: 4, teamSize: 1 });
  });
});

describe('computeClockOffset', () => {
  it('picks the sample with the lowest RTT', () => {
    const offset = computeClockOffset([
      { t0: 1000, t1: 1400, serverMs: 2200 }, // RTT 400, midpoint 1200, offset +1000
      { t0: 2000, t1: 2040, serverMs: 2520 }, // RTT 40, midpoint 2020, offset +500
      { t0: 3000, t1: 3200, serverMs: 3900 }, // RTT 200, midpoint 3100, offset +800
    ]);
    expect(offset).toBe(500);
  });

  it('handles negative offsets and empty/invalid samples', () => {
    expect(computeClockOffset([{ t0: 5000, t1: 5100, serverMs: 4850 }])).toBe(-200);
    expect(computeClockOffset([])).toBe(0);
    expect(computeClockOffset([{ t0: 200, t1: 100, serverMs: 150 }])).toBe(0);
  });
});

describe('clampElapsedMs & urgency & validation', () => {
  it('clamps elapsed ms to [0, maxSeconds * 1000]', () => {
    expect(clampElapsedMs(-120)).toBe(0);
    expect(clampElapsedMs(12345.6)).toBe(12346);
    expect(clampElapsedMs(60000, 45)).toBe(45000);
    expect(clampElapsedMs(NaN)).toBe(0);
  });

  it('flags urgent countdown time under threshold', () => {
    expect(isUrgentTime(10)).toBe(true);
    expect(isUrgentTime(4.2)).toBe(true);
    expect(isUrgentTime(10.1)).toBe(false);
    expect(isUrgentTime(0)).toBe(false);
  });

  it('validates usernames and round draw threshold', () => {
    expect(isValidUsername('alex_99')).toBe(true);
    expect(isValidUsername('ab')).toBe(false);
    expect(isValidUsername('bad-name!')).toBe(false);
    expect(isRoundDrawDelta(10000, 10749)).toBe(true);
    expect(isRoundDrawDelta(10000, 10750)).toBe(false);
  });
});
