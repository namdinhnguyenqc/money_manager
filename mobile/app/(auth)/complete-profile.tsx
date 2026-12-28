/**
 * TrọCare Mobile — Complete Profile Screen
 * Onboarding form: Full name, Phone (10 digits), CCCD (12 digits), Province/District.
 * Email shown as readonly from Google auth.
 * Matches web-admin's complete-profile page behavior.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { useAuthStore } from '@/store/authStore';
import { completeProfile, loadProvinces, loadDistricts } from '@/lib/profile';
import type { Province, District } from '@/lib/profile';

export default function CompleteProfileScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { user, markProfilePendingApproval, setUser } = useAuthStore();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [idCard, setIdCard] = useState('');
  const [address, setAddress] = useState('');
  const [provinceCode, setProvinceCode] = useState('');
  const [districtCode, setDistrictCode] = useState('');
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [manualProvince, setManualProvince] = useState('');
  const [manualDistrict, setManualDistrict] = useState('');
  const [loadingProvinces, setLoadingProvinces] = useState(false);
  const [provinceLoadError, setProvinceLoadError] = useState(false);
  const [districtLoadError, setDistrictLoadError] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const fetchProvinces = () => {
    setLoadingProvinces(true);
    setProvinceLoadError(false);
    loadProvinces()
      .then((list) => {
        setProvinces(list);
        if (!list.length) setProvinceLoadError(true);
      })
      .catch(() => {
        setProvinceLoadError(true);
      })
      .finally(() => setLoadingProvinces(false));
  };

  useEffect(() => {
    fetchProvinces();
  }, []);

  const fetchDistricts = (code: string) => {
    setDistrictLoadError(false);
    loadDistricts(code)
      .then((list) => {
        setDistricts(list);
        if (!list.length) setDistrictLoadError(true);
      })
      .catch(() => {
        setDistricts([]);
        setDistrictLoadError(true);
      });
  };

  useEffect(() => {
    if (provinceCode) {
      setDistrictCode('');
      setManualDistrict('');
      fetchDistricts(provinceCode);
    } else {
      setDistricts([]);
      setDistrictLoadError(false);
    }
  }, [provinceCode]);

  const onlyDigits = (value: string, maxLen: number) =>
    value.replace(/\D/g, '').slice(0, maxLen);

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!fullName.trim()) errs.fullName = 'Vui lòng nhập họ tên.';
    const cleanPhone = onlyDigits(phone, 10);
    if (cleanPhone.length !== 10) errs.phone = 'Số điện thoại phải có đúng 10 số.';
    const cleanIdCard = onlyDigits(idCard, 12);
    if (cleanIdCard && cleanIdCard.length !== 12) errs.idCard = 'CCCD phải có đúng 12 số.';
    if (!address.trim() || address.trim().length < 5) errs.address = 'Vui lòng nhập địa chỉ chi tiết.';
    const useManualProvince = provinces.length === 0;
    const useManualDistrict = useManualProvince || districts.length === 0;
    if (useManualProvince) {
      if (!manualProvince.trim()) errs.provinceCode = 'Vui lòng nhập tỉnh/thành phố.';
    } else if (!provinceCode) {
      errs.provinceCode = 'Vui lòng chọn tỉnh/thành phố.';
    }
    if (useManualDistrict) {
      if (!manualDistrict.trim()) errs.districtCode = 'Vui lòng nhập quận/huyện.';
    } else if (!districtCode) {
      errs.districtCode = 'Vui lòng chọn quận/huyện.';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      const province = provinces.find((item) => item.code === provinceCode);
      const district = districts.find((item) => item.code === districtCode);
      const resolvedProvinceName = province?.name || manualProvince.trim();
      const resolvedDistrictName = district?.name || manualDistrict.trim();
      const res = await completeProfile({
        fullName: fullName.trim(),
        phone: onlyDigits(phone, 10),
        idCard: onlyDigits(idCard, 12),
        addressLine: address.trim(),
        address: address.trim(),
        provinceCode: provinceCode || 'manual',
        provinceName: resolvedProvinceName,
        districtCode: districtCode || 'manual',
        districtName: resolvedDistrictName,
      });
      // Platform admin can toggle auto-approve ON — in that case the backend
      // already activates the account and returns nextStep "DASHBOARD".
      // Previously this screen ignored the response and always routed to
      // pending-approval, so auto-approved owners got stuck waiting anyway.
      if (res?.nextStep === 'DASHBOARD' && res?.user) {
        setUser(res.user, true);
        router.replace('/(tabs)');
      } else {
        markProfilePendingApproval();
        router.replace('/(auth)/pending-approval');
      }
    } catch (error: any) {
      // Handle field errors (e.g., duplicate phone) — preserve all inputs
      if (error?.fieldErrors) {
        const fieldErrs: Record<string, string> = {};
        Object.entries(error.fieldErrors).forEach(([key, messages]: [string, any]) => {
          fieldErrs[key] = Array.isArray(messages) ? messages[0] : messages;
        });
        setErrors(fieldErrs);
      } else {
        Alert.alert('Lỗi', error?.message || 'Không thể hoàn tất hồ sơ.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.iconBg}>
            <Image
              source={require('@/assets/brand/transparent/trocare-symbol-tc-transparent-256.png')}
              style={{ width: 44, height: 44 }}
              resizeMode="contain"
            />
          </View>
          <Text style={styles.title}>Hoàn tất hồ sơ</Text>
          <Text style={styles.subtitle}>
            Vui lòng điền thông tin để bắt đầu sử dụng TrọCare
          </Text>
        </View>

        {/* Form */}
        <View style={styles.form}>
          <Input
            label="Email"
            value={user?.email || ''}
            disabled
            icon={<AppIcon name="mail-outline" size={18} color={colors.textMuted} />}
            hint="Email được lấy từ tài khoản Google, không thể thay đổi."
          />

          <Input
            label="Họ và tên"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Nguyễn Văn A"
            error={errors.fullName}
            required
            icon={<AppIcon name="person-outline" size={18} color={colors.textMuted} />}
          />

          <Input
            label="Số điện thoại"
            value={phone}
            onChangeText={(v) => setPhone(onlyDigits(v, 10))}
            placeholder="0901234567"
            keyboardType="phone-pad"
            error={errors.phone}
            required
            icon={<AppIcon name="call-outline" size={18} color={colors.textMuted} />}
          />

          <Input
            label="Số CCCD (không bắt buộc)"
            value={idCard}
            onChangeText={(v) => setIdCard(onlyDigits(v, 12))}
            placeholder="012345678901"
            keyboardType="number-pad"
            error={errors.idCard}
            icon={<AppIcon name="card-outline" size={18} color={colors.textMuted} />}
          />

          <Input
            label="Địa chỉ"
            value={address}
            onChangeText={setAddress}
            placeholder="123 Đường ABC, Phường XYZ"
            error={errors.address}
            required
            icon={<AppIcon name="location-outline" size={18} color={colors.textMuted} />}
          />

          {/* Province/District pickers with retry & manual fallback */}
          {provinces.length > 0 ? (
            <View style={styles.pickerRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.pickerLabel}>Tỉnh/Thành phố <Text style={styles.required}>*</Text></Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                  {provinces.map((p) => (
                    <TouchableOpacity
                      key={p.code}
                      style={[styles.chip, provinceCode === p.code && styles.chipActive]}
                      onPress={() => setProvinceCode(p.code)}
                    >
                      <Text style={[styles.chipText, provinceCode === p.code && styles.chipTextActive]}>
                        {p.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                {errors.provinceCode ? <Text style={styles.errorText}>{errors.provinceCode}</Text> : null}
              </View>
            </View>
          ) : (
            <View style={styles.pickerRow}>
              <View style={styles.retryRow}>
                <Text style={styles.retryHint}>
                  {loadingProvinces
                    ? 'Đang tải danh sách tỉnh/thành...'
                    : provinceLoadError
                    ? 'Không tải được danh sách tỉnh/thành. Bạn có thể thử lại hoặc nhập thủ công.'
                    : 'Nhập tỉnh/thành phố'}
                </Text>
                {!loadingProvinces && (
                  <TouchableOpacity onPress={fetchProvinces} style={styles.retryBtn}>
                    <Text style={styles.retryBtnText}>Tải lại</Text>
                  </TouchableOpacity>
                )}
              </View>
              <Input
                label="Tỉnh/Thành phố"
                value={manualProvince}
                onChangeText={setManualProvince}
                placeholder="Ví dụ: TP. Hồ Chí Minh"
                error={errors.provinceCode}
                required
                icon={<AppIcon name="map-outline" size={18} color={colors.textMuted} />}
              />
            </View>
          )}

          {provinces.length > 0 && provinceCode && districts.length > 0 ? (
            <View style={styles.pickerRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.pickerLabel}>Quận/Huyện <Text style={styles.required}>*</Text></Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                  {districts.map((d) => (
                    <TouchableOpacity
                      key={d.code}
                      style={[styles.chip, districtCode === d.code && styles.chipActive]}
                      onPress={() => setDistrictCode(d.code)}
                    >
                      <Text style={[styles.chipText, districtCode === d.code && styles.chipTextActive]}>
                        {d.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                {errors.districtCode ? <Text style={styles.errorText}>{errors.districtCode}</Text> : null}
              </View>
            </View>
          ) : (provinces.length === 0 || (provinceCode && districtLoadError)) ? (
            <View style={styles.pickerRow}>
              {provinceCode && districtLoadError && (
                <View style={styles.retryRow}>
                  <Text style={styles.retryHint}>Không tải được quận/huyện. Bạn có thể thử lại hoặc nhập thủ công.</Text>
                  <TouchableOpacity onPress={() => fetchDistricts(provinceCode)} style={styles.retryBtn}>
                    <Text style={styles.retryBtnText}>Tải lại</Text>
                  </TouchableOpacity>
                </View>
              )}
              <Input
                label="Quận/Huyện"
                value={manualDistrict}
                onChangeText={setManualDistrict}
                placeholder="Ví dụ: Quận 1"
                error={errors.districtCode}
                required
                icon={<AppIcon name="navigate-outline" size={18} color={colors.textMuted} />}
              />
            </View>
          ) : null}

          <Button
            title="Hoàn tất hồ sơ"
            onPress={handleSubmit}
            variant="primary"
            size="lg"
            fullWidth
            loading={loading}
            style={{ marginTop: 8 }}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    padding: 24,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  iconBg: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 24,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  form: {
    gap: 2,
  },
  pickerRow: {
    marginBottom: 16,
  },
  pickerLabel: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
    marginBottom: 8,
  },
  required: {
    color: colors.danger,
  },
  errorText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.danger,
    marginTop: 6,
  },
  chipScroll: {
    flexDirection: 'row',
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.surfaceMuted,
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  chipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.primary,
  },
  retryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  retryHint: {
    flex: 1,
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
  },
  retryBtnText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.primary,
  },
});
