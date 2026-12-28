/**
 * TrọCare Mobile — Theme-Aware Elevated Surface Card (DS v3.0)
 * Uses canonical `getSurfaceShadow` & `Radius.card` tokens, with smooth tactile
 * Reanimated `PressableScale` feedback when interactive (`onPress`).
 */

import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useThemeColors } from '@/constants/Colors';
import { MotionTokens, Radius, getSurfaceShadow } from '@/constants/DesignSystem';
import { PressableScale } from '@/components/ui/Motion';
import { useThemeStore } from '@/store/themeStore';

interface CardProps {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  noBorder?: boolean;
  elevated?: boolean;
  accessibilityLabel?: string;
}

export default function Card({
  children,
  onPress,
  style,
  padding = 16,
  noBorder = false,
  elevated = true,
  accessibilityLabel,
}: CardProps) {
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);

  const cardStyle: StyleProp<ViewStyle> = [
    styles.card,
    { backgroundColor: colors.surface },
    elevated && getSurfaceShadow(isDark),
    !noBorder && { borderWidth: 1, borderColor: colors.border },
    { padding },
    style,
  ];

  if (onPress) {
    return (
      <PressableScale
        onPress={onPress}
        scaleTo={MotionTokens.pressScale.card}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={cardStyle}
      >
        {children}
      </PressableScale>
    );
  }

  return <View style={cardStyle}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.card,
  },
});
