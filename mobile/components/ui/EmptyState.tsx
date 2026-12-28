/**
 * TrọCare Mobile — Theme-Aware Empty State Component (Light & Dark Mode)
 */

import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Button from './Button';

interface EmptyStateProps {
  icon?: AppIconName;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: ViewStyle;
}

export default function EmptyState({
  icon = 'document-text-outline',
  title,
  description,
  actionLabel,
  onAction,
  style,
}: EmptyStateProps) {
  const colors = useThemeColors();

  return (
    <View style={[styles.container, style]} accessibilityRole="summary">
      <View style={[styles.iconContainer, { backgroundColor: colors.primarySoft }]}>
        <AppIcon name={icon} size={28} color={colors.primary} />
      </View>
      <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
      {description ? (
        <Text style={[styles.description, { color: colors.textMuted }]}>{description}</Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          title={actionLabel}
          onPress={onAction}
          variant="primary"
          size="sm"
          style={{ marginTop: 16 }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 32,
  },
  iconContainer: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.semibold,
    textAlign: 'center',
    letterSpacing: -0.2,
    marginBottom: 6,
  },
  description: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.regular,
    textAlign: 'center',
    lineHeight: 20,
    letterSpacing: -0.15,
  },
});
