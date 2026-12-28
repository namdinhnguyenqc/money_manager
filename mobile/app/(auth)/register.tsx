/**
 * TrọCare Owner — Dedicated Registration Screen
 * Matches the unified TrọCare Royal Blue Design System.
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
import MercuryTopStage from '@/components/ui/MercuryTopStage';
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
          <MercuryTopStage
            bottomRadius={26}
            paddingBottom={44}
            left={
              <View style={styles.headerLeft}>
                <TouchableOpacity
                  onPress={() => router.back()}
                  activeOpacity={0.74}
                  style={styles.backBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Quay lại đăng nhập"
                >
                  <AppIcon name="chevron-back" size={20} color="#FFFFFF" weight="bold" />
                </TouchableOpacity>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.stageTitle} numberOfLines={1}>
                    Đăng ký tài khoản
                  </Text>
                  <Text style={styles.stageSub} numberOfLines={1}>
                    Tạo tài khoản chủ trọ TrọCare miễn phí
                  </Text>
                </View>
              </View>
            }
          />

          <SafeAreaView edges={['bottom']} style={styles.bodyWrap}>
            <View style={styles.authCard}>
              <Text style={styles.formTitle}>Thông tin tài khoản</Text>
              <Text style={styles.formSubtitle}>
                Nhập email và mật khẩu tối thiểu 8 ký tự để bắt đầu.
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

              <TouchableOpacity
                style={styles.switchPromptRow}
                onPress={() => router.back()}
                disabled={loading}
                activeOpacity={0.72}
              >
                <Text style={styles.switchPromptMuted}>Đã có tài khoản? </Text>
                <Text style={styles.switchPromptLink}>Đăng nhập</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.terms}>
              Bằng việc đăng ký, bạn đồng ý với{' '}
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
    headerLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      minWidth: 0,
    },
    backBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: 'rgba(255, 255, 255, 0.16)',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    stageTitle: {
      fontSize: 19,
      lineHeight: 24,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      letterSpacing: -0.35,
    },
    stageSub: {
      marginTop: 2,
      fontSize: 12.5,
      lineHeight: 16,
      fontFamily: Typography.fontFamily.semibold,
      color: '#CCFBF1',
    },
    bodyWrap: {
      flex: 1,
      paddingHorizontal: 18,
      marginTop: -24,
      paddingBottom: 20,
      justifyContent: 'space-between',
      gap: 16,
    },
    authCard: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 20,
      paddingVertical: 22,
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
    formTitle: {
      fontSize: 18,
      lineHeight: 24,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.3,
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
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    switchPromptLink: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.bold,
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
