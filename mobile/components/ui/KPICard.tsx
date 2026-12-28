/**
 * TrọCare Mobile — KPI Card Component
 * Dashboard stat display card with icon, value, label, and optional trend.
 */

import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';

interface KPICardProps {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  trend?: { value: string; positive?: boolean };
  color?: string;
  style?: ViewStyle;
}

export default function KPICard({ label, value, icon, trend, color, style }: KPICardProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const accent = color || colors.primary;
  return (
    <View style={[styles.card, style]}>
      <View style={styles.header}>
        {icon && (
          <View style={[styles.iconContainer, { backgroundColor: `${accent}20` }]}>
            {icon}
          </View>
        )}
        {trend && (
          <View style={[styles.trend, { backgroundColor: trend.positive ? colors.successLight : colors.dangerLight }]}>
            <Text style={[styles.trendText, { color: trend.positive ? colors.successDark : colors.danger }]}>
              {trend.value}
            </Text>
          </View>
        )}
      </View>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trend: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  trendText: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
  },
  value: {
    fontSize: 28,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -1,
    marginBottom: 2,
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    letterSpacing: -0.1,
  },
});
