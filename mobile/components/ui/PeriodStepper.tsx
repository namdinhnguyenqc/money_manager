/**
 * TrọCare Mobile — Minimal Period Stepper (Light & Obsidian Hero Variants)
 * Clean borderless `[ ‹ T12/2026 › ]` stepper designed to live seamlessly inside Hero Cards
 * or inline rows without adding heavy pill clutter.
 */

import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import Typography from '@/constants/Typography';

interface PeriodStepperProps {
  month: number;
  year: number;
  onPrev: () => void;
  onNext: () => void;
  disableNext?: boolean;
  /** 'hero' renders translucent white glass control inside dark MercuryHeroCard */
  variant?: 'default' | 'hero';
  style?: StyleProp<ViewStyle>;
}

export default function PeriodStepper({
  month,
  year,
  onPrev,
  onNext,
  disableNext = false,
  variant = 'default',
  style,
}: PeriodStepperProps) {
  const colors = useThemeColors();
  const isHero = variant === 'hero';
  const arrowColor = isHero ? 'rgba(255, 255, 255, 0.72)' : colors.textSecondary;
  const labelColor = isHero ? 'rgba(255, 255, 255, 0.94)' : colors.textPrimary;

  return (
    <View
      style={[
        styles.shell,
        isHero
          ? styles.heroShell
          : { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
        style,
      ]}
    >
      <TouchableOpacity
        style={styles.arrowBtn}
        onPress={onPrev}
        hitSlop={6}
        activeOpacity={0.65}
        accessibilityRole="button"
        accessibilityLabel="Tháng trước"
      >
        <AppIcon name="chevron-back" size={12} color={arrowColor} weight="bold" />
      </TouchableOpacity>
      <Text style={[styles.label, { color: labelColor }]} numberOfLines={1}>
        T{month}/{year}
      </Text>
      <TouchableOpacity
        style={[styles.arrowBtn, disableNext && styles.disabled]}
        onPress={() => !disableNext && onNext()}
        disabled={disableNext}
        hitSlop={6}
        activeOpacity={0.65}
        accessibilityRole="button"
        accessibilityLabel="Tháng sau"
      >
        <AppIcon name="chevron-forward" size={12} color={arrowColor} weight="bold" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    height: 28,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 2,
    gap: 1,
  },
  heroShell: {
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  arrowBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.28,
  },
  label: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 4,
    letterSpacing: -0.1,
  },
});
