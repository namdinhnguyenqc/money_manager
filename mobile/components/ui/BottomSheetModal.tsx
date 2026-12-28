/**
 * TrọCare Mobile — Standardized Animated Bottom Sheet Modal (Design System v3.0)
 * Smooth Reanimated exponential slide-up (250ms outExpo) + backdrop fade (180ms)
 * across iOS, Android, and Web (replaces choppy RN-Web instant snap).
 */

import React, { useEffect } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import { MotionTokens, Radius } from '@/constants/DesignSystem';
import Typography from '@/constants/Typography';

interface BottomSheetModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxHeightPct?: `${number}%`;
  scrollable?: boolean;
}

export default function BottomSheetModal({
  visible,
  title,
  subtitle,
  onClose,
  children,
  footer,
  maxHeightPct = '86%',
  scrollable = true,
}: BottomSheetModalProps) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const backdropOpacity = useSharedValue(0);
  const sheetY = useSharedValue(28);
  const sheetOpacity = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    if (reducedMotion) {
      backdropOpacity.value = 1;
      sheetY.value = 0;
      sheetOpacity.value = 1;
      return;
    }
    backdropOpacity.value = 0;
    sheetY.value = 32;
    sheetOpacity.value = 0.01;
    backdropOpacity.value = withTiming(1, {
      duration: 180,
      easing: MotionTokens.easing.outQuart,
    });
    sheetY.value = withTiming(0, {
      duration: MotionTokens.duration.sheet,
      easing: MotionTokens.easing.outExpo,
    });
    sheetOpacity.value = withTiming(1, {
      duration: 180,
      easing: MotionTokens.easing.outQuart,
    });
  }, [backdropOpacity, reducedMotion, sheetOpacity, sheetY, visible]);

  const backdropAnim = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const sheetAnim = useAnimatedStyle(() => ({
    opacity: sheetOpacity.value,
    transform: [{ translateY: sheetY.value }],
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }, backdropAnim]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              maxHeight: maxHeightPct,
              paddingBottom: footer ? 0 : Math.max(insets.bottom + 14, 24),
            },
            sheetAnim,
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted }]}
              activeOpacity={0.74}
              accessibilityRole="button"
              accessibilityLabel="Đóng"
            >
              <AppIcon name="close" size={19} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {scrollable ? (
            <ScrollView
              contentContainerStyle={styles.body}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={styles.body}>{children}</View>
          )}

          {footer ? (
            <View
              style={[
                styles.footer,
                {
                  backgroundColor: colors.surface,
                  borderTopColor: colors.border,
                  paddingBottom: Math.max(insets.bottom + 10, 16),
                },
              ]}
            >
              {footer}
            </View>
          ) : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet,
    paddingTop: 10,
    overflow: 'hidden',
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: 16.5,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.2,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 18,
    gap: 12,
  },
  footer: {
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
