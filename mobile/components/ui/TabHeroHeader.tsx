/**
 * TrọCare Mobile — Minimalist Top Header Shell (Design System v4.0 — Apple / Stripe / Revolut)
 * Replaces the heavy blue hero banner with a calm, pure neutral canvas header
 * so content, numbers, and cards carry the hierarchy without color fatigue.
 */

import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '@/constants/Colors';
import { useAuthStore } from '@/store/authStore';

interface TabHeroHeaderProps {
  children: React.ReactNode;
  paddingBottom?: number;
  style?: StyleProp<ViewStyle>;
}

export default function TabHeroHeader({
  children,
  paddingBottom = 14,
  style,
}: TabHeroHeaderProps) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const isDemo = useAuthStore((s) => s.isDemo);
  const topPad = isDemo ? 12 : Math.max(insets.top + 8, 16);

  return (
    <View
      style={[
        styles.headerShell,
        {
          backgroundColor: colors.background,
          paddingTop: topPad,
          paddingBottom,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  headerShell: {
    paddingHorizontal: 16,
  },
});
