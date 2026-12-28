/**
 * TrọCare Mobile — Animated Segmented Control (Design System v3.0)
 * Smooth Reanimated exponential sliding active pill (200ms outQuart) with optional icons & alert dots.
 */

import React, { useEffect, useState } from 'react';
import {
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import { MotionTokens, Radius, getSurfaceShadow } from '@/constants/DesignSystem';
import Typography from '@/constants/Typography';
import { useThemeStore } from '@/store/themeStore';

export interface SegmentedOption<T extends string> {
  key: T;
  label: string;
  icon?: AppIconName;
  badgeDot?: boolean;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}

const TRACK_PADDING = 4;

export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  style,
}: SegmentedControlProps<T>) {
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const reducedMotion = useReducedMotion();
  const [trackWidth, setTrackWidth] = useState(0);

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.key === value),
  );
  const count = Math.max(1, options.length);
  const pillWidth = trackWidth > TRACK_PADDING * 2 ? (trackWidth - TRACK_PADDING * 2) / count : 0;

  const translateX = useSharedValue(selectedIndex * pillWidth);

  useEffect(() => {
    const target = selectedIndex * pillWidth;
    if (pillWidth <= 0) return;
    if (reducedMotion) {
      translateX.value = target;
      return;
    }
    translateX.value = withTiming(target, {
      duration: MotionTokens.duration.normal,
      easing: MotionTokens.easing.outQuart,
    });
  }, [pillWidth, reducedMotion, selectedIndex, translateX]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const nextW = e.nativeEvent.layout.width;
    if (nextW > 0 && Math.abs(nextW - trackWidth) > 0.5) {
      setTrackWidth(nextW);
      translateX.value = selectedIndex * ((nextW - TRACK_PADDING * 2) / count);
    }
  };

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const pillHeight = size === 'sm' ? 32 : 38;

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.track,
        {
          backgroundColor: colors.surfaceMuted,
          borderColor: colors.border,
          borderRadius: size === 'sm' ? Radius.md : Radius.control,
        },
        style,
      ]}
      accessibilityRole="tablist"
    >
      {pillWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activePill,
            {
              width: pillWidth,
              height: pillHeight,
              borderRadius: size === 'sm' ? Radius.xs : Radius.sm,
              backgroundColor: colors.surface,
            },
            getSurfaceShadow(isDark),
            indicatorStyle,
          ]}
        />
      ) : null}

      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[styles.tabBtn, { height: pillHeight }]}
            onPress={() => onChange(opt.key)}
            activeOpacity={0.78}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            {opt.icon ? (
              <AppIcon
                name={opt.icon}
                size={size === 'sm' ? 14 : 15}
                color={active ? colors.textPrimary : colors.textSecondary}
              />
            ) : null}
            <Text
              style={[
                styles.tabLabel,
                {
                  fontSize: size === 'sm' ? 12.5 : 13,
                  color: active ? colors.textPrimary : colors.textSecondary,
                  fontFamily: active ? Typography.fontFamily.semibold : Typography.fontFamily.medium,
                },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
            {opt.badgeDot ? (
              <View style={[styles.dot, { backgroundColor: colors.danger }]} />
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: TRACK_PADDING,
    borderWidth: 1,
    position: 'relative',
  },
  activePill: {
    position: 'absolute',
    left: TRACK_PADDING,
    top: TRACK_PADDING,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    zIndex: 1,
    paddingHorizontal: 6,
  },
  tabLabel: {
    letterSpacing: -0.1,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
});
