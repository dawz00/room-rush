import React from 'react';
import { Text, View } from 'react-native';
import type { MatchPlayer } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

interface ScoreboardProps {
  players: MatchPlayer[];
  myTeam: number | null;
  targetScore: number;
  teamLabelPrefix?: string;
  youLabel?: string;
}

interface TeamSummary {
  team: number;
  score: number;
  label: string;
  isMe: boolean;
}

export function Scoreboard({
  players,
  myTeam,
  targetScore,
  teamLabelPrefix = 'T',
  youLabel = 'YOU',
}: ScoreboardProps) {
  const { colors, teamColors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const byTeam = new Map<number, MatchPlayer[]>();
  for (const p of players) {
    const arr = byTeam.get(p.team) ?? [];
    arr.push(p);
    byTeam.set(p.team, arr);
  }

  const teams: TeamSummary[] = Array.from(byTeam.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([team, members]) => ({
      team,
      score: members[0]?.score ?? 0,
      label:
        members.length === 1
          ? members[0].is_me
            ? youLabel
            : `@${members[0].username}`.slice(0, 10)
          : `${teamLabelPrefix}${team}`,
      isMe: myTeam === team || members.some((m) => m.is_me),
    }));

  return (
    <View style={styles.row}>
      {teams.map((tm) => {
        const accent = teamColors[tm.team] ?? colors.electricBlue;
        return (
          <View
            key={tm.team}
            style={[
              styles.cell,
              tm.isMe && { borderColor: accent, backgroundColor: `${accent}1A` },
            ]}
          >
            <Text allowFontScaling numberOfLines={1} style={[styles.label, tm.isMe && { color: accent }]}>
              {tm.label}
            </Text>
            <Text allowFontScaling style={styles.score}>
              {tm.score}
            </Text>
            <View style={styles.pips}>
              {Array.from({ length: targetScore }).map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.pip,
                    i < tm.score && { backgroundColor: accent },
                  ]}
                />
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (c: PaletteColors) => ({
  row: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
  },
  cell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center' as const,
    backgroundColor: c.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: c.surfaceBorder,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    gap: 2,
  },
  label: {
    color: c.textSecondary,
    fontSize: 10,
    fontWeight: '900' as const,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
    maxWidth: '100%' as const,
  },
  score: {
    color: c.textPrimary,
    fontSize: 22,
    fontWeight: '900' as const,
  },
  pips: {
    flexDirection: 'row' as const,
    gap: 4,
    marginTop: 2,
  },
  pip: {
    width: 8,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.surface2,
  },
});
