/**
 * TrọCare Mobile — Standardized Theme-Aware Button Component (Light & Dark Mode)
 */

import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useThemeColors } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type ButtonVariant =
  | 'primary'
  | 'soft-primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'danger-outline'
  | 'danger-ghost'
  | 'success'
  | 'warning';

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  fullWidth?: boolean;
  debounceMs?: number;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}

const SOLID_VARIANTS = new Set<ButtonVariant>(['primary', 'danger', 'success', 'warning']);

export default function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  iconRight,
  fullWidth = false,
  debounceMs = 350,
  style,
  textStyle,
  accessibilityLabel,
}: ButtonProps) {
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const isDisabled = disabled || loading;
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const pressOpacity = useSharedValue(1);
  const lastPressAt = useRef(0);

  const animStyle = useAnimatedStyle(() => ({
    opacity: isDisabled ? 0.45 : pressOpacity.value,
    transform: [{ scale: scale.value }],
  }));

  const variantBox: Record<ButtonVariant, ViewStyle> = {
    primary: {
      backgroundColor: colors.ctaBg,
      borderColor: colors.ctaBg,
      ...(!isDark
        ? Platform.select({
            web: { boxShadow: '0 2px 10px rgba(82, 102, 235, 0.24)' } as any,
            ios: {
              shadowColor: '#5266EB',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.2,
              shadowRadius: 6,
            },
            android: { elevation: 2 },
          })
        : {}),
    },
    'soft-primary': { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
    secondary: { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
    outline: { backgroundColor: colors.surface, borderColor: colors.borderStrong },
    ghost: { backgroundColor: 'transparent', borderColor: 'transparent' },
    danger: {
      backgroundColor: colors.danger,
      borderColor: colors.danger,
    },
    'danger-outline': { backgroundColor: colors.surface, borderColor: colors.dangerBorder },
    'danger-ghost': { backgroundColor: 'transparent', borderColor: 'transparent' },
    success: {
      backgroundColor: colors.success,
      borderColor: colors.success,
    },
    warning: {
      backgroundColor: colors.warning,
      borderColor: colors.warning,
    },
  };

  const variantText: Record<ButtonVariant, TextStyle> = {
    primary: { color: colors.ctaText },
    'soft-primary': { color: colors.textPrimary },
    secondary: { color: colors.textPrimary },
    outline: { color: colors.textPrimary },
    ghost: { color: colors.textSecondary },
    danger: { color: colors.textWhite },
    'danger-outline': { color: colors.danger },
    'danger-ghost': { color: colors.danger },
    success: { color: colors.textWhite },
    warning: { color: colors.textWhite },
  };

  const spinnerColor =
    variant === 'primary'
      ? colors.ctaText
      : SOLID_VARIANTS.has(variant)
      ? colors.textWhite
      : variant === 'danger-outline' || variant === 'danger-ghost'
      ? colors.danger
      : colors.textPrimary;

  const handlePressIn = () => {
    if (isDisabled) return;
    pressOpacity.value = withTiming(0.88, { duration: 80, easing: Easing.out(Easing.quad) });
    if (!reducedMotion) {
      scale.value = withTiming(0.975, { duration: 80, easing: Easing.out(Easing.quad) });
    }
  };

  const handlePressOut = () => {
    pressOpacity.value = withTiming(1, { duration: 130, easing: Easing.out(Easing.cubic) });
    if (!reducedMotion) {
      scale.value = withTiming(1, { duration: 135, easing: Easing.out(Easing.cubic) });
    }
  };

  const handlePress = () => {
    if (isDisabled) return;
    if (debounceMs > 0) {
      const now = Date.now();
      if (now - lastPressAt.current < debounceMs) return;
      lastPressAt.current = now;
    }
    onPress();
  };

  return (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      accessibilityLabel={accessibilityLabel || title}
      style={[
        styles.base,
        variantBox[variant],
        styles[`size_${size}`],
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        animStyle,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={spinnerColor} />
      ) : (
        <View style={styles.content}>
          {icon ? <View>{icon}</View> : null}
          <Text
            style={[styles.text, variantText[variant], styles[`textSize_${size}`], textStyle]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {iconRight ? <View>{iconRight}</View> : null}
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  fullWidth: { width: '100%' },
  disabled: { opacity: 0.48 },
  size_xs: { minHeight: 36, paddingVertical: 6, paddingHorizontal: 11, borderRadius: 10 },
  size_sm: { minHeight: 40, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 12 },
  size_md: { minHeight: 46, paddingVertical: 11, paddingHorizontal: 16, borderRadius: 12 },
  size_lg: { minHeight: 50, paddingVertical: 13, paddingHorizontal: 20, borderRadius: 14 },
  text: { fontFamily: Typography.fontFamily.semibold, letterSpacing: -0.15 },
  textSize_xs: { fontSize: 12 },
  textSize_sm: { fontSize: 13 },
  textSize_md: { fontSize: 14.5 },
  textSize_lg: { fontSize: 15 },
});
