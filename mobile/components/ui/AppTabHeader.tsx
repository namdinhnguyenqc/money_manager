/**
 * TrọCare Mobile — Refined Single-Row Mercury iOS Tab Header
 * - Pure elevated surface with crisp hairline bottom boundary (clearly separated from canvas)
 * - Unboxed borderless icon actions (zero noisy bordered circle bubbles!)
 * - Compact 32px Obsidian squircle primary CTA (`+ Tạo`, `+ Thêm`, `+ Ghi`)
 * - Optional flush bottom tab strip for clean view switching (zero chunky boxes inside header)
 */

import React from 'react';
import { Platform, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import { useAuthStore } from '@/store/authStore';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';

interface AppTabHeaderProps {
  /** Standard left page title (21px SemiBold). Omit if passing custom `left` node. */
  title?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  /** Optional flush bottom tab strip integrated into the header bottom hairline */
  children?: React.ReactNode;
  paddingBottom?: number;
  style?: StyleProp<ViewStyle>;
}

export default function AppTabHeader({
  title,
  left,
  right,
  children,
  paddingBottom,
  style,
}: AppTabHeaderProps) {
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const insets = useSafeAreaInsets();
  const isDemo = useAuthStore((s) => s.isDemo);
  const topPad = isDemo ? 4 : Math.max(insets.top + 4, 10);
  const resolvedBottom = paddingBottom ?? (children ? 0 : 4);

  return (
    <View
      style={[
        styles.shell,
        {
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
          paddingTop: topPad,
          paddingBottom: resolvedBottom,
        },
        !isDark && styles.shellShadow,
        style,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.leftSlot}>
          {left ?? (
            <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
              {title}
            </Text>
          )}
        </View>
        {right ? <View style={styles.rightSlot}>{right}</View> : null}
      </View>
      {children ? <View style={styles.subSlot}>{children}</View> : null}
    </View>
  );
}

/** Crisp borderless iOS-style header icon button (zero floating circle border clutter) */
export function HeaderCircleBtn({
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
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      style={[
        styles.iconBtn,
        active && { backgroundColor: colors.surfaceMuted },
        disabled && styles.disabled,
      ]}
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      activeOpacity={0.62}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <AppIcon
        name={icon}
        size={20}
        color={active ? colors.textPrimary : colors.textSecondary}
        weight={active ? 'bold' : 'regular'}
      />
      {badgeCount && badgeCount > 0 ? (
        <View
          style={[
            styles.badge,
            { backgroundColor: colors.danger, borderColor: colors.surface },
          ]}
        >
          <Text style={styles.badgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

/** Refined compact 32px Obsidian squircle primary CTA (`+ Thêm`, `+ Tạo`, `+ Ghi`) */
export function HeaderPrimaryPill({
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
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      style={[
        styles.primaryBtn,
        { backgroundColor: colors.ctaBg },
        disabled && styles.disabled,
      ]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
    >
      <AppIcon name={icon} size={13} color={colors.ctaText} weight="bold" />
      <Text style={[styles.primaryBtnText, { color: colors.ctaText }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  shell: {
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 10,
  },
  shellShadow: {
    ...Platform.select({
      web: { boxShadow: '0 1px 4px rgba(15, 19, 32, 0.035)' } as any,
      ios: {
        shadowColor: '#0F1320',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.035,
        shadowRadius: 4,
      },
      android: { elevation: 1 },
    }),
  },
  topRow: {
    height: 46,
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
    gap: 4,
    flexShrink: 0,
  },
  title: {
    fontSize: 21,
    lineHeight: 26,
    fontFamily: Typography.fontFamily.semibold,
    letterSpacing: -0.45,
  },
  subSlot: {
    marginTop: 2,
  },
  iconBtn: {
    position: 'relative',
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 15,
    height: 15,
    paddingHorizontal: 3.5,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 9,
    fontFamily: Typography.fontFamily.semibold,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  primaryBtn: {
    height: 32,
    borderRadius: 10,
    paddingHorizontal: 11,
    marginLeft: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  primaryBtnText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.medium,
    letterSpacing: -0.1,
  },
  disabled: {
    opacity: 0.45,
  },
});
