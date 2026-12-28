/**
 * TrọCare Mobile — Standardized Theme-Aware Form Input (Light & Dark Mode)
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Platform,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import { MotionTokens } from '@/constants/DesignSystem';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';

interface InputProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  onClear?: () => void;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  icon?: React.ReactNode;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export default function Input({
  label,
  error,
  hint,
  required = false,
  disabled = false,
  clearable = false,
  onClear,
  containerStyle,
  inputStyle,
  icon,
  leftIcon,
  rightIcon,
  onFocus,
  onBlur,
  ...inputProps
}: InputProps) {
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const reducedMotion = useReducedMotion();
  const [isFocused, setIsFocused] = useState(false);
  const shakeX = useSharedValue(0);
  const prevErrorRef = useRef<string | undefined>(error);

  useEffect(() => {
    if (error && error !== prevErrorRef.current && !reducedMotion) {
      shakeX.value = withSequence(
        withTiming(-5, { duration: 45, easing: MotionTokens.easing.outQuart }),
        withTiming(5, { duration: 55, easing: MotionTokens.easing.outQuart }),
        withTiming(-3, { duration: 45, easing: MotionTokens.easing.outQuart }),
        withTiming(0, { duration: 55, easing: MotionTokens.easing.outQuart }),
      );
    }
    prevErrorRef.current = error;
  }, [error, reducedMotion, shakeX]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const activeLeftIcon = leftIcon || icon;
  const showClear = clearable && !disabled && Boolean(inputProps.value && String(inputProps.value).length > 0);

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <Text style={[styles.label, { color: colors.textSecondary }]}>
          {label}
          {required ? <Text style={{ color: colors.danger }}> *</Text> : null}
        </Text>
      ) : null}
      <Animated.View
        style={[
          styles.inputWrapper,
          { backgroundColor: colors.inputBg, borderColor: colors.borderStrong },
          isFocused && !error && { borderColor: colors.primary, borderWidth: 1.5, backgroundColor: colors.surface },
          error ? { borderColor: colors.danger, borderWidth: 1.5 } : null,
          disabled && { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
          shakeStyle,
        ]}
      >
        {activeLeftIcon ? <View style={styles.leftIcon}>{activeLeftIcon}</View> : null}
        <TextInput
          style={[
            styles.input,
            { color: disabled ? colors.textMuted : colors.textPrimary },
            inputStyle,
          ]}
          placeholderTextColor={colors.textMuted}
          editable={!disabled}
          accessibilityLabel={label}
          accessibilityState={{ disabled }}
          {...inputProps}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
        />
        {showClear ? (
          <TouchableOpacity
            onPress={() => {
              if (onClear) onClear();
              else inputProps.onChangeText?.('');
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Xóa nội dung"
            style={styles.clearBtn}
          >
            <AppIcon name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
        {rightIcon ? <View style={styles.rightIcon}>{rightIcon}</View> : null}
      </Animated.View>
      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
      {hint && !error ? <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 14 },
  label: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    marginBottom: 6,
    letterSpacing: -0.1,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  leftIcon: { paddingLeft: 12, justifyContent: 'center', alignItems: 'center' },
  clearBtn: { width: 30, height: 30, marginRight: 6, justifyContent: 'center', alignItems: 'center' },
  rightIcon: { paddingRight: 12, justifyContent: 'center', alignItems: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    width: '100%',
    paddingVertical: 11,
    paddingHorizontal: 13,
    fontSize: 14,
    fontFamily: Typography.fontFamily.regular,
    letterSpacing: -0.1,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  error: { marginTop: 5, fontSize: 12, fontFamily: Typography.fontFamily.medium },
  hint: { marginTop: 5, fontSize: 12, fontFamily: Typography.fontFamily.regular },
});
