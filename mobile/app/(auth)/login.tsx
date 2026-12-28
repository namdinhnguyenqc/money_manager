/**
 * TrọCare Owner — Email & Password Login / Registration Screen
 * Supports standard Owner Sign In & Sign Up with minimum 8-character password.
 * Google/Gmail login removed per product requirement.
 */

import React, { useEffect, useId, useMemo, useState } from 'react';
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
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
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

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export default function LoginScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { setUser, loginDemo } = useAuthStore();
  const gradUid = useId().replace(/[^a-zA-Z0-9]/g, '');

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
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
          : String(error?.message || (mode === 'register' ? 'Đăng ký chưa thành công. Vui lòng thử lại.' : 'Đăng nhập thất bại. Kiểm tra lại email và mật khẩu.'));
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
  const cStart = isDark ? '#07173B' : '#0A2C82';
  const cMid = isDark ? '#0B2866' : '#0057FF';
  const cEnd = isDark ? '#0E3975' : '#0096DC';

  return (
    <View style={styles.container}>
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
          {/* Compact Royal Blue Brand Band */}
          <View style={[styles.heroBand, { backgroundColor: cStart }]}>
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <Svg width="100%" height="100%" preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id={`authGrad_${gradUid}`} x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor={cStart} stopOpacity="1" />
                    <Stop offset="0.54" stopColor={cMid} stopOpacity="1" />
                    <Stop offset="1" stopColor={cEnd} stopOpacity="1" />
                  </LinearGradient>
                  <RadialGradient id={`authGlow_${gradUid}`} cx="0.92" cy="0.14" rx="0.62" ry="0.66">
                    <Stop offset="0" stopColor="#16E0CC" stopOpacity={isDark ? '0.22' : '0.32'} />
                    <Stop offset="1" stopColor="#16E0CC" stopOpacity="0" />
                  </RadialGradient>
                </Defs>
                <Rect x="0" y="0" width="100%" height="100%" fill={`url(#authGrad_${gradUid})`} />
                <Rect x="0" y="0" width="100%" height="100%" fill={`url(#authGlow_${gradUid})`} />
              </Svg>
            </View>

            <SafeAreaView edges={['top']} style={styles.brandInner}>
              <View style={styles.brandRow}>
                <View style={styles.logoCard}>
                  <Image
                    source={require('@/assets/brand/transparent/trocare-symbol-tc-transparent-256.png')}
                    style={styles.logoImage}
                    resizeMode="contain"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.appName}>TrọCare</Text>
                  <Text style={styles.tagline}>Quản lý nhà trọ, hóa đơn & sổ quỹ</Text>
                </View>
              </View>
            </SafeAreaView>
          </View>

          {/* Clean Auth Form Surface */}
          <SafeAreaView edges={['bottom']} style={styles.bodyWrap}>
            <View style={styles.formCard}>
              {/* Mode Switcher */}
              <View style={styles.modeSwitch}>
                <TouchableOpacity
                  style={[styles.modeTab, mode === 'login' && styles.modeTabActive]}
                  onPress={() => switchMode('login')}
                  activeOpacity={0.78}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === 'login' }}
                >
                  <Text style={[styles.modeTabText, mode === 'login' && styles.modeTabTextActive]}>
                    Đăng nhập
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeTab, mode === 'register' && styles.modeTabActive]}
                  onPress={() => switchMode('register')}
                  activeOpacity={0.78}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === 'register' }}
                >
                  <Text style={[styles.modeTabText, mode === 'register' && styles.modeTabTextActive]}>
                    Đăng ký
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.formTitle}>
                {mode === 'login' ? 'Chào mừng trở lại' : 'Tạo tài khoản chủ trọ'}
              </Text>
              <Text style={styles.formSubtitle}>
                {mode === 'login'
                  ? 'Nhập email và mật khẩu để truy cập sổ quản lý trọ của bạn.'
                  : 'Đăng ký miễn phí bằng email và mật khẩu từ 8 ký tự trở lên.'}
              </Text>

              {formError ? (
                <View style={styles.errorBox} accessibilityRole="alert">
                  <AppIcon name="alert-circle-outline" size={17} color={colors.danger} />
                  <Text style={styles.errorText}>{formError}</Text>
                </View>
              ) : null}

              <View style={styles.fieldsWrap}>
                {mode === 'register' ? (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Họ và tên *</Text>
                    <View style={styles.inputShell}>
                      <AppIcon name="person-outline" size={18} color={colors.textMuted} />
                      <TextInput
                        value={name}
                        onChangeText={(v) => {
                          setName(v);
                          if (formError) setFormError(null);
                        }}
                        placeholder="Ví dụ: Nguyễn Văn An"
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
                  <Text style={styles.fieldLabel}>Email *</Text>
                  <View style={styles.inputShell}>
                    <AppIcon name="mail-outline" size={18} color={colors.textMuted} />
                    <TextInput
                      value={email}
                      onChangeText={(v) => {
                        setEmail(v);
                        if (formError) setFormError(null);
                      }}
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
                    <Text style={styles.fieldLabel}>Mật khẩu *</Text>
                    {password.length > 0 ? (
                      <Text
                        style={[
                          styles.passwordHint,
                          passwordRemaining === 0 ? styles.passwordHintOk : styles.passwordHintWarn,
                        ]}
                      >
                        {passwordRemaining === 0
                          ? 'Đủ 8 ký tự'
                          : `Còn thiếu ${passwordRemaining} ký tự`}
                      </Text>
                    ) : (
                      <Text style={styles.passwordHint}>Tối thiểu 8 ký tự</Text>
                    )}
                  </View>
                  <View style={styles.inputShell}>
                    <AppIcon name="lock-closed-outline" size={18} color={colors.textMuted} />
                    <TextInput
                      value={password}
                      onChangeText={(v) => {
                        setPassword(v);
                        if (formError) setFormError(null);
                      }}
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
                        size={18}
                        color={colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>
                </View>

                {mode === 'register' ? (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Xác nhận mật khẩu *</Text>
                    <View style={styles.inputShell}>
                      <AppIcon name="shield-checkmark-outline" size={18} color={colors.textMuted} />
                      <TextInput
                        value={confirmPassword}
                        onChangeText={(v) => {
                          setConfirmPassword(v);
                          if (formError) setFormError(null);
                        }}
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
                          size={18}
                          color={colors.textMuted}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.btnDisabled]}
                onPress={handleSubmit}
                activeOpacity={0.82}
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel={mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản chủ trọ'}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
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
            </View>

            {__DEV__ ? (
              <TouchableOpacity
                style={[styles.btnBypass, loading && styles.btnDisabled]}
                onPress={handleLocalDemoLogin}
                activeOpacity={0.8}
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel="Dùng thử với nhà trọ mẫu"
              >
                <AppIcon name="sparkles-outline" size={17} color={colors.primary} style={{ marginRight: 8 }} />
                <Text style={styles.btnBypassText}>Dùng thử với nhà trọ mẫu</Text>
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
    heroBand: {
      position: 'relative',
      overflow: 'hidden',
      paddingHorizontal: 20,
      paddingBottom: 38,
      borderBottomLeftRadius: 26,
      borderBottomRightRadius: 26,
    },
    brandInner: {
      paddingTop: 18,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    logoCard: {
      width: 52,
      height: 52,
      borderRadius: 15,
      backgroundColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
    },
    logoImage: {
      width: 32,
      height: 32,
    },
    appName: {
      fontSize: 22,
      lineHeight: 28,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      letterSpacing: -0.4,
    },
    tagline: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.medium,
      color: 'rgba(255, 255, 255, 0.84)',
      marginTop: 2,
    },
    bodyWrap: {
      flex: 1,
      paddingHorizontal: 18,
      marginTop: -22,
      paddingBottom: 24,
      gap: 14,
    },
    formCard: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 18,
      borderWidth: 1,
      borderColor: colors.border,
      ...(isDark
        ? {}
        : Platform.select({
            web: { boxShadow: '0 4px 16px rgba(7, 22, 51, 0.06)' } as any,
            ios: {
              shadowColor: '#071633',
              shadowOffset: { width: 0, height: 3 },
              shadowOpacity: 0.06,
              shadowRadius: 8,
            },
            android: { elevation: 2 },
          })),
    },
    modeSwitch: {
      flexDirection: 'row',
      backgroundColor: colors.background,
      borderRadius: 12,
      padding: 4,
      marginBottom: 18,
      borderWidth: 1,
      borderColor: colors.border,
    },
    modeTab: {
      flex: 1,
      height: 38,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeTabActive: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderStrong,
    },
    modeTabText: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textMuted,
    },
    modeTabTextActive: {
      color: colors.textPrimary,
      fontFamily: Typography.fontFamily.bold,
    },
    formTitle: {
      fontSize: 19,
      lineHeight: 25,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.3,
    },
    formSubtitle: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 18.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    errorBox: {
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
    textInput: {
      flex: 1,
      height: '100%',
      fontSize: 14.5,
      fontFamily: Typography.fontFamily.medium,
      color: colors.textPrimary,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    primaryBtn: {
      marginTop: 20,
      height: 50,
      borderRadius: 13,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      fontSize: 15,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
    },
    btnDisabled: {
      opacity: 0.62,
    },
    switchPromptRow: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 4,
    },
    switchPromptMuted: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    switchPromptLink: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.bold,
      color: colors.primary,
    },
    btnBypass: {
      height: 46,
      borderRadius: 13,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.primarySoftBorder,
    },
    btnBypassText: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.primaryDark,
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
