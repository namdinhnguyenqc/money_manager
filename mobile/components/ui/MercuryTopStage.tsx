/**
 * TrọCare Mobile — Full-Bleed Obsidian-Indigo Top Stage
 * Fuses the navigation Header and Hero financial summary into ONE seamless sculpted
 * dark metallic gradient surface from y = 0, curving cleanly into the light/dark body below.
 * Eliminates disconnected white bars, black button bricks, and floating icon clutter.
 */

import React, { useId } from 'react';
import { Platform, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';

interface MercuryTopStageProps {
  /** Standard left title (22px SemiBold white). Omit when passing custom `left`. */
  title?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  /** Hero content seamlessly integrated below the top bar inside the same gradient */
  children?: React.ReactNode;
  paddingBottom?: number;
  /** Optional override for bottom corner radius (e.g., 0 on Home when overlapping dock sits over seam) */
  bottomRadius?: number;
  /** Optional horizontal padding override for children (useful for edge-to-edge swipeable card deck) */
  contentFullBleed?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function MercuryTopStage({
  title,
  left,
  right,
  children,
  paddingBottom = 20,
  bottomRadius = 26,
  contentFullBleed = false,
  style,
}: MercuryTopStageProps) {
  const isDark = useThemeStore((s) => s.isDark);
  const insets = useSafeAreaInsets();
  const topPad = Math.max(insets.top + 8, Platform.OS === 'web' ? 14 : 16);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const stageGradId = `trocareStageGrad_${uid}`;
  const aquaGlowId = `trocareAquaGlow_${uid}`;
  const blueGlowId = `trocareBlueGlow_${uid}`;

  // Vibrant TrọCare Royal Blue → Aqua Ribbon Gradient (Light) & Deep Sapphire Blue (Dark)
  const cStart = isDark ? '#07173B' : '#0A2C82';
  const cMid = isDark ? '#0B2866' : '#0057FF';
  const cEnd = isDark ? '#0E3975' : '#0096DC';
  const aquaGlow = '#16E0CC';
  const blueGlow = isDark ? '#2563EB' : '#38BDF8';

  return (
    <View
      style={[
        styles.shell,
        {
          backgroundColor: cStart,
          borderBottomLeftRadius: bottomRadius,
          borderBottomRightRadius: bottomRadius,
        },
        isDark ? styles.shellDark : styles.shellLight,
        style,
      ]}
    >
      {/* Continuous TrọCare Royal Blue → Aqua Gradient Background */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={stageGradId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={cStart} stopOpacity="1" />
              <Stop offset="0.54" stopColor={cMid} stopOpacity="1" />
              <Stop offset="1" stopColor={cEnd} stopOpacity="1" />
            </LinearGradient>
            <RadialGradient id={aquaGlowId} cx="0.92" cy="0.12" rx="0.62" ry="0.66">
              <Stop offset="0" stopColor={aquaGlow} stopOpacity={isDark ? '0.24' : '0.38'} />
              <Stop offset="0.55" stopColor={aquaGlow} stopOpacity={isDark ? '0.06' : '0.12'} />
              <Stop offset="1" stopColor={aquaGlow} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id={blueGlowId} cx="0.14" cy="0.88" rx="0.58" ry="0.60">
              <Stop offset="0" stopColor={blueGlow} stopOpacity={isDark ? '0.22' : '0.28'} />
              <Stop offset="1" stopColor={blueGlow} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${stageGradId})`} />
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${aquaGlowId})`} />
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${blueGlowId})`} />
        </Svg>
      </View>

      <View style={[{ paddingTop: topPad, paddingBottom }]}>
        {/* Unified Top Navigation Row */}
        <View style={[styles.topRow, styles.inner]}>
          <View style={styles.leftSlot}>
            {left ?? (
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
            )}
          </View>
          {right ? <View style={styles.rightSlot}>{right}</View> : null}
        </View>

        {/* Integrated Hero Content */}
        {children ? (
          <View style={[styles.heroBody, !contentFullBleed && styles.inner]}>{children}</View>
        ) : null}
      </View>

      {/* Subtle bottom rim highlight on Dark Mode */}
      {isDark && bottomRadius > 0 ? <View style={styles.darkBottomRim} pointerEvents="none" /> : null}
    </View>
  );
}

/** Bare clean Bell/Action icon for H3 Private Banking Header (zero circular sticker clutter) */
export function StageBareBellBtn({
  onPress,
  accessibilityLabel = 'Thông báo',
  hasDot,
  badgeCount,
}: {
  onPress: () => void;
  accessibilityLabel?: string;
  hasDot?: boolean;
  badgeCount?: number;
}) {
  const showDot = Boolean(hasDot || (badgeCount && badgeCount > 0));
  return (
    <TouchableOpacity
      style={styles.bareBellBtn}
      onPress={onPress}
      activeOpacity={0.68}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <AppIcon name="bell" size={22} color="#FFFFFF" weight="regular" />
      {showDot ? <View style={styles.bareBellDot} /> : null}
    </TouchableOpacity>
  );
}

/** Cohesive Frosted-Glass Circular Header Action inside MercuryTopStage */
export function StageIconBtn({
  icon,
  onPress,
  accessibilityLabel,
  badgeCount,
  active,
  disabled,
}: {
  icon: AppIconName;
  onPress: () => void;
  accessibilityLabel: string;
  badgeCount?: number;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[
        styles.glassIconBtn,
        active && styles.glassIconBtnActive,
        disabled && styles.disabled,
      ]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.68}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <AppIcon
        name={icon}
        size={18}
        color={active ? '#111420' : 'rgba(255, 255, 255, 0.90)'}
        weight={active ? 'bold' : 'regular'}
      />
      {badgeCount && badgeCount > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

/** Sleek Luminous Pearl-White Primary Action Pill inside MercuryTopStage (`+ Tạo`, `+ Thêm`, `+ Ghi`) */
export function StagePrimaryBtn({
  label,
  icon = 'add',
  onPress,
  accessibilityLabel,
  disabled,
}: {
  label: string;
  icon?: AppIconName;
  onPress: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  const isDark = useThemeStore((s) => s.isDark);
  const bg = isDark ? '#16E0CC' : '#FFFFFF';
  const ink = '#071633';
  return (
    <TouchableOpacity
      style={[styles.primaryBtn, { backgroundColor: bg }, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
    >
      <AppIcon name={icon} size={13} color={ink} weight="bold" />
      <Text style={[styles.primaryBtnText, { color: ink }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/** Sleek Translucent Glass Selector Pill inside MercuryTopStage (e.g., Facility / Wallet switcher) */
export function StageGlassSelector({
  icon,
  label,
  onPress,
  accessibilityLabel,
}: {
  icon?: AppIconName;
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  return (
    <TouchableOpacity
      style={styles.glassSelector}
      onPress={onPress}
      activeOpacity={0.72}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {icon ? <AppIcon name={icon} size={14} color="rgba(255, 255, 255, 0.78)" /> : null}
      <Text style={styles.glassSelectorText} numberOfLines={1}>
        {label}
      </Text>
      <AppIcon name="chevron-down" size={12} color="rgba(255, 255, 255, 0.62)" weight="bold" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: 'hidden',
    position: 'relative',
  },
  shellLight: {
    ...Platform.select({
      web: { boxShadow: '0 8px 24px rgba(14, 17, 28, 0.14)' } as any,
      ios: {
        shadowColor: '#0E111C',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.16,
        shadowRadius: 16,
      },
      android: { elevation: 5 },
    }),
  },
  shellDark: {
    borderBottomWidth: 1,
    borderColor: 'rgba(148, 163, 255, 0.16)',
  },
  darkBottomRim: {
    position: 'absolute',
    bottom: 0,
    left: 24,
    right: 24,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  inner: {
    paddingHorizontal: 18,
  },
  topRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  leftSlot: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rightSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 0,
  },
  title: {
    fontSize: 21,
    lineHeight: 26,
    fontFamily: Typography.fontFamily.semibold,
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  heroBody: {
    marginTop: 16,
  },
  glassIconBtn: {
    position: 'relative',
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bareBellBtn: {
    position: 'relative',
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bareBellDot: {
    position: 'absolute',
    top: 5,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FB7185',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  glassIconBtnActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: '#E04848',
    borderWidth: 1.5,
    borderColor: '#161C31',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 9,
    fontFamily: Typography.fontFamily.bold,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  primaryBtn: {
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 13,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  primaryBtnText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: '#111420',
    letterSpacing: -0.1,
  },
  glassSelector: {
    flexShrink: 1,
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  glassSelectorText: {
    flexShrink: 1,
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: '#FFFFFF',
    letterSpacing: -0.15,
  },
  disabled: {
    opacity: 0.45,
  },
});

export default MercuryTopStage;
