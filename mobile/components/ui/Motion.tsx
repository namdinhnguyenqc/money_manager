/**
 * TrọCare Mobile — Unified Reanimated Motion & Transition Primitives (DS v3.0)
 * Restraint-first exponential fintech motion (outQuart / outExpo, zero bounce, honors reduced motion).
 * Provides:
 * - `runAfterTransition`: defers secondary work until slide settles
 * - `ScreenReveal`: smooth 180ms enter transition (safe on reduced-motion & headless)
 * - `TabScreenTransition`: focus-triggered subtle cross-fade + 4px glide on tab switch
 * - `StaggerItem`: capped sibling stagger (<= 6 items × 28ms) for list/grid rhythm
 * - `FadeInCard`: gentle section reveal
 * - `PressableScale`: crisp 90ms tactile press feedback + anti-double-tap guard
 * - `AnimatedProgressBar`: smooth exponential width fill
 */

import React, { useCallback, useEffect, useRef } from 'react';
import {
  InteractionManager,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { MotionTokens } from '@/constants/DesignSystem';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Schedules a work callback right after the native navigation slide finishes
 * (capped at maxDelayMs so a slow animation never stalls data loading).
 */
export function runAfterTransition(callback: () => void, maxDelayMs = 140): () => void {
  let done = false;
  let handle: ReturnType<typeof InteractionManager.runAfterInteractions> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const fire = () => {
    if (done) return;
    done = true;
    if (timer) clearTimeout(timer);
    callback();
  };

  handle = InteractionManager.runAfterInteractions(fire);
  timer = setTimeout(fire, maxDelayMs);

  return () => {
    done = true;
    if (timer) clearTimeout(timer);
    handle?.cancel();
  };
}

export function FadeInCard({
  children,
  delay = 0,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(reducedMotion ? 1 : 0.01);
  const translateY = useSharedValue(reducedMotion ? 0 : 6);

  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }
    const cfg = {
      duration: MotionTokens.duration.normal,
      easing: MotionTokens.easing.outQuart,
    };
    opacity.value = delay > 0 ? withDelay(delay, withTiming(1, cfg)) : withTiming(1, cfg);
    translateY.value = delay > 0 ? withDelay(delay, withTiming(0, cfg)) : withTiming(0, cfg);
  }, [delay, opacity, reducedMotion, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
}

/**
 * Smooth capped sibling stagger for list items & grid cards.
 * Capped at first 6 visible items (max 168ms total delay) so long lists stay instant.
 */
export function StaggerItem({
  children,
  index,
  style,
}: {
  children: React.ReactNode;
  index: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const shouldAnimate = !reducedMotion && index < MotionTokens.duration.staggerCap;
  const opacity = useSharedValue(shouldAnimate ? 0.01 : 1);
  const translateY = useSharedValue(shouldAnimate ? 7 : 0);

  useEffect(() => {
    if (!shouldAnimate) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }
    const delay = Math.min(index, MotionTokens.duration.staggerCap) * MotionTokens.duration.staggerStep;
    const cfg = {
      duration: 185,
      easing: MotionTokens.easing.outQuart,
    };
    opacity.value = withDelay(delay, withTiming(1, cfg));
    translateY.value = withDelay(delay, withTiming(0, cfg));
  }, [index, opacity, shouldAnimate, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
}

/**
 * Smooth 180ms exponential reveal when a screen mounts or completes skeleton loading.
 */
export function ScreenReveal({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(reducedMotion ? 1 : 0.01);
  const translateY = useSharedValue(reducedMotion ? 0 : 6);

  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }
    const cfg = { duration: 180, easing: MotionTokens.easing.outQuart };
    opacity.value = withTiming(1, cfg);
    translateY.value = withTiming(0, cfg);
  }, [opacity, reducedMotion, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
}

/**
 * Focus-triggered smooth tab scene transition (170ms cross-fade + 4px upward glide)
 * so switching across the 5 bottom tabs feels crisp and fluid on Web, iOS & Android.
 */
export function TabScreenTransition({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  const translateY = useSharedValue(0);
  const mountedRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (reducedMotion) {
        opacity.value = 1;
        translateY.value = 0;
        return;
      }
      if (!mountedRef.current) {
        mountedRef.current = true;
        opacity.value = 0.01;
        translateY.value = 6;
      } else {
        opacity.value = 0.72;
        translateY.value = 4;
      }
      const cfg = { duration: 170, easing: MotionTokens.easing.outQuart };
      opacity.value = withTiming(1, cfg);
      translateY.value = withTiming(0, cfg);
    }, [opacity, reducedMotion, translateY]),
  );

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[{ flex: 1 }, animStyle, style]}>{children}</Animated.View>;
}

/**
 * Tactile pressable wrapper with Reanimated exponential scale feedback and built-in
 * anti-double-tap navigation lock (default 350ms).
 */
export function PressableScale({
  children,
  onPress,
  style,
  scaleTo = MotionTokens.pressScale.button,
  debounceMs = 350,
  disabled,
  ...rest
}: Omit<PressableProps, 'style'> & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  debounceMs?: number;
}) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const pressOpacity = useSharedValue(1);
  const lastPressRef = useRef(0);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pressOpacity.value,
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn: PressableProps['onPressIn'] = (e) => {
    if (!disabled) {
      pressOpacity.value = withTiming(0.88, {
        duration: MotionTokens.duration.press,
        easing: MotionTokens.easing.outQuart,
      });
      if (!reducedMotion) {
        scale.value = withTiming(scaleTo, {
          duration: MotionTokens.duration.press,
          easing: MotionTokens.easing.outQuart,
        });
      }
    }
    rest.onPressIn?.(e);
  };

  const handlePressOut: PressableProps['onPressOut'] = (e) => {
    pressOpacity.value = withTiming(1, {
      duration: MotionTokens.duration.release,
      easing: MotionTokens.easing.outQuart,
    });
    if (!reducedMotion) {
      scale.value = withTiming(1, {
        duration: MotionTokens.duration.release,
        easing: MotionTokens.easing.outQuart,
      });
    }
    rest.onPressOut?.(e);
  };

  const handlePress: PressableProps['onPress'] = (e) => {
    if (disabled || !onPress) return;
    if (debounceMs > 0) {
      const now = Date.now();
      if (now - lastPressRef.current < debounceMs) return;
      lastPressRef.current = now;
    }
    onPress(e);
  };

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      style={[animStyle, style]}
    >
      {children}
    </AnimatedPressable>
  );
}

export function AnimatedProgressBar({
  percent,
  color,
  trackColor = '#E2E8F0',
  height = 6,
  style,
}: {
  percent: number;
  color: string;
  trackColor?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const progress = useSharedValue(reducedMotion ? clamped : 0);

  useEffect(() => {
    if (reducedMotion) {
      progress.value = clamped;
      return;
    }
    progress.value = withTiming(clamped, {
      duration: 380,
      easing: MotionTokens.easing.outExpo,
    });
  }, [clamped, progress, reducedMotion]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${progress.value}%`,
  }));

  return (
    <Animated.View
      style={[
        {
          height,
          borderRadius: height / 2,
          backgroundColor: trackColor,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <Animated.View
        style={[
          {
            height: '100%',
            borderRadius: height / 2,
            backgroundColor: color,
          },
          fillStyle,
        ]}
      />
    </Animated.View>
  );
}
