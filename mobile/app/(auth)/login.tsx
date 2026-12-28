/**
 * TrọCare Owner — Email & Password Login / Registration Screen
 * Minimalist Private Navy fintech layout with Email + Password (min 8 chars).
 * Google/Gmail login removed per product requirement.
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
import { useRouter } from 'expo-router';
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
  loginWithPassword,
  registerWithPassword,
} from '@/lib/auth';
import { apiGet } from '@/lib/api';
import { finishLoginTimeline, markLoginTimeline, resetLoginTimeline } from '@/lib/telemetry/loginTimeline';

type AuthMode = 'login' | 'register';
type FocusField = 'name' | 'email' | 'password' | 'confirm' | null;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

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
  const [formError, setFormError] = useState<string | null>(null);

  const openPolicyPage = (path: '/terms' | '/privacy') => {
    Linking.openURL(`${Config.WEB_URL}${path}`).catch(() => {
      Alert.alert('Không thể mở liên kết', 'Vui lòng thử lại sau.');
    });
  };

  useEffect(() => {
    if (Platform.OS !== 'web') {
      apiGet('/health', { auth: false, timeoutMs: 5000, silentError: true }).catch(() => null);
    }
  }, []);

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === mode || loading) return;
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

  const handleSubmit = async () => {
    if (loading) return;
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
          {/* Minimalist Brand Header */}
          <View style={styles.topSection}>
            <View style={styles.brandRow}>
              <View style={styles.logoMark}>
                <Image
                  source={require('@/assets/brand/transparent/trocare-symbol-tc-transparent-256.png')}
                  style={styles.logoImage}
                  resizeMode="contain"
                />
              </View>
              <Text style={styles.brandWordmark}>TrọCare</Text>
            </View>

            <Text style={styles.headline}>
              {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
            </Text>
            <Text style={styles.subHeadline}>
              {mode === 'login'
                ? 'Quản lý phòng trọ, hóa đơn và dòng tiền trên một màn hình.'
                : 'Đăng ký miễn phí cho chủ trọ với mật khẩu từ 8 ký tự.'}
            </Text>
          </View>

          {/* Clean Underline Mode Tabs */}
          <View style={styles.tabsBar} accessibilityRole="tablist">
            <TouchableOpacity
              style={[styles.tabBtn, mode === 'login' && styles.tabBtnActive]}
              onPress={() => switchMode('login')}
              activeOpacity={0.74}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'login' }}
            >
              <Text style={[styles.tabLabel, mode === 'login' && styles.tabLabelActive]}>
                Đăng nhập
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabBtn, mode === 'register' && styles.tabBtnActive]}
              onPress={() => switchMode('register')}
              activeOpacity={0.74}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'register' }}
            >
              <Text style={[styles.tabLabel, mode === 'register' && styles.tabLabelActive]}>
                Đăng ký
              </Text>
            </TouchableOpacity>
          </View>

          {/* Form Fields */}
          <View style={styles.formBody}>
            {formError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <AppIcon name="alert-circle-outline" size={17} color={colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            ) : null}

            {mode === 'register' ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Họ và tên</Text>
                <View
                  style={[
                    styles.inputShell,
                    focusedField === 'name' && styles.inputShellFocused,
                  ]}
                >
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
                    editable={!loading}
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
                  editable={!loading}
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
                  editable={!loading}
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
                    size={19}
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
                    editable={!loading}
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
                      size={19}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            <TouchableOpacity
              style={[styles.primaryBtn, loading && styles.btnDisabled]}
              onPress={handleSubmit}
              activeOpacity={0.84}
              disabled={loading}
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

            <TouchableOpacity
              style={styles.switchPromptRow}
              onPress={() => switchMode(mode === 'login' ? 'register' : 'login')}
              disabled={loading}
              activeOpacity={0.72}
            >
              <Text style={styles.switchPromptMuted}>
                {mode === 'login' ? 'Chưa có tài khoản? ' : 'Đã có tài khoản? '}
              </Text>
              <Text style={styles.switchPromptLink}>
                {mode === 'login' ? 'Đăng ký ngay' : 'Đăng nhập'}
              </Text>
            </TouchableOpacity>

            {__DEV__ ? (
              <TouchableOpacity
                style={[styles.demoBtn, loading && styles.btnDisabled]}
                onPress={handleLocalDemoLogin}
                activeOpacity={0.78}
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel="Dùng thử với nhà trọ mẫu"
              >
                <AppIcon name="sparkles-outline" size={16} color={colors.primary} />
                <Text style={styles.demoBtnText}>Dùng thử với nhà trọ mẫu</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Calm Legal Footer */}
          <View style={styles.footerWrap}>
            <Text style={styles.terms}>
              Bằng việc tiếp tục, bạn đồng ý với{' '}
              <Text style={styles.termsLink} onPress={() => openPolicyPage('/terms')}>
                Điều khoản sử dụng
              </Text>{' '}
              và{' '}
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
      backgroundColor: isDark ? colors.background : colors.surface,
    },
    flex: {
      flex: 1,
    },
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingTop: 20,
      paddingBottom: 24,
      justifyContent: 'space-between',
    },
    topSection: {
      paddingTop: 8,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      marginBottom: 26,
    },
    logoMark: {
      width: 40,
      height: 40,
      borderRadius: 11,
      backgroundColor: isDark ? '#0B245B' : '#EEF4FF',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(96, 165, 250, 0.25)' : '#D6E4FF',
      alignItems: 'center',
      justifyContent: 'center',
    },
    logoImage: {
      width: 24,
      height: 24,
    },
    brandWordmark: {
      fontSize: 18,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.35,
    },
    headline: {
      fontSize: 28,
      lineHeight: 34,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.6,
    },
    subHeadline: {
      marginTop: 6,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    tabsBar: {
      flexDirection: 'row',
      marginTop: 24,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      gap: 24,
    },
    tabBtn: {
      paddingBottom: 11,
      borderBottomWidth: 2,
      borderBottomColor: 'transparent',
      marginBottom: -1,
    },
    tabBtnActive: {
      borderBottomColor: colors.primary,
    },
    tabLabel: {
      fontSize: 14.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textMuted,
    },
    tabLabelActive: {
      color: colors.textPrimary,
      fontFamily: Typography.fontFamily.bold,
    },
    formBody: {
      marginTop: 22,
      gap: 16,
      flex: 1,
    },
    errorBanner: {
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
      fontSize: 13,
      lineHeight: 18,
      fontFamily: Typography.fontFamily.medium,
      color: colors.dangerDark,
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
      fontVariant: ['tabular-nums'],
    },
    passwordHintOk: {
      color: colors.successDark,
    },
    passwordHintWarn: {
      color: colors.warningDark,
    },
    inputShell: {
      height: 50,
      borderRadius: 12,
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
      marginTop: 6,
      height: 52,
      borderRadius: 12,
      backgroundColor: colors.ctaBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      fontSize: 15.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.ctaText,
      letterSpacing: -0.1,
    },
    btnDisabled: {
      opacity: 0.62,
    },
    switchPromptRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 4,
    },
    switchPromptMuted: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    switchPromptLink: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.primary,
    },
    demoBtn: {
      height: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: isDark ? colors.surface : '#F8FAFC',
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
    footerWrap: {
      paddingTop: 24,
    },
    terms: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 18,
    },
    termsLink: {
      color: colors.textSecondary,
      fontFamily: Typography.fontFamily.semibold,
      textDecorationLine: 'underline',
    },
  });
