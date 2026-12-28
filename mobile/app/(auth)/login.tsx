/**
 * TrọCare Owner — Clean Minimalist Login Screen
 * Crisp white / dark-navy canvas with Royal Blue (#0057FF) as the sole primary accent.
 * Supports Email + Password Sign In AND Google Sign-In, with link to dedicated /(auth)/register.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Path } from 'react-native-svg';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import Config from '@/constants/Config';
import { useAuthStore } from '@/store/authStore';
import {
  getProfileCompleted,
  isDashboardReady,
  isPendingApproval,
  loginWithGoogle,
  loginWithPassword,
} from '@/lib/auth';
import { apiGet } from '@/lib/api';
import { finishLoginTimeline, markLoginTimeline, resetLoginTimeline } from '@/lib/telemetry/loginTimeline';

let GoogleSignin: any = null;
let GoogleStatusCodes: Record<string, string> = {};
try {
  const googleSigninModule = require('@react-native-google-signin/google-signin');
  GoogleSignin = googleSigninModule.GoogleSignin;
  GoogleStatusCodes = googleSigninModule.statusCodes || {};
} catch {
  if (__DEV__) console.warn('Google Sign-In native module not available.');
}

type FocusField = 'email' | 'password' | null;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const REMEMBER_ACCOUNT_KEY = 'trocare_remember_account';
const REMEMBERED_EMAIL_KEY = 'trocare_remembered_email';

function getGoogleLoginErrorMessage(error: any): string {
  const code = String(error?.code || '').toUpperCase();
  const rawMessage = String(error?.message || '');

  if (code === String(GoogleStatusCodes.PLAY_SERVICES_NOT_AVAILABLE || '').toUpperCase()) {
    return 'Google Play Services chưa sẵn sàng. Vui lòng cập nhật Google Play Services rồi thử lại.';
  }
  if (code === String(GoogleStatusCodes.IN_PROGRESS || '').toUpperCase()) {
    return 'Một phiên đăng nhập Google đang chạy. Vui lòng chờ vài giây rồi thử lại.';
  }
  if (code === '10' || code.includes('DEVELOPER_ERROR') || rawMessage.includes('DEVELOPER_ERROR')) {
    return 'Bản ứng dụng chưa được Google xác thực đúng. Vui lòng cập nhật TrọCare lên bản mới nhất.';
  }
  if (code === '8' || code.includes('INTERNAL_ERROR') || rawMessage.includes('INTERNAL_ERROR')) {
    return 'Google trên thiết bị đang gặp sự cố. Hãy kiểm tra tài khoản Google, cập nhật Google Play Services rồi thử lại.';
  }
  if (code === 'NETWORK_ERROR' || rawMessage.toLowerCase().includes('network')) {
    return 'Không thể kết nối Google. Vui lòng kiểm tra mạng rồi thử lại.';
  }
  if (error?.code === 'NETWORK_TIMEOUT' || rawMessage.includes('timed out')) {
    return 'Máy chủ đang khởi động hoặc mạng chậm. Vui lòng bấm đăng nhập lại sau vài giây.';
  }

  return 'Không thể đăng nhập bằng Google lúc này. Vui lòng thử lại.';
}

function GoogleMark({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </Svg>
  );
}

export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ registered?: string; email?: string }>();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { setUser, loginDemo } = useAuthStore();

  const [email, setEmail] = useState(() => (params.email ? String(params.email) : ''));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<FocusField>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [registeredNotice, setRegisteredNotice] = useState(params.registered === '1');
  const [rememberAccount, setRememberAccount] = useState(true);

  const busy = loading || googleLoading;

  useEffect(() => {
    let active = true;
    Promise.all([
      AsyncStorage.getItem(REMEMBER_ACCOUNT_KEY).catch(() => null),
      AsyncStorage.getItem(REMEMBERED_EMAIL_KEY).catch(() => null),
    ]).then(([savedFlag, savedEmail]) => {
      if (!active) return;
      const shouldRemember = savedFlag !== '0';
      setRememberAccount(shouldRemember);
      if (shouldRemember && savedEmail && !params.email) {
        setEmail(savedEmail);
      }
    });
    return () => {
      active = false;
    };
  }, [params.email]);

  const toggleRememberAccount = () => {
    if (busy) return;
    setRememberAccount((prev) => {
      const next = !prev;
      void AsyncStorage.setItem(REMEMBER_ACCOUNT_KEY, next ? '1' : '0').catch(() => {});
      if (!next) {
        void AsyncStorage.removeItem(REMEMBERED_EMAIL_KEY).catch(() => {});
      }
      return next;
    });
  };

  useEffect(() => {
    if (params.email) setEmail(String(params.email));
    if (params.registered === '1') {
      setRegisteredNotice(true);
      setFormError(null);
    }
  }, [params.email, params.registered]);

  const openPolicyPage = (path: '/terms' | '/privacy') => {
    Linking.openURL(`${Config.WEB_URL}${path}`).catch(() => {
      Alert.alert('Không thể mở liên kết', 'Vui lòng thử lại sau.');
    });
  };

  useEffect(() => {
    if (GoogleSignin) {
      try {
        GoogleSignin.configure({
          webClientId: Config.GOOGLE_WEB_CLIENT_ID,
          ...(Config.GOOGLE_IOS_CLIENT_ID ? { iosClientId: Config.GOOGLE_IOS_CLIENT_ID } : {}),
          offlineAccess: false,
          scopes: ['profile', 'email'],
        });
      } catch (e) {
        if (__DEV__) console.warn('Google Sign-in configure failed:', e);
      }
    }
    if (Platform.OS !== 'web') {
      apiGet('/health', { auth: false, timeoutMs: 5000, silentError: true }).catch(() => null);
    }
  }, []);

  const navigateAfterAuth = (data: any) => {
    const profileCompleted = getProfileCompleted(
      data.user,
      Boolean(data.profile?.is_profile_completed ?? data.profile?.isProfileCompleted),
    );
    setUser(data.user, profileCompleted);
    const pendingApproval = isPendingApproval(data.user, data.nextStep);
    const dashboardReady = isDashboardReady(data.user, data.nextStep);
    const target = !profileCompleted
      ? 'complete-profile'
      : pendingApproval || !dashboardReady
      ? 'pending-approval'
      : 'tabs';
    markLoginTimeline('NAVIGATE_HOME_START', { target });
    router.replace(
      !profileCompleted
        ? '/(auth)/complete-profile'
        : pendingApproval || !dashboardReady
        ? '/(auth)/pending-approval'
        : '/(tabs)',
    );
    markLoginTimeline('NAVIGATE_HOME_DONE');
  };

  const handleGoogleLogin = async () => {
    if (busy) return;
    setFormError(null);
    setRegisteredNotice(false);
    resetLoginTimeline();
    markLoginTimeline('LOGIN_BUTTON_CLICK', { provider: 'google' });

    if (!GoogleSignin) {
      setFormError(
        Platform.OS === 'web'
          ? 'Đăng nhập Google chỉ hoạt động trên ứng dụng Android/iOS. Trên web vui lòng dùng Email & Mật khẩu hoặc Dữ liệu mẫu.'
          : 'Google Sign-In không khả dụng trên thiết bị này.',
      );
      return;
    }

    setGoogleLoading(true);
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const result = await GoogleSignin.signIn();

      if (result.type === 'cancelled') {
        setGoogleLoading(false);
        return;
      }

      const idToken = result.data?.idToken;
      if (!idToken) {
        throw new Error('Google không trả về ID token. Kiểm tra cấu hình Web Client ID.');
      }

      const data = await loginWithGoogle(idToken);
      navigateAfterAuth(data);
      finishLoginTimeline({ success: true, provider: 'google' });
    } catch (error: any) {
      const msg = getGoogleLoginErrorMessage(error);
      finishLoginTimeline({ success: false, provider: 'google', message: String(error?.message || error) });
      setFormError(msg);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (busy) return;
    setFormError(null);
    setRegisteredNotice(false);

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setFormError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setFormError(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`);
      return;
    }

    resetLoginTimeline();
    markLoginTimeline('LOGIN_BUTTON_CLICK', { provider: 'email' });
    setLoading(true);
    try {
      const data = await loginWithPassword(trimmedEmail, password);
      if (rememberAccount) {
        await Promise.all([
          AsyncStorage.setItem(REMEMBER_ACCOUNT_KEY, '1'),
          AsyncStorage.setItem(REMEMBERED_EMAIL_KEY, trimmedEmail),
        ]).catch(() => {});
      } else {
        await Promise.all([
          AsyncStorage.setItem(REMEMBER_ACCOUNT_KEY, '0'),
          AsyncStorage.removeItem(REMEMBERED_EMAIL_KEY),
        ]).catch(() => {});
      }
      navigateAfterAuth(data);
      finishLoginTimeline({ success: true, provider: 'email' });
    } catch (error: any) {
      const msg =
        error?.code === 'NETWORK_TIMEOUT'
          ? 'Máy chủ phản hồi chậm. Vui lòng thử lại sau vài giây.'
          : error?.code === 'NETWORK_ERROR'
          ? 'Không có kết nối mạng. Kiểm tra Wi-Fi hoặc 4G và thử lại.'
          : String(error?.message || 'Đăng nhập thất bại. Kiểm tra lại email và mật khẩu.');
      setFormError(msg);
      finishLoginTimeline({ success: false, provider: 'email', message: msg });
    } finally {
      setLoading(false);
    }
  };

  const handleLocalDemoLogin = async () => {
    if (busy) return;
    resetLoginTimeline();
    markLoginTimeline('LOGIN_BUTTON_CLICK', { provider: 'local_demo' });
    setLoading(true);
    try {
      await loginDemo();
      markLoginTimeline('NAVIGATE_HOME_START', { target: 'tabs' });
      router.replace('/(tabs)');
      markLoginTimeline('NAVIGATE_HOME_DONE');
      finishLoginTimeline({ success: true, provider: 'local_demo' });
    } catch (error: any) {
      finishLoginTimeline({ success: false, provider: 'local_demo', message: String(error?.message || error) });
      setFormError(error?.message || 'Không thể mở dữ liệu mẫu.');
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Main Centered Content Block */}
          <View style={styles.mainBlock}>
            {/* Clean Minimal Brand Lockup */}
            <View style={styles.brandHeader}>
              <View style={styles.logoMark}>
                <Image
                  source={require('@/assets/brand/transparent/trocare-symbol-tc-transparent-256.png')}
                  style={styles.logoImage}
                  resizeMode="contain"
                />
              </View>
              <Text style={styles.title}>Đăng nhập</Text>
              <Text style={styles.subtitle}>Quản lý nhà trọ, hóa đơn & sổ quỹ TrọCare</Text>
            </View>

            {registeredNotice ? (
              <View style={styles.successBanner}>
                <AppIcon name="checkmark-circle" size={18} color={colors.successDark} />
                <Text style={styles.successText}>
                  Đăng ký thành công! Vui lòng đăng nhập bằng email và mật khẩu vừa tạo.
                </Text>
              </View>
            ) : null}

            {formError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <AppIcon name="alert-circle-outline" size={17} color={colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            ) : null}

            {/* Clean Inputs */}
            <View style={styles.fieldsWrap}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Email</Text>
                <View
                  style={[
                    styles.inputShell,
                    focusedField === 'email' && styles.inputShellFocused,
                  ]}
                >
                  <AppIcon name="mail-outline" size={18} color={colors.textMuted} />
                  <TextInput
                    value={email}
                    onChangeText={(v) => {
                      setEmail(v);
                      if (formError) setFormError(null);
                    }}
                    onFocus={() => setFocusedField('email')}
                    onBlur={() => setFocusedField(null)}
                    placeholder="name@example.com"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    returnKeyType="next"
                    editable={!busy}
                    style={styles.textInput}
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.fieldLabel}>Mật khẩu</Text>
                  <Text style={styles.passwordHint}>Tối thiểu 8 ký tự</Text>
                </View>
                <View
                  style={[
                    styles.inputShell,
                    focusedField === 'password' && styles.inputShellFocused,
                  ]}
                >
                  <AppIcon name="lock-closed-outline" size={18} color={colors.textMuted} />
                  <TextInput
                    value={password}
                    onChangeText={(v) => {
                      setPassword(v);
                      if (formError) setFormError(null);
                    }}
                    onFocus={() => setFocusedField('password')}
                    onBlur={() => setFocusedField(null)}
                    placeholder="Nhập mật khẩu"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    returnKeyType="done"
                    onSubmitEditing={handleSubmit}
                    editable={!busy}
                    style={styles.textInput}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    <AppIcon
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Remember Account Checkbox */}
            <TouchableOpacity
              style={styles.rememberRow}
              onPress={toggleRememberAccount}
              activeOpacity={0.74}
              disabled={busy}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberAccount }}
              accessibilityLabel="Ghi nhớ tài khoản"
            >
              <View style={[styles.checkbox, rememberAccount && styles.checkboxChecked]}>
                {rememberAccount ? (
                  <AppIcon name="checkmark" size={13} color="#FFFFFF" weight="bold" />
                ) : null}
              </View>
              <Text style={styles.rememberLabel}>Ghi nhớ tài khoản</Text>
            </TouchableOpacity>

            {/* Sole Royal Blue Focal CTA */}
            <TouchableOpacity
              style={[styles.primaryBtn, busy && styles.btnDisabled]}
              onPress={handleSubmit}
              activeOpacity={0.84}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Đăng nhập"
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Đăng nhập</Text>
              )}
            </TouchableOpacity>

            {/* Subtle Divider */}
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>hoặc</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Clean Google Sign-In */}
            <TouchableOpacity
              style={[styles.googleBtn, busy && styles.btnDisabled]}
              onPress={handleGoogleLogin}
              activeOpacity={0.8}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Tiếp tục với Google"
            >
              {googleLoading ? (
                <ActivityIndicator size="small" color={colors.textPrimary} />
              ) : (
                <>
                  <GoogleMark size={18} />
                  <Text style={styles.googleBtnText}>Tiếp tục với Google</Text>
                </>
              )}
            </TouchableOpacity>

            {__DEV__ ? (
              <TouchableOpacity
                style={styles.demoLinkRow}
                onPress={handleLocalDemoLogin}
                activeOpacity={0.72}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Dùng thử với nhà trọ mẫu"
              >
                <AppIcon name="sparkles-outline" size={14} color={colors.primary} />
                <Text style={styles.demoLinkText}>Dùng thử với nhà trọ mẫu</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Clean Pinned Bottom Footer */}
          <View style={styles.bottomFooter}>
            <TouchableOpacity
              style={styles.registerPromptRow}
              onPress={() => router.push('/(auth)/register' as any)}
              disabled={busy}
              activeOpacity={0.72}
              accessibilityRole="button"
              accessibilityLabel="Chưa có tài khoản? Đăng ký ngay"
            >
              <Text style={styles.registerPromptMuted}>Chưa có tài khoản? </Text>
              <Text style={styles.registerPromptLink}>Đăng ký ngay</Text>
            </TouchableOpacity>

            <Text style={styles.terms}>
              <Text style={styles.termsLink} onPress={() => openPolicyPage('/terms')}>
                Điều khoản sử dụng
              </Text>
              {' · '}
              <Text style={styles.termsLink} onPress={() => openPolicyPage('/privacy')}>
                Chính sách bảo mật
              </Text>
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemePalette, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: isDark ? colors.background : '#FFFFFF',
    },
    flex: {
      flex: 1,
    },
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingTop: 28,
      paddingBottom: 20,
      justifyContent: 'space-between',
    },
    mainBlock: {
      paddingTop: 12,
    },
    brandHeader: {
      alignItems: 'center',
      marginBottom: 28,
    },
    logoMark: {
      width: 56,
      height: 56,
      borderRadius: 16,
      backgroundColor: isDark ? '#0E224A' : '#EEF4FF',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(96, 165, 250, 0.24)' : '#DCE7FF',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    logoImage: {
      width: 32,
      height: 32,
    },
    title: {
      fontSize: 25,
      lineHeight: 31,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.5,
    },
    subtitle: {
      marginTop: 5,
      fontSize: 13.5,
      lineHeight: 19,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    successBanner: {
      marginBottom: 16,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      paddingHorizontal: 13,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: colors.successLight,
      borderWidth: 1,
      borderColor: colors.successBorder,
    },
    successText: {
      flex: 1,
      fontSize: 12.5,
      lineHeight: 18,
      fontFamily: Typography.fontFamily.medium,
      color: colors.successDark,
    },
    errorBanner: {
      marginBottom: 16,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      paddingHorizontal: 13,
      paddingVertical: 11,
      borderRadius: 12,
      backgroundColor: colors.dangerLight,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
    },
    errorText: {
      flex: 1,
      fontSize: 12.5,
      lineHeight: 18,
      fontFamily: Typography.fontFamily.medium,
      color: colors.dangerDark,
    },
    fieldsWrap: {
      gap: 15,
    },
    fieldGroup: {
      gap: 7,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    fieldLabel: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    passwordHint: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textMuted,
    },
    inputShell: {
      height: 50,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      backgroundColor: isDark ? colors.surface : '#F8FAFC',
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    inputShellFocused: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surface : '#FFFFFF',
    },
    textInput: {
      flex: 1,
      height: '100%',
      fontSize: 15,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    rememberRow: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 9,
      paddingVertical: 2,
    },
    checkbox: {
      width: 20,
      height: 20,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: colors.borderStrong,
      backgroundColor: isDark ? colors.surface : '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkboxChecked: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    rememberLabel: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textSecondary,
    },
    primaryBtn: {
      marginTop: 16,
      height: 52,
      borderRadius: 13,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      fontSize: 15.5,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginVertical: 18,
    },
    dividerLine: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    dividerText: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textMuted,
    },
    googleBtn: {
      height: 50,
      borderRadius: 13,
      backgroundColor: isDark ? colors.surface : '#FFFFFF',
      borderWidth: 1,
      borderColor: colors.borderStrong,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    googleBtnText: {
      fontSize: 15,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    btnDisabled: {
      opacity: 0.62,
    },
    demoLinkRow: {
      marginTop: 18,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 6,
    },
    demoLinkText: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.primary,
    },
    bottomFooter: {
      alignItems: 'center',
      gap: 10,
      paddingTop: 20,
    },
    registerPromptRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 4,
    },
    registerPromptMuted: {
      fontSize: 14,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    registerPromptLink: {
      fontSize: 14,
      fontFamily: Typography.fontFamily.bold,
      color: colors.primary,
    },
    terms: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
      textAlign: 'center',
    },
    termsLink: {
      color: colors.textSecondary,
      fontFamily: Typography.fontFamily.medium,
    },
  });
