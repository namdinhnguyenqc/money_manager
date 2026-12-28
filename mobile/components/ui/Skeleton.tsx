/**
 * TrọCare Mobile — Reanimated Skeleton Loader & Top Revalidation Bar
 * UI-thread smooth shimmer (zero JS-thread jank) respecting OS reduced-motion.
 */

import React, { useEffect } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import Typography from '@/constants/Typography';

interface SkeletonProps {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export default function Skeleton({
  width = '100%',
  height = 16,
  borderRadius = 8,
  style,
}: SkeletonProps) {
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(0.45);

  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 0.6;
      return;
    }
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.88, { duration: 680, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.38, { duration: 680, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(opacity);
  }, [opacity, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        { backgroundColor: colors.surfaceMuted },
        { width: width as any, height, borderRadius },
        animStyle,
        style,
      ]}
    />
  );
}

/**
 * Disabled top header progress bar on mobile — native pull-to-refresh and
 * skeleton placeholders handle loading feedback cleanly without header clutter.
 */
export function TopLoadingBar(_props: { visible: boolean }) {
  return null;
}

/** Branded app boot / hydration loader (replaces raw ActivityIndicator splash) */
export function BrandBootLoader({ label = 'Đang chuẩn bị TrọCare...' }: { label?: string }) {
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: 680, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.96, { duration: 680, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(pulse);
  }, [pulse, reducedMotion]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  return (
    <View
      style={[styles.bootWrap, { backgroundColor: colors.background }]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
    >
      <Animated.View
        style={[
          styles.bootMark,
          { backgroundColor: colors.primarySoft, borderColor: colors.primarySoftBorder },
          pulseStyle,
        ]}
      >
        <AppIcon name="house" size={30} color={colors.primary} duotone />
      </Animated.View>
      <Text style={[styles.bootTitle, { color: colors.textPrimary }]}>TrọCare</Text>
      <Text style={[styles.bootSub, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

/** Card-shaped skeleton matching InvoiceCardSkeleton from web-admin */
export function CardSkeleton() {
  const colors = useThemeColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Skeleton width="35%" height={13} />
      <Skeleton width="68%" height={22} style={{ marginTop: 10 }} />
      <Skeleton width="42%" height={12} style={{ marginTop: 10 }} />
    </View>
  );
}

/** List item skeleton */
export function ListItemSkeleton() {
  return (
    <View style={styles.listItem}>
      <Skeleton width={40} height={40} borderRadius={12} />
      <View style={{ flex: 1, gap: 7 }}>
        <Skeleton width="62%" height={14} />
        <Skeleton width="42%" height={11} />
      </View>
      <Skeleton width={68} height={24} borderRadius={12} />
    </View>
  );
}

/** Detail page skeleton (hero card + 2 info sections) */
export function DetailScreenSkeleton() {
  const colors = useThemeColors();
  return (
    <View style={styles.detailWrap} accessibilityLabel="Đang tải chi tiết">
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.rowBetween}>
          <Skeleton width="45%" height={18} />
          <Skeleton width={76} height={24} borderRadius={12} />
        </View>
        <Skeleton width="60%" height={26} style={{ marginTop: 12 }} />
        <View style={styles.metaRow}>
          <Skeleton width="28%" height={34} borderRadius={10} />
          <Skeleton width="28%" height={34} borderRadius={10} />
          <Skeleton width="28%" height={34} borderRadius={10} />
        </View>
      </View>
      <CardSkeleton />
      <CardSkeleton />
    </View>
  );
}

/** List page skeleton (search bar + filter chips + list rows) */
export function ListScreenSkeleton({ rows = 5 }: { rows?: number }) {
  const colors = useThemeColors();
  return (
    <View style={styles.listWrap} accessibilityLabel="Đang tải danh sách">
      <Skeleton width="100%" height={42} borderRadius={12} />
      <View style={styles.chipRow}>
        <Skeleton width={76} height={34} borderRadius={10} />
        <Skeleton width={88} height={34} borderRadius={10} />
        <Skeleton width={80} height={34} borderRadius={10} />
      </View>
      {Array.from({ length: rows }, (_, idx) => (
        <View
          key={idx}
          style={[styles.listRowCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ListItemSkeleton />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  topBarTrack: {
    height: 2.5,
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  topBarRunner: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 2,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 4,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  detailWrap: {
    padding: 16,
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  listWrap: {
    padding: 16,
    gap: 10,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  listRowCard: {
    borderRadius: 14,
    borderWidth: 1,
  },
  bootWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
  },
  bootMark: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  bootTitle: {
    fontSize: 19,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.3,
  },
  bootSub: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
  },
});
