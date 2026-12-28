/**
 * TrọCare Owner — Login & Registration Screen
 * Uses the unified TrọCare Private Navy + Royal Blue Design System
 * (`MercuryTopStage`, `SegmentedControl`, `colors.surface`, `colors.ctaBg`).
 * Supports BOTH:
 *   1. Email + Password Sign In / Sign Up (minimum 8-character password)
 *   2. Google Sign-In via @react-native-google-signin/google-signin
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
import { useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import MercuryTopStage from '@/components/ui/MercuryTopStage';
import SegmentedControl from '@/components/ui/SegmentedControl';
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
  registerWithPassword,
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

type AuthMode = 'login' | 'register';
type FocusField = 'name' | 'email' | 'password' | 'confirm' | null;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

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
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { setUser, loginDemo } = useAuthStore();

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<FocusField>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const busy = loading || googleLoading;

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

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === mode || busy) return;
    setMode(nextMode);
    setFormError(null);
    setConfirmPassword('');
    setFocusedField(null);
  };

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

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (mode === 'register' && trimmedName.length < 2) {
      setFormError('Vui lòng nhập họ và tên (tối thiểu 2 ký tự).');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setFormError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setFormError(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`);
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setFormError('Mật khẩu xác nhận không khớp.');
      return;
    }

    resetLoginTimeline();
    markLoginTimeline('LOGIN_BUTTON_CLICK', { provider: mode === 'register' ? 'email_register' : 'email' });
    setLoading(true);
    try {
      const data =
        mode === 'register'
          ? await registerWithPassword({ name: trimmedName, email: trimmedEmail, password })
          : await loginWithPassword(trimmedEmail, password);
      navigateAfterAuth(data);
      finishLoginTimeline({ success: true, provider: mode === 'register' ? 'email_register' : 'email' });
    } catch (error: any) {
      const msg =
        error?.code === 'NETWORK_TIMEOUT'
          ? 'Máy chủ phản hồi chậm. Vui lòng thử lại sau vài giây.'
          : error?.code === 'NETWORK_ERROR'
          ? 'Không có kết nối mạng. Kiểm tra Wi-Fi hoặc 4G và thử lại.'
          : String(
              error?.message ||
                (mode === 'register'
                  ? 'Đăng ký chưa thành công. Vui lòng thử lại.'
                  : 'Đăng nhập thất bại. Kiểm tra lại email và mật khẩu.'),
            );
      setFormError(msg);
      finishLoginTimeline({ success: false, provider: mode, message: msg });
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

  const passwordRemaining = Math.max(0, MIN_PASSWORD_LENGTH - password.length);
  const passwordStrengthLevel =
    password.length === 0 ? 0 : password.length < MIN_PASSWORD_LENGTH ? 1 : password.length >= 12 ? 3 : 2;

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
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
          {/* Unified TrọCare Royal Blue Stage (Matches Home, Rooms, Invoices, Settings) */}
          <MercuryTopStage
            bottomRadius={22}
            paddingBottom={34}
            left={
              <View style={styles.brandRow}>
                <View style={styles.logoCard}>
                  <Image
                    source={require('@/assets/brand/transparent/trocare-symbol-tc-transparent-256.png')}
                    style={styles.logoImage}
                    resizeMode="contain"
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.stageAppName} numberOfLines={1}>
                    TrọCare
                  </Text>
                  <Text style={styles.stageTagline} numberOfLines={1}>
                    Quản lý nhà trọ · Hóa đơn · Sổ quỹ
                  </Text>
                </View>
              </View>
            }
          />

          {/* Unified Architectural Surface Card */}
          <SafeAreaView edges={['bottom']} style={styles.bodyWrap}>
            <View style={styles.authCard}>
              <SegmentedControl
                size="sm"
                value={mode}
                onChange={switchMode}
                options={[
                  { key: 'login', label: 'Đăng nhập' },
                  { key: 'register', label: 'Đăng ký' },
                ]}
              />

              <View style={styles.headingBlock}>
                <Text style={styles.formTitle}>
                  {mode === 'login' ? 'Chào mừng trở lại' : 'Tạo tài khoản chủ trọ'}
                </Text>
                <Text style={styles.formSubtitle}>
                  {mode === 'login'
                    ? 'Đăng nhập bằng Email & mật khẩu hoặc tài khoản Google.'
                    : 'Nhập thông tin bên dưới với mật khẩu từ 8 ký tự trở lên.'}
                </Text>
              </View>

              {formError ? (
                <View style={styles.errorBanner} accessibilityRole="alert">
                  <AppIcon name="alert-circle-outline" size={17} color={colors.danger} />
                  <Text style={styles.errorText}>{formError}</Text>
                </View>
              ) : null}

              <View style={styles.fieldsWrap}>
                {mode === 'register' ? (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Họ và tên</Text>
                    <View
                      style={[
                        styles.inputShell,
                        focusedField === 'name' && styles.inputShellFocused,
                      ]}
                    >
                      <AppIcon name="person-outline" size={18} color={colors.textMuted} />
                      <TextInput
                        value={name}
                        onChangeText={(v) => {
                          setName(v);
                          if (formError) setFormError(null);
                        }}
                        onFocus={() => setFocusedField('name')}
                        onBlur={() => setFocusedField(null)}
                        placeholder="Nguyễn Văn An"
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="words"
                        autoComplete="name"
                        returnKeyType="next"
                        editable={!busy}
                        style={styles.textInput}
                      />
                    </View>
                  </View>
                ) : null}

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
                    <Text
                      style={[
                        styles.passwordHint,
                        password.length > 0 &&
                          (passwordRemaining === 0 ? styles.passwordHintOk : styles.passwordHintWarn),
                      ]}
                    >
                      {password.length === 0
                        ? 'Tối thiểu 8 ký tự'
                        : passwordRemaining === 0
                        ? 'Đủ 8 ký tự'
                        : `Thiếu ${passwordRemaining} ký tự`}
                    </Text>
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
                      placeholder="Nhập ít nhất 8 ký tự"
                      placeholderTextColor={colors.textMuted}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      returnKeyType={mode === 'register' ? 'next' : 'done'}
                      onSubmitEditing={mode === 'login' ? handleSubmit : undefined}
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

                  {mode === 'register' && password.length > 0 ? (
                    <View style={styles.strengthTrack}>
                      {[1, 2, 3].map((step) => {
                        const active = passwordStrengthLevel >= step;
                        const barColor =
                          passwordStrengthLevel === 1
                            ? colors.warning
                            : passwordStrengthLevel === 2
                            ? colors.primary
                            : colors.success;
                        return (
                          <View
                            key={step}
                            style={[
                              styles.strengthSegment,
                              { backgroundColor: active ? barColor : colors.border },
                            ]}
                          />
                        );
                      })}
                    </View>
                  ) : null}
                </View>

                {mode === 'register' ? (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Xác nhận mật khẩu</Text>
                    <View
                      style={[
                        styles.inputShell,
                        focusedField === 'confirm' && styles.inputShellFocused,
                      ]}
                    >
                      <AppIcon name="shield-checkmark-outline" size={18} color={colors.textMuted} />
                      <TextInput
                        value={confirmPassword}
                        onChangeText={(v) => {
                          setConfirmPassword(v);
                          if (formError) setFormError(null);
                        }}
                        onFocus={() => setFocusedField('confirm')}
                        onBlur={() => setFocusedField(null)}
                        placeholder="Nhập lại mật khẩu"
                        placeholderTextColor={colors.textMuted}
                        secureTextEntry={!showConfirmPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="new-password"
                        returnKeyType="done"
                        onSubmitEditing={handleSubmit}
                        editable={!busy}
                        style={styles.textInput}
                      />
                      <TouchableOpacity
                        onPress={() => setShowConfirmPassword((v) => !v)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={showConfirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
                      >
                        <AppIcon
                          name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                          size={18}
                          color={colors.textMuted}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
              </View>

              {/* Primary CTA — Private Navy / Royal Blue */}
              <TouchableOpacity
                style={[styles.primaryBtn, busy && styles.btnDisabled]}
                onPress={handleSubmit}
                activeOpacity={0.84}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản chủ trọ'}
              >
                {loading ? (
                  <ActivityIndicator size="small" color={colors.ctaText} />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản chủ trọ'}
                  </Text>
                )}
              </TouchableOpacity>

              {/* Divider */}
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>hoặc</Text>
                <View style={styles.dividerLine} />
              </View>

              {/* Google Sign-In Button */}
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
            </View>

            {__DEV__ ? (
              <TouchableOpacity
                style={[styles.demoBtn, busy && styles.btnDisabled]}
                onPress={handleLocalDemoLogin}
                activeOpacity={0.78}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Dùng thử với nhà trọ mẫu"
              >
                <AppIcon name="sparkles-outline" size={16} color={colors.primary} />
                <Text style={styles.demoBtnText}>Dùng thử với nhà trọ mẫu</Text>
              </TouchableOpacity>
            ) : null}

            <Text style={styles.terms}>
              Bằng việc tiếp tục, bạn đồng ý với{' '}
              <Text style={styles.termsLink} onPress={() => openPolicyPage('/terms')}>
                Điều khoản sử dụng
              </Text>{' '}
              &{' '}
              <Text style={styles.termsLink} onPress={() => openPolicyPage('/privacy')}>
                Chính sách bảo mật
              </Text>
            </Text>
          </SafeAreaView>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const createStyles = (colors: ThemePalette, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    scrollContent: {
      flexGrow: 1,
    },
    brandRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    logoCard: {
      width: 44,
      height: 44,
      borderRadius: 13,
      backgroundColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    logoImage: {
      width: 28,
      height: 28,
    },
    stageAppName: {
      fontSize: 20,
      lineHeight: 25,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      letterSpacing: -0.4,
    },
    stageTagline: {
      marginTop: 2,
      fontSize: 12.5,
      lineHeight: 16,
      fontFamily: Typography.fontFamily.semibold,
      color: '#CCFBF1',
    },
    bodyWrap: {
      flex: 1,
      paddingHorizontal: 16,
      marginTop: -20,
      paddingBottom: 24,
      gap: 14,
    },
    authCard: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 18,
      ...(!isDark
        ? Platform.select({
            web: { boxShadow: '0 4px 12px rgba(7, 22, 51, 0.08)' } as any,
            ios: {
              shadowColor: '#071633',
              shadowOffset: { width: 0, height: 3 },
              shadowOpacity: 0.08,
              shadowRadius: 8,
            },
            android: { elevation: 3 },
          })
        : {}),
    },
    headingBlock: {
      marginTop: 16,
    },
    formTitle: {
      fontSize: 19,
      lineHeight: 24,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.35,
    },
    formSubtitle: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    errorBanner: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: colors.dangerLight,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
    },
    errorText: {
      flex: 1,
      fontSize: 12.5,
      lineHeight: 17.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.dangerDark,
    },
    fieldsWrap: {
      marginTop: 16,
      gap: 13,
    },
    fieldGroup: {
      gap: 6,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    fieldLabel: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    passwordHint: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    passwordHintOk: {
      color: colors.successDark,
    },
    passwordHintWarn: {
      color: colors.warningDark,
    },
    inputShell: {
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      backgroundColor: colors.background,
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    inputShellFocused: {
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    textInput: {
      flex: 1,
      height: '100%',
      fontSize: 14.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    strengthTrack: {
      flexDirection: 'row',
      gap: 5,
      marginTop: 2,
    },
    strengthSegment: {
      flex: 1,
      height: 3,
      borderRadius: 2,
    },
    primaryBtn: {
      marginTop: 18,
      height: 50,
      borderRadius: 13,
      backgroundColor: colors.ctaBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      fontSize: 15,
      fontFamily: Typography.fontFamily.bold,
      color: colors.ctaText,
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginVertical: 14,
    },
    dividerLine: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    dividerText: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textMuted,
    },
    googleBtn: {
      height: 48,
      borderRadius: 13,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    googleBtnText: {
      fontSize: 14.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    btnDisabled: {
      opacity: 0.62,
    },
    demoBtn: {
      height: 46,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    demoBtnText: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.primary,
    },
    terms: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 17,
      paddingHorizontal: 8,
    },
    termsLink: {
      color: colors.primary,
      fontFamily: Typography.fontFamily.semibold,
    },
  });
