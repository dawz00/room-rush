import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Defs,
  Ellipse,
  Line,
  LinearGradient,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import type { ArenaTheme } from '@/components/ArenaHeroCard';

const W = 400;
const H = 800;
const VX = 200;
const HORIZON = 470;

function SubtlePattern({ arena }: { arena: ArenaTheme }) {
  const a = arena.accent;
  switch (arena.pattern) {
    case 'grid':
      return (
        <>
          {[0, 1, 2, 3].map((i) => (
            <Line
              key={`hg${i}`}
              x1={0}
              y1={120 + i * 90}
              x2={W}
              y2={120 + i * 90}
              stroke={a}
              strokeOpacity={0.05}
              strokeWidth={1}
            />
          ))}
        </>
      );
    case 'diag':
      return (
        <>
          {[-1, 0, 1, 2, 3, 4].map((i) => (
            <Line
              key={`d${i}`}
              x1={i * 95 - 40}
              y1={0}
              x2={i * 95 + 160}
              y2={HORIZON}
              stroke={a}
              strokeOpacity={0.05}
              strokeWidth={18}
            />
          ))}
        </>
      );
    case 'diamond':
      return (
        <>
          {[0, 1, 2].map((i) => {
            const cx = 80 + i * 120;
            const cy = 260;
            return (
              <Polygon
                key={`dm${i}`}
                points={`${cx},${cy - 36} ${cx + 28},${cy} ${cx},${cy + 36} ${cx - 28},${cy}`}
                fill="none"
                stroke={a}
                strokeOpacity={0.08}
                strokeWidth={1.5}
              />
            );
          })}
        </>
      );
    case 'arcs':
      return (
        <>
          {[0, 1, 2].map((i) => (
            <Ellipse
              key={`ar${i}`}
              cx={VX}
              cy={HORIZON}
              rx={110 + i * 55}
              ry={68 + i * 32}
              fill="none"
              stroke={a}
              strokeOpacity={0.08 - i * 0.02}
              strokeWidth={1.5}
            />
          ))}
        </>
      );
    case 'chevron':
      return (
        <>
          {[0, 1, 2, 3].map((i) => (
            <Rect
              key={`ch${i}`}
              x={48 + i * 96}
              y={120}
              width={18}
              height={HORIZON - 120}
              fill={a}
              fillOpacity={0.04}
            />
          ))}
        </>
      );
    default:
      return (
        <>
          {[-4, -2, 0, 2, 4].map((i) => (
            <Line
              key={`ry${i}`}
              x1={VX}
              y1={HORIZON}
              x2={VX + i * 75}
              y2={0}
              stroke={a}
              strokeOpacity={0.055}
              strokeWidth={22}
            />
          ))}
        </>
      );
  }
}

/**
 * Calm, full-tab atmospheric arena backdrop.
 * Blends smoothly into the active app theme color (bgColor) so it never
 * clashes or feels like a heavy protruding card.
 */
export const ArenaStage = React.memo(function ArenaStage({
  arena,
  bgColor,
}: {
  arena: ArenaTheme;
  bgColor: string;
}) {
  const floorRows = [HORIZON + 20, HORIZON + 52, HORIZON + 94, HORIZON + 148, HORIZON + 216];
  const floorCols = [-4, -3, -2, -1, 0, 1, 2, 3, 4];

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: bgColor }]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="arenaWash" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={arena.accent} stopOpacity="0.16" />
            <Stop offset="0.38" stopColor={arena.accent} stopOpacity="0.04" />
            <Stop offset="0.62" stopColor={arena.accent} stopOpacity="0.08" />
            <Stop offset="1" stopColor={arena.accent} stopOpacity="0.20" />
          </LinearGradient>
          <RadialGradient id="arenaGlow" cx="50%" cy="76%" r="48%">
            <Stop offset="0" stopColor={arena.accent} stopOpacity="0.26" />
            <Stop offset="0.6" stopColor={arena.accent} stopOpacity="0.07" />
            <Stop offset="1" stopColor={arena.accent} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="topGlow" cx="50%" cy="18%" r="55%">
            <Stop offset="0" stopColor={arena.accent} stopOpacity="0.18" />
            <Stop offset="1" stopColor={arena.accent} stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {/* Soft theme-harmonized wash */}
        <Rect x={0} y={0} width={W} height={H} fill="url(#arenaWash)" />
        <Rect x={0} y={0} width={W} height={H} fill="url(#topGlow)" />

        {/* Subtle geometric motif unique to arena type */}
        <SubtlePattern arena={arena} />

        {/* Very subtle horizon line & perspective floor in lower play zone */}
        <Line
          x1={0}
          y1={HORIZON}
          x2={W}
          y2={HORIZON}
          stroke={arena.accent}
          strokeOpacity={0.14}
          strokeWidth={1}
        />
        {floorRows.map((y) => (
          <Line
            key={`fr${y}`}
            x1={0}
            y1={y}
            x2={W}
            y2={y}
            stroke={arena.accent}
            strokeOpacity={0.09}
            strokeWidth={1}
          />
        ))}
        {floorCols.map((i) => (
          <Line
            key={`fc${i}`}
            x1={VX + i * 24}
            y1={HORIZON}
            x2={VX + i * 86}
            y2={H}
            stroke={arena.accent}
            strokeOpacity={0.08}
            strokeWidth={1}
          />
        ))}

        {/* Soft spotlight behind PLAY button area */}
        <Ellipse cx={VX} cy={615} rx={210} ry={125} fill="url(#arenaGlow)" />
        <Ellipse
          cx={VX}
          cy={650}
          rx={155}
          ry={34}
          fill="none"
          stroke={arena.accent}
          strokeOpacity={0.22}
          strokeWidth={1.5}
        />
      </Svg>

      {/* Faint atmospheric watermark icon */}
      <View style={styles.watermarkWrap}>
        <Text allowFontScaling={false} style={styles.watermarkIcon}>
          {arena.icon}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  watermarkWrap: {
    position: 'absolute',
    top: '28%',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  watermarkIcon: {
    fontSize: 124,
    opacity: 0.06,
  },
});
