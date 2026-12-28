/**
 * TrọCare Mobile — Main Tab Navigator (PO P0 Upgrade)
 * 5 Clear Landlord Operations Tabs with real Phosphor Fill/Regular active state,
 * soft active indicator pill, and live overdue invoice badge:
 * 1. Trang chủ (Home Dashboard)
 * 2. Phòng (Sơ đồ phòng + Cơ sở)
 * 3. Hóa đơn (Monthly Billing + live red overdue badge)
 * 4. Thu/Chi (Cashflow Ledger)
 * 5. Quản lý (Operations Hub, Settings & Account)
 */

import { useEffect, useId, useRef } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import { logPerfEvent, markScreenFocus } from '@/lib/telemetry/appPerformance';
import MonthlyCostGate from '@/components/owner/MonthlyCostGate';
import { useBadgeStore } from '@/store/badgeStore';
import { useThemeStore } from '@/store/themeStore';

type TabIconProps = {
  name: AppIconName;
  color: string;
  focused: boolean;
  badgeCount?: number;
};

function TabIcon({ name, color, focused, badgeCount }: TabIconProps) {
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(focused ? 1 : 0.96);

  useEffect(() => {
    if (reducedMotion) {
      scale.value = 1;
      return;
    }
    scale.value = withTiming(focused ? 1.05 : 0.96, {
      duration: 150,
      easing: Easing.out(Easing.cubic),
    });
  }, [focused, reducedMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <View style={styles.tabIconWrap}>
      <Animated.View style={[styles.tabIconShell, animStyle]}>
        <AppIcon
          name={name}
          size={21}
          color={color}
          weight={focused ? 'duotone' : 'regular'}
        />
        {badgeCount && badgeCount > 0 ? (
          <View
            style={[
              styles.tabBadge,
              { backgroundColor: colors.danger, borderColor: colors.surface },
            ]}
          >
            <Text style={styles.tabBadgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

/** Signature #01 Private Navy Raised Center Gradient Tab Icon (Hóa đơn) */
function CenterInvoiceTabIcon({
  focused,
  badgeCount,
}: {
  focused: boolean;
  badgeCount?: number;
}) {
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(focused ? 1.04 : 1);
  const orbGradId = `centerOrbGrad_${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  useEffect(() => {
    if (reducedMotion) {
      scale.value = 1;
      return;
    }
    scale.value = withTiming(focused ? 1.06 : 1, {
      duration: 160,
      easing: Easing.out(Easing.cubic),
    });
  }, [focused, reducedMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <View style={styles.centerSlotWrap}>
      <Animated.View
        style={[
          styles.centerOrbOuter,
          {
            borderColor: colors.surface,
            ...(isDark
              ? {}
              : Platform.select({
                  web: { boxShadow: '0 6px 16px rgba(0, 87, 255, 0.34)' } as any,
                  ios: {
                    shadowColor: '#0057FF',
                    shadowOffset: { width: 0, height: 6 },
                    shadowOpacity: 0.34,
                    shadowRadius: 12,
                  },
                  android: { elevation: 6 },
                })),
          },
          animStyle,
        ]}
      >
        <View style={[styles.centerOrbFill, { backgroundColor: '#0057FF' }]}>
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Svg width="100%" height="100%" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id={orbGradId} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#0057FF" stopOpacity="1" />
                  <Stop offset="0.56" stopColor="#0088F2" stopOpacity="1" />
                  <Stop offset="1" stopColor="#00C8B8" stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${orbGradId})`} />
            </Svg>
          </View>
          <View style={{ zIndex: 2, alignItems: 'center', justifyContent: 'center' }}>
            <AppIcon name="receipt-text" size={22} color="#FFFFFF" weight={focused ? 'fill' : 'bold'} />
          </View>
        </View>
        {badgeCount && badgeCount > 0 ? (
          <View style={[styles.centerBadge, { borderColor: colors.surface }]}>
            <Text style={styles.tabBadgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

function getTabNameFromTarget(target?: string | null) {
  const value = String(target || 'unknown');
  if (value.startsWith('index')) return 'home';
  if (value.startsWith('facilities')) return 'facilities';
  if (value.startsWith('invoices')) return 'invoices';
  if (value.startsWith('transactions')) return 'transactions';
  if (value.startsWith('contracts')) return 'contracts';
  if (value.startsWith('reports')) return 'reports';
  if (value.startsWith('settings')) return 'settings';
  return value;
}

function SubTabBackButton() {
  const router = useRouter();
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)');
      }}
      style={[styles.subTabBackBtn, { backgroundColor: colors.surfaceMuted }]}
      activeOpacity={0.74}
      accessibilityRole="button"
      accessibilityLabel="Quay lại"
    >
      <AppIcon name="chevron-back" size={18} color={colors.textPrimary} weight="bold" />
    </TouchableOpacity>
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const overdueInvoiceCount = useBadgeStore((s) => s.overdueInvoiceCount);
  const lastTabPressAt = useRef<number | null>(null);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Tabs
        screenListeners={{
          tabPress: (event) => {
            lastTabPressAt.current = Date.now();
            logPerfEvent('TAB_SWITCH_START', { target: event.target || null });
          },
          focus: (event) => {
            const durationMs = lastTabPressAt.current ? Date.now() - lastTabPressAt.current : undefined;
            const tabName = getTabNameFromTarget(event.target);
            logPerfEvent('TAB_SWITCH_DONE', {
              target: event.target || null,
              tab: tabName,
              ...(durationMs !== undefined ? { durationMs } : {}),
            });
            markScreenFocus(tabName);
            lastTabPressAt.current = null;
          },
        }}
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          freezeOnBlur: true,
          sceneStyle: { backgroundColor: colors.background },
          headerStyle: {
            backgroundColor: colors.surface,
            height: 56 + insets.top,
            shadowColor: 'transparent',
            elevation: 0,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          },
          headerTitleStyle: {
            fontFamily: Typography.fontFamily.semibold,
            fontSize: 17,
            letterSpacing: -0.25,
            color: colors.textPrimary,
          },
          headerTitleAlign: 'center',
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarLabelStyle: {
            fontFamily: Typography.fontFamily.semibold,
            fontSize: 10.5,
            lineHeight: 13,
            letterSpacing: -0.05,
            marginTop: 2,
          },
          tabBarItemStyle: styles.tabBarItem,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopWidth: isDark ? 1 : 0,
            borderTopColor: colors.border,
            overflow: 'visible',
            height: 64 + Math.max(insets.bottom, Platform.OS === 'ios' ? 6 : 8),
            paddingBottom: Math.max(insets.bottom, Platform.OS === 'ios' ? 6 : 8),
            paddingTop: 0,
            ...(isDark
              ? {}
              : Platform.select({
                  web: { boxShadow: '0 -6px 22px rgba(7, 22, 51, 0.07)' } as any,
                  ios: {
                    shadowColor: '#071633',
                    shadowOffset: { width: 0, height: -6 },
                    shadowOpacity: 0.07,
                    shadowRadius: 14,
                  },
                  android: { elevation: 10 },
                })),
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Trang chủ',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name="house" color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="facilities"
          options={{
            title: 'Phòng',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name="building" color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="invoices"
          options={{
            title: 'Hóa đơn',
            headerShown: false,
            tabBarIcon: ({ focused }) => (
              <CenterInvoiceTabIcon
                focused={focused}
                badgeCount={overdueInvoiceCount}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="transactions"
          options={{
            title: 'Thu/Chi',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name="wallet" color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Quản lý',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name="layout-grid" color={color} focused={focused} />
            ),
          }}
        />
        <Tabs.Screen
          name="reports"
          options={{
            href: null,
            headerShown: true,
            title: 'Báo cáo',
            headerTitle: 'Báo cáo phân tích',
            headerLeft: () => <SubTabBackButton />,
            tabBarStyle: { display: 'none' },
          }}
        />
        <Tabs.Screen
          name="contracts"
          options={{
            href: null,
            headerShown: true,
            title: 'Hợp đồng',
            headerTitle: 'Hợp đồng thuê',
            headerLeft: () => <SubTabBackButton />,
            tabBarStyle: { display: 'none' },
          }}
        />
      </Tabs>
      <MonthlyCostGate />
    </View>
  );
}

const styles = StyleSheet.create({
  tabBarItem: { paddingVertical: 0, overflow: 'visible' },
  tabIconWrap: {
    position: 'relative',
    width: '100%',
    alignItems: 'center',
    paddingTop: 6,
  },
  centerSlotWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 30,
    width: 60,
    overflow: 'visible',
  },
  centerOrbOuter: {
    position: 'relative',
    marginTop: -24,
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerOrbFill: {
    width: '100%',
    height: '100%',
    borderRadius: 24,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#E11D48',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconShell: {
    position: 'relative',
    width: 44,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadge: {
    position: 'absolute',
    top: -3,
    right: 3,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3.5,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: {
    fontSize: 9.5,
    fontFamily: Typography.fontFamily.bold,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  subTabBackBtn: {
    width: 38,
    height: 38,
    marginLeft: 16,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
