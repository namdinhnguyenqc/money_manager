/**
 * TrọCare Mobile — Standardized Stack Header Action Primitives (Design System v2)
 * Guarantees uniform >= 40px touch ergonomics & visual language across every Stack screen.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import Typography from '@/constants/Typography';

interface HeaderIconActionProps {
  icon: AppIconName;
  onPress: () => void;
  accessibilityLabel: string;
  tone?: 'soft' | 'primary' | 'danger';
  disabled?: boolean;
}

export function HeaderIconAction({
  icon,
  onPress,
  accessibilityLabel,
  tone = 'soft',
  disabled = false,
}: HeaderIconActionProps) {
  const colors = useThemeColors();
  const bg =
    tone === 'primary'
      ? colors.ctaBg
      : tone === 'danger'
      ? colors.dangerLight
      : colors.surfaceMuted;
  const iconColor =
    tone === 'primary'
      ? colors.ctaText
      : tone === 'danger'
      ? colors.danger
      : colors.textPrimary;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.74}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[styles.iconBtn, { backgroundColor: bg }, disabled && styles.disabled]}
    >
      <AppIcon name={icon} size={19} color={iconColor} />
    </TouchableOpacity>
  );
}

interface HeaderPillActionProps {
  label: string;
  icon?: AppIconName;
  onPress: () => void;
  accessibilityLabel?: string;
  variant?: 'primary' | 'soft';
  disabled?: boolean;
}

export function HeaderPillAction({
  label,
  icon,
  onPress,
  accessibilityLabel,
  variant = 'primary',
  disabled = false,
}: HeaderPillActionProps) {
  const colors = useThemeColors();
  const isPrimary = variant === 'primary';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.76}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      style={[
        styles.pillBtn,
        {
          backgroundColor: isPrimary ? colors.ctaBg : colors.surfaceMuted,
        },
        disabled && styles.disabled,
      ]}
    >
      {icon ? (
        <AppIcon
          name={icon}
          size={15}
          color={isPrimary ? colors.ctaText : colors.textPrimary}
        />
      ) : null}
      <Text
        style={[
          styles.pillText,
          { color: isPrimary ? colors.ctaText : colors.textPrimary },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    letterSpacing: -0.1,
  },
  disabled: {
    opacity: 0.5,
  },
});
