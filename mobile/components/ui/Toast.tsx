/**
 * TrọCare Mobile — Toast Notification Component
 * Semantic green/red/amber/blue accents, crisp hairline border (no border+shadow combo),
 * and full prefers-reduced-motion support.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import { useAuthStore } from '@/store/authStore';
import { useThemeStore } from '@/store/themeStore';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastProps {
  message: string;
  title?: string;
  type?: ToastType;
  visible: boolean;
  onDismiss: () => void;
  duration?: number;
}

function getToastConfig(colors: ThemePalette): Record<ToastType, { accent: string; softBg: string; icon: AppIconName }> {
  return {
    success: { accent: colors.success, softBg: colors.successLight, icon: 'checkmark-circle' },
    error: { accent: colors.danger, softBg: colors.dangerLight, icon: 'alert-circle' },
    warning: { accent: colors.warning, softBg: colors.warningLight, icon: 'warning' },
    info: { accent: colors.primary, softBg: colors.primaryLight, icon: 'information-circle' },
  };
}

const TOAST_TITLES: Record<ToastType, string> = {
  success: 'Đã hoàn tất',
  error: 'Chưa thể hoàn tất',
  warning: 'Cần kiểm tra lại',
  info: 'Thông tin',
};

export default function Toast({
  message,
  title,
  type = 'success',
  visible,
  onDismiss,
  duration = 3000,
}: ToastProps) {
  const translateY = useRef(new Animated.Value(-20)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(false);
  const insets = useSafeAreaInsets();
  const isDemo = useAuthStore((s) => s.isDemo);
  const isDark = useThemeStore((s) => s.isDark);
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const config = getToastConfig(colors)[type];
  const hasExplicitTitle = Boolean(title && title.trim() && title.trim() !== TOAST_TITLES[type]);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (visible) {
      progress.setValue(1);
      if (reduceMotion) {
        translateY.setValue(0);
        opacity.setValue(1);
      } else {
        translateY.setValue(-20);
        opacity.setValue(0);
        Animated.parallel([
          Animated.timing(translateY, { toValue: 0, duration: 180, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
        ]).start();
      }

      Animated.timing(progress, {
        toValue: 0,
        duration,
        useNativeDriver: false,
      }).start();

      const timer = setTimeout(onDismiss, duration);
      return () => clearTimeout(timer);
    }
  }, [visible, duration, message, title, type, onDismiss, progress, translateY, opacity, reduceMotion]);

  if (!visible) return null;

  return (
    <View pointerEvents="box-none" style={styles.overlay}>
      <Animated.View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[
          styles.container,
          {
            top: (isDemo ? 44 : Math.max(insets.top, 8)) + 62,
            opacity,
            transform: reduceMotion ? [] : [{ translateY }],
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Đóng thông báo"
          style={styles.toast}
        >
          <View style={[styles.iconShell, { backgroundColor: config.softBg }]}>
            <AppIcon name={config.icon} size={17} color={config.accent} />
          </View>
          <View style={styles.copy}>
            {hasExplicitTitle ? (
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
            ) : null}
            <Text style={hasExplicitTitle ? styles.text : styles.singleLineText} numberOfLines={2}>
              {message}
            </Text>
          </View>
          <View style={styles.closeButton}>
            <AppIcon name="close" size={16} color={colors.textMuted} />
          </View>
          <Animated.View
            style={[
              styles.progress,
              { backgroundColor: config.accent, transform: [{ scaleX: progress }] },
            ]}
          />
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const createStyles = (colors: ThemePalette, isDark: boolean) => StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
  },
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 40,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 46,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: isDark ? '#1B2942' : colors.surface,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(148,163,184,0.28)' : colors.borderStrong,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: isDark ? '0 6px 18px rgba(0,0,0,0.42)' : '0 6px 16px rgba(15,23,42,0.10)' } as any)
      : {
          shadowColor: '#0F172A',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: isDark ? 0.36 : 0.1,
          shadowRadius: 10,
          elevation: 5,
        }),
  },
  iconShell: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButton: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -4,
  },
  progress: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 3,
    width: '100%',
    transformOrigin: 'left',
  },
  copy: { flex: 1, minWidth: 0 },
  title: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: Typography.fontFamily.semibold,
    letterSpacing: -0.1,
    color: colors.textPrimary,
  },
  text: {
    marginTop: 2,
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  singleLineText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.semibold,
    lineHeight: 18,
    color: colors.textPrimary,
  },
});
