import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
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

const W = 360;
const H = 240;
const VX = 180; // vanishing point x
const HORIZON = 70;

function Tower({ x, accent, dark }: { x: number; accent: string; dark: string }) {
  return (
    <>
      <Rect x={x} y={30} width={34} height={58} rx={3} fill={dark} stroke={accent} strokeWidth={2} />
      <Rect x={x - 4} y={22} width={42} height={12} rx={2} fill={dark} stroke={accent} strokeWidth={2} />
      <Polygon points={`${x - 4},22 ${x + 2},12 ${x + 8},22`} fill={accent} />
      <Polygon points={`${x + 14},22 ${x + 17},10 ${x + 20},22`} fill={accent} />
      <Polygon points={`${x + 26},22 ${x + 32},12 ${x + 38},22`} fill={accent} />
      <Rect x={x + 12} y={52} width={10} height={18} rx={5} fill={accent} opacity={0.35} />
    </>
  );
}


function Decor({ arena }: { arena: ArenaTheme }) {
  const a = arena.accent;
  const items: React.ReactNode[] = [];
  switch (arena.pattern) {
    case 'grid': // windows / tiles
      for (let i = 0; i < 4; i++)
        items.push(
          <Rect key={i} x={82 + i * 52} y={34} width={36} height={30} rx={3} fill={a} fillOpacity={0.12} stroke={a} strokeOpacity={0.5} strokeWidth={1.5} />,
          <Line key={`m${i}`} x1={100 + i * 52} y1={34} x2={100 + i * 52} y2={64} stroke={a} strokeOpacity={0.4} />
        );
      break;
    case 'diag': // curtains / stripes
      for (let i = 0; i < 9; i++)
        items.push(<Line key={i} x1={80 + i * 25} y1={68} x2={100 + i * 25} y2={26} stroke={a} strokeOpacity={0.3} strokeWidth={4} />);
      break;
    case 'diamond': // gems
      for (let i = 0; i < 5; i++)
        items.push(<Polygon key={i} points={`${96 + i * 42},30 ${106 + i * 42},44 ${96 + i * 42},58 ${86 + i * 42},44`} fill={a} fillOpacity={0.25} stroke={a} strokeOpacity={0.7} strokeWidth={1.5} />);
      break;
    case 'arcs': // neon arches
      for (let i = 0; i < 4; i++)
        items.push(<Ellipse key={i} cx={VX} cy={HORIZON} rx={30 + i * 22} ry={20 + i * 12} fill="none" stroke={a} strokeOpacity={0.55 - i * 0.1} strokeWidth={2.5} />);
      break;
    case 'chevron': // pillars
      for (let i = 0; i < 4; i++)
        items.push(<Rect key={i} x={92 + i * 56} y={28} width={10} height={42} fill={a} fillOpacity={0.3} stroke={a} strokeOpacity={0.6} />);
      items.push(<Polygon key="roof" points={`80,28 ${VX},8 280,28`} fill={a} fillOpacity={0.15} stroke={a} strokeOpacity={0.5} />);
      break;
    default: // rays / sunburst
      for (let i = -5; i <= 5; i++)
        items.push(<Line key={i} x1={VX} y1={HORIZON} x2={VX + i * 40} y2={0} stroke={a} strokeOpacity={0.28} strokeWidth={5} />);
  }
  return <>{items}</>;
}

/**
 * Lightweight Clash-Royale-style arena scene: sky, perspective floor,
 * two towers and a glowing pedestal. Pure SVG, no images, no animation.
 */
const styles = StyleSheet.create({
  prop: { position: 'absolute', top: 6, alignSelf: 'center', fontSize: 40, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 8 },
});

export const ArenaStage = React.memo(function ArenaStage({ arena }: { arena: ArenaTheme }) {
  const floorLines: number[] = [];
  for (let i = -6; i <= 6; i++) floorLines.push(i);
  const rows = [HORIZON + 8, HORIZON + 22, HORIZON + 42, HORIZON + 68, HORIZON + 100, HORIZON + 140];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={arena.bgEnd} stopOpacity="1" />
            <Stop offset="1" stopColor={arena.bgStart} stopOpacity="1" />
          </LinearGradient>
          <LinearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={arena.accent} stopOpacity="0.10" />
            <Stop offset="1" stopColor={arena.accent} stopOpacity="0.32" />
          </LinearGradient>
          <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={arena.accent} stopOpacity="0.55" />
            <Stop offset="1" stopColor={arena.accent} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={W} height={H} fill="url(#sky)" />
        {/* stars / dots */}
        <Circle cx={60} cy={20} r={1.5} fill={arena.accent} opacity={0.5} />
        <Circle cx={150} cy={12} r={1} fill={arena.accent} opacity={0.4} />
        <Circle cx={250} cy={22} r={1.5} fill={arena.accent} opacity={0.5} />
        <Circle cx={310} cy={10} r={1} fill={arena.accent} opacity={0.4} />
        {/* floor */}
        <Polygon points={`0,${H} 0,${HORIZON} ${W},${HORIZON} ${W},${H}`} fill="url(#floor)" />
        {rows.map((y) => (
          <Line key={`r${y}`} x1={0} y1={y} x2={W} y2={y} stroke={arena.accent} strokeOpacity={0.22} strokeWidth={1} />
        ))}
        {floorLines.map((i) => (
          <Line
            key={`v${i}`}
            x1={VX}
            y1={HORIZON}
            x2={VX + i * 70}
            y2={H}
            stroke={arena.accent}
            strokeOpacity={0.2}
            strokeWidth={1}
          />
        ))}
        <Line x1={0} y1={HORIZON} x2={W} y2={HORIZON} stroke={arena.accent} strokeOpacity={0.6} strokeWidth={2} />
        <Decor arena={arena} />
        {/* towers */}
        <Tower x={16} accent={arena.accent} dark={arena.bgStart} />
        <Tower x={W - 50} accent={arena.accent} dark={arena.bgStart} />
        {/* pedestal under the PLAY button */}
        <Ellipse cx={VX} cy={H - 40} rx={150} ry={46} fill="url(#glow)" />
        <Ellipse cx={VX} cy={H - 30} rx={128} ry={22} fill="none" stroke={arena.accent} strokeOpacity={0.55} strokeWidth={2} />
        {/* border */}
        <Rect x={1} y={1} width={W - 2} height={H - 2} rx={14} fill="none" stroke={arena.accent} strokeOpacity={0.8} strokeWidth={2} />
      </Svg>
      <Text allowFontScaling={false} style={styles.prop}>{arena.icon}</Text>
    </View>
  );
});
