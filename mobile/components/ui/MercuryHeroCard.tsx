/**
 * TrọCare Mobile — Sculpted Mercury Obsidian-Indigo Gradient Hero Card
 * Single high-contrast architectural focal point for financial overview tabs.
 * Powered by react-native-svg gradients (identical native rendering on iOS, Android & Web).
 */

import React, { useId } from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useThemeStore } from '@/store/themeStore';

interface MercuryHeroCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

export function MercuryHeroCard({ children, style, contentStyle }: MercuryHeroCardProps) {
  const isDark = useThemeStore((s) => s.isDark);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gradId = `mercuryObsidianGrad_${uid}`;
  const glowId = `mercurySpecularGlow_${uid}`;

  const cStart = isDark ? '#0D2249' : '#0B1D42';
  const cMid = isDark ? '#0A162F' : '#081736';
  const cEnd = isDark ? '#09283B' : '#092A44';
  const glowColor = isDark ? '#16E0CC' : '#00C8B8';

  return (
    <View
      style={[
        styles.shell,
        { backgroundColor: cStart },
        isDark ? styles.shellDark : styles.shellLight,
        style,
      ]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={cStart} stopOpacity="1" />
              <Stop offset="0.58" stopColor={cMid} stopOpacity="1" />
              <Stop offset="1" stopColor={cEnd} stopOpacity="1" />
            </LinearGradient>
            <RadialGradient id={glowId} cx="0.92" cy="0.08" rx="0.62" ry="0.78">
              <Stop offset="0" stopColor={glowColor} stopOpacity={isDark ? '0.26' : '0.30'} />
              <Stop offset="0.6" stopColor={glowColor} stopOpacity="0.06" />
              <Stop offset="1" stopColor={glowColor} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradId})`} />
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${glowId})`} />
        </Svg>
      </View>

      {/* Subtle specular top rim highlight */}
      <View style={styles.topRim} pointerEvents="none" />

      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  );
}

interface GradientProgressBarProps {
  /** 0 to 100 */
  percent: number;
  height?: number;
  darkSurface?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function GradientProgressBar({
  percent,
  height = 6,
  darkSurface = true,
  style,
}: GradientProgressBarProps) {
  const isDark = useThemeStore((s) => s.isDark);
  const barGradId = `mercuryBarGrad_${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const useLightStroke = darkSurface || isDark;
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const fillPct = clamped > 0 ? Math.max(clamped, 3) : 0;

  return (
    <View
      style={[
        styles.progressTrack,
        {
          height,
          borderRadius: height / 2,
          backgroundColor: useLightStroke ? 'rgba(255, 255, 255, 0.12)' : '#E4E7F0',
        },
        style,
      ]}
    >
      {fillPct > 0 ? (
        <View
          style={{
            width: `${fillPct}%`,
            height: '100%',
            borderRadius: height / 2,
            overflow: 'hidden',
            backgroundColor: useLightStroke ? '#5EEAD4' : '#0057FF',
          }}
        >
          <Svg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={barGradId} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={useLightStroke ? '#7DD3FC' : '#0057FF'} stopOpacity="1" />
                <Stop offset="1" stopColor={useLightStroke ? '#5EEAD4' : '#00C8B8'} stopOpacity="1" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${barGradId})`} />
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  shellLight: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    ...Platform.select({
      web: { boxShadow: '0 8px 24px rgba(15, 19, 36, 0.14)' } as any,
      ios: {
        shadowColor: '#0F1324',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.16,
        shadowRadius: 16,
      },
      android: { elevation: 4 },
    }),
  },
  shellDark: {
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 255, 0.18)',
  },
  topRim: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  content: {
    padding: 18,
  },
  progressTrack: {
    width: '100%',
    overflow: 'hidden',
  },
});

export default MercuryHeroCard;
