import React from 'react';
import { Text, View } from 'react-native';
import { GAME_CONFIG } from '@/config/app';
import type { Language, Round } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

interface PhotoFinishData {
  fastestMs: number;
  secondMs: number;
  diffMs: number;
  isDraw: boolean;
}

export function computePhotoFinish(round: Round): PhotoFinishData | null {
  if (round.status !== 'completed') return null;
  const times = round.results
    .map((r) => r.effective_ms)
    .filter((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms >= 0)
    .sort((a, b) => a - b);

  if (times.length < 2) return null;
  const fastestMs = times[0];
  const secondMs = times[1];
  const diffMs = secondMs - fastestMs;
  if (diffMs > 1500) return null;

  return {
    fastestMs,
    secondMs,
    diffMs,
    isDraw: round.is_draw || diffMs < GAME_CONFIG.drawThresholdMs,
  };
}

function formatPhotoMs(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`;
}

interface PhotoFinishCardProps {
  round: Round;
  language: Language;
  accentColor?: string;
  compact?: boolean;
}

export function PhotoFinishCard({
  round,
  language,
  accentColor,
  compact = false,
}: PhotoFinishCardProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);

  const info = computePhotoFinish(round);
  if (!info) return null;

  const barColor = info.isDraw ? colors.warning : (accentColor ?? colors.neonLime);
  // Closeness fill: 100% when diff is 0ms, smaller as diff approaches 1500ms (min 18% visible)
  const fillPct = Math.max(18, Math.min(100, Math.round((1 - info.diffMs / 1500) * 100)));
  const title = language === 'ru' ? '⚡ ФОТОФИНИШ' : '⚡ PHOTO FINISH';
  const summary = `${formatPhotoMs(info.fastestMs)} vs ${formatPhotoMs(info.secondMs)} · Δ ${formatPhotoMs(info.diffMs)}`;

  return (
    <View
      style={[
        styles.wrap,
        compact && styles.wrapCompact,
        {
          borderColor: barColor,
          backgroundColor: info.isDraw ? 'rgba(242,181,90,0.12)' : 'rgba(255,255,255,0.04)',
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Text allowFontScaling={false} style={[styles.title, { color: barColor }]}>
          {title}
        </Text>
        <Text allowFontScaling={false} style={styles.timesText}>
          {summary}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${fillPct}%`, backgroundColor: barColor }]} />
      </View>
    </View>
  );
}

const makeStyles = (c: PaletteColors) => ({
  wrap: {
    width: '100%' as const,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    gap: 6,
  },
  wrapCompact: {
    marginTop: 6,
    paddingVertical: 6,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    flexWrap: 'wrap' as const,
    gap: 6,
  },
  title: {
    fontSize: 11,
    fontWeight: '900' as const,
    letterSpacing: 0.8,
  },
  timesText: {
    color: c.textPrimary,
    fontSize: 11,
    fontWeight: '800' as const,
    fontVariant: ['tabular-nums'] as ('tabular-nums')[],
  },
  track: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: c.surface2,
    overflow: 'hidden' as const,
    width: '100%' as const,
  },
  fill: {
    height: '100%' as const,
    borderRadius: radius.full,
  },
});
