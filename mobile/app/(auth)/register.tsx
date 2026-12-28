/**
 * TrọCare Owner — Clean Minimalist Registration Screen
 * Matches LoginScreen's calm white/dark-navy canvas with Royal Blue (#0057FF) primary CTA.
 * After successful registration, redirects to /(auth)/login with prefilled email & success notice.
 */

import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { registerWithPassword } from '@/lib/auth';

type FocusField = 'name' | 'email' | 'password' | 'confirm' | null;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export default function RegisterScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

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

  const handleRegister = async () => {
    if (loading) return;
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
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
    if (password !== confirmPassword) {
      setFormError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setLoading(true);
    try {
      await registerWithPassword(
        { name: trimmedName, email: trimmedEmail, password },
        { autoSaveTokens: false },
      );
      router.replace({
        pathname: '/(auth)/login',
        params: { registered: '1', email: trimmedEmail },
      } as any);
    } catch (error: any) {
      const msg =
        error?.code === 'NETWORK_TIMEOUT'
          ? 'Máy chủ phản hồi chậm. Vui lòng thử lại sau vài giây.'
          : error?.code === 'NETWORK_ERROR'
          ? 'Không có kết nối mạng. Kiểm tra Wi-Fi hoặc 4G và thử lại.'
          : String(error?.message || 'Đăng ký chưa thành công. Vui lòng thử lại.');
      setFormError(msg);
    } finally {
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
          <View>
            {/* Clean Minimal Top Bar */}
            <TouchableOpacity
              onPress={() => router.back()}
              activeOpacity={0.74}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Quay lại đăng nhập"
            >
              <AppIcon name="chevron-back" size={20} color={colors.textPrimary} weight="bold" />
            </TouchableOpacity>

            <Text style={styles.title}>Tạo tài khoản</Text>
            <Text style={styles.subtitle}>
              Đăng ký miễn phí cho chủ trọ · Mật khẩu tối thiểu 8 ký tự.
            </Text>

            {formError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <AppIcon name="alert-circle-outline" size={17} color={colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            ) : null}

            <View style={styles.fieldsWrap}>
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
                    editable={!loading}
                    style={styles.textInput}
                  />
                </View>
              </View>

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
                    autoComplete="new-password"
                    returnKeyType="next"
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

                {password.length > 0 ? (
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
                    onSubmitEditing={handleRegister}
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
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, loading && styles.btnDisabled]}
              onPress={handleRegister}
              activeOpacity={0.84}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Tạo tài khoản"
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Tạo tài khoản</Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.bottomFooter}>
            <TouchableOpacity
              style={styles.switchPromptRow}
              onPress={() => router.back()}
              disabled={loading}
              activeOpacity={0.72}
            >
              <Text style={styles.switchPromptMuted}>Đã có tài khoản? </Text>
              <Text style={styles.switchPromptLink}>Đăng nhập</Text>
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
      paddingTop: 14,
      paddingBottom: 20,
      justifyContent: 'space-between',
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: isDark ? colors.surface : '#F1F5F9',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 18,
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
    },
    errorBanner: {
      marginTop: 16,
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
      marginTop: 22,
      gap: 14,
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
      marginTop: 22,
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
    btnDisabled: {
      opacity: 0.62,
    },
    bottomFooter: {
      alignItems: 'center',
      gap: 10,
      paddingTop: 20,
    },
    switchPromptRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 4,
    },
    switchPromptMuted: {
      fontSize: 14,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    switchPromptLink: {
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
