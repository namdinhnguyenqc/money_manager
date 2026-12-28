/**
 * TrọCare Mobile — Root Layout
 * Handles:
 * - Font loading (Inter from Google Fonts)
 * - Auth state hydration
 * - Auth-based routing: login → complete-profile → main tabs
 * - Auth event listener for 401/403 redirects
 */

import { useEffect, useState } from 'react';
import * as Notifications from 'expo-notifications';
import * as SystemUI from 'expo-system-ui';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, View, StyleSheet, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import AppIcon from '@/components/ui/AppIcon';
import type { NativeStackHeaderProps } from '@react-navigation/native-stack';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/store/authStore';
import { useFacilityStore } from '@/store/facilityStore';
import { useThemeStore } from '@/store/themeStore';
import { clearApiMemoryCache, ensureFreshAccessToken, setAuthEventListener } from '@/lib/api';
import { initAppLifecycle } from '@/lib/appLifecycle';
import { logPerfEvent, markAppStart } from '@/lib/telemetry/appPerformance';
import Colors, { useThemeColors } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { AppErrorBoundary, SystemErrorProvider } from '@/components/ui/SystemErrorProvider';
import WebAlertHost, { installWebAlertBridge } from '@/components/ui/WebAlertHost';

installWebAlertBridge();
import {
  consumeNotificationResponseOnce,
  getNotificationRoute,
  registerPushIfAlreadyAllowed,
} from '@/lib/pushNotifications';

// Keep splash screen visible while loading
SplashScreen.preventAutoHideAsync();
markAppStart();

function GlobalDemoBanner() {
  // Demo indicator lives quietly inside Tab "Quản lý" footer so the top of every screen stays pure & uncluttered.
  return null;
}

function AppStackHeader({ navigation, options, back }: NativeStackHeaderProps) {
  const router = useRouter();
  const { isDemo } = useAuthStore();
  const colors = useThemeColors();
  const title = typeof options.title === 'string' ? options.title : '';
  const headerLeft = options.headerLeft?.({
    canGoBack: Boolean(back),
    tintColor: colors.textPrimary,
  });
  const headerRight = options.headerRight?.({
    canGoBack: Boolean(back),
    tintColor: colors.textPrimary,
  });

  const handleBack = () => {
    if (back && navigation.canGoBack()) {
      navigation.goBack();
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.headerSafeArea, { backgroundColor: colors.surface }]}
    >
      <View
        style={[
          styles.header,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <View style={styles.headerSide}>
          {headerLeft ?? (
            <TouchableOpacity
              onPress={handleBack}
              hitSlop={10}
              style={[styles.headerBackButton, { backgroundColor: colors.surfaceMuted }]}
              accessibilityRole="button"
              accessibilityLabel="Quay lại"
            >
              <AppIcon name="chevron-back" size={20} color={colors.textPrimary} />
            </TouchableOpacity>
          )}
        </View>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
          {title}
        </Text>
        <View style={[styles.headerSide, styles.headerRight]}>{headerRight}</View>
      </View>
    </SafeAreaView>
  );
}

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const { isAuthenticated, isProfileCompleted, approvalStatus, onboardingStep, isDemo, isHydrated, hydrate, logout } = useAuthStore();
  const isDark = useThemeStore((s) => s.isDark);
  const hydrateTheme = useThemeStore((s) => s.hydrate);
  const colors = useThemeColors();
  const { width: winWidth } = useWindowDimensions();
  const useDesktopPhoneFrame = Platform.OS === 'web' && winWidth > 520;
  const [fontWaitExpired, setFontWaitExpired] = useState(false);
  const canEnterApp = isProfileCompleted && approvalStatus === 'ACTIVE' && onboardingStep === 'DONE';

  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });
  const fontsReady = fontsLoaded || Boolean(fontError) || fontWaitExpired;

  // Font loading is cosmetic and must never block authentication/navigation.
  // If the native font loader stalls on a specific Android build, continue
  // with the platform fallback and let the font finish loading later.
  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const fallback = setTimeout(() => {
      setFontWaitExpired(true);
      logPerfEvent('FONT_LOAD_FALLBACK', { timeoutMs: 1500 });
    }, 1500);
    return () => clearTimeout(fallback);
  }, [fontError, fontsLoaded]);

  // Hydrate auth & theme state, match native window background, and wire AppState lifecycle
  useEffect(() => {
    hydrateTheme();
    hydrate();

    const cleanupLifecycle = initAppLifecycle({
      onBackground: () => {
        logPerfEvent('APP_BACKGROUNDED');
      },
      onBeforeResumeNotify: async ({ awayMs }) => {
        logPerfEvent('APP_RESUMED', { awayMs });
        // Mark memory TTLs stale after ≥15s away while preserving stale snapshots
        // for zero-flash rendering while focused screens revalidate quietly.
        if (awayMs >= 15_000) {
          clearApiMemoryCache('app_resume');
          useFacilityStore.getState().markStale();
        }
        // Proactively refresh an expiring JWT before focused screens fire requests.
        if (useAuthStore.getState().isAuthenticated) {
          await ensureFreshAccessToken(90).catch(() => undefined);
        }
      },
    });

    return cleanupLifecycle;
  }, [hydrate]);

  useEffect(() => {
    if (!isAuthenticated || !canEnterApp || isDemo) return;
    registerPushIfAlreadyAllowed().catch((error) => {
      console.warn('Unable to refresh push token:', error?.message || error);
    });
  }, [isAuthenticated, canEnterApp, isDemo]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    const openNotification = async (response: Notifications.NotificationResponse) => {
      const state = useAuthStore.getState();
      const canOpen =
        state.isAuthenticated &&
        state.isProfileCompleted &&
        state.approvalStatus === 'ACTIVE' &&
        state.onboardingStep === 'DONE';
      if (!canOpen) return;
      const shouldOpen = await consumeNotificationResponseOnce(response).catch(() => false);
      if (!active || !shouldOpen) return;
      const data = response.notification.request.content.data as Record<string, unknown>;
      const route = getNotificationRoute(data);
      if (route) router.push(route as any);
    };
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void openNotification(response);
    });
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) void openNotification(response);
    }).catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, [router]);

  // Set up auth event listener for 401/403
  useEffect(() => {
    setAuthEventListener((event) => {
      if (event === 'logout') {
        logout();
        router.replace('/(auth)/login');
      } else if (event === 'profile_required') {
        router.replace('/(auth)/complete-profile');
      } else if (event === 'pending_approval') {
        router.replace('/(auth)/pending-approval');
      }
    });
  }, [router, logout]);

  // Hand off to a usable route on the first React commit. Auth and fonts hydrate
  // in the background; neither may hold a blocking app-level loading screen.
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  // Hide immediately when local boot state is ready.
  useEffect(() => {
    if (fontsReady && isHydrated) {
      SplashScreen.hideAsync().catch(() => {});
      logPerfEvent("NAVIGATION_READY", { authenticated: isAuthenticated });
    }
  }, [fontsReady, isHydrated, isAuthenticated]);

  // Auth-based routing guard
  useEffect(() => {
    if (!fontsReady || !isHydrated) return;

    const segs = segments as string[];
    const inAuthGroup = segs[0] === '(auth)';

    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (isAuthenticated && !isProfileCompleted && segs[1] !== 'complete-profile') {
      router.replace('/(auth)/complete-profile');
    } else if (isAuthenticated && isProfileCompleted && !canEnterApp && segs[1] !== 'pending-approval') {
      router.replace('/(auth)/pending-approval');
    } else if (isAuthenticated && canEnterApp && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [isAuthenticated, isProfileCompleted, canEnterApp, segments, fontsReady, isHydrated, router]);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  return (
    <GestureHandlerRootView
      style={[
        styles.root,
        {
          backgroundColor: useDesktopPhoneFrame
            ? isDark
              ? '#050609'
              : '#E6E9F0'
            : colors.background,
        },
        useDesktopPhoneFrame && styles.webDesktopBackdrop,
      ]}
    >
      <View
        style={[
          styles.appFrame,
          { backgroundColor: colors.background },
          useDesktopPhoneFrame && [
            styles.webPhoneShell,
            {
              borderColor: isDark ? '#25293A' : '#D5D9E4',
              ...(Platform.OS === 'web'
                ? ({
                    boxShadow: isDark
                      ? '0 24px 64px rgba(0,0,0,0.65)'
                      : '0 20px 56px rgba(15,20,36,0.12)',
                  } as any)
                : {}),
            },
          ],
        ]}
      >
      <SafeAreaProvider>
        <AppErrorBoundary>
          <SystemErrorProvider>
            <ToastProvider>
              <StatusBar style="light" />
              <GlobalDemoBanner />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.background },
                  animation: Platform.OS === 'ios' ? 'default' : 'slide_from_right',
                  animationDuration: 220,
                  gestureEnabled: true,
                  fullScreenGestureEnabled: true,
                  freezeOnBlur: Platform.OS === 'ios',
                  header: (props) => <AppStackHeader {...props} />,
                }}
              >
                <Stack.Screen name="(auth)" options={{ headerShown: false, animation: 'fade' }} />
                <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
              </Stack>
              <WebAlertHost />
            </ToastProvider>
          </SystemErrorProvider>
        </AppErrorBoundary>
      </SafeAreaProvider>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  webDesktopBackdrop: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  appFrame: {
    flex: 1,
    width: '100%',
  },
  webPhoneShell: {
    maxWidth: 420,
    width: '100%',
    height: '100%',
    maxHeight: 880,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  headerSafeArea: {
    backgroundColor: Colors.surface,
  },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.surface,
    paddingHorizontal: 16,
    gap: 8,
  },
  headerSide: {
    minWidth: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  headerBackButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontFamily: Typography.fontFamily.bold,
    letterSpacing: -0.25,
    color: Colors.textPrimary,
  },
  demoBanner: {
    paddingHorizontal: 14,
    paddingBottom: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  demoBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  demoDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  demoBannerText: {
    fontSize: 10.5,
    fontFamily: Typography.fontFamily.medium,
    letterSpacing: 0.1,
  },
});
