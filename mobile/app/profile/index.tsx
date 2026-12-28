/**
 * TrọCare Mobile — Owner Profile Screen
 * Uses real Vietnam Province & District selectors (no fake 'mobile' placeholder corruption),
 * includes DataErrorState, and 44x44 touch targets.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import DataErrorState from '@/components/ui/DataErrorState';
import { ListItemSkeleton } from '@/components/ui/Skeleton';
import { HeaderPillAction } from '@/components/ui/HeaderActions';
import { useAppToast } from '@/components/ui/ToastProvider';
import { CardSkeleton } from '@/components/ui/Skeleton';
import {
  type District,
  loadDistricts,
  loadProfile,
  loadProvinces,
  type OwnerProfile,
  type Province,
  updateProfile,
} from '@/lib/profile';
import { useAuthStore } from '@/store/authStore';

export default function ProfileScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();
  const { user } = useAuthStore();
  const [profile, setProfile] = useState<OwnerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [provinces, setProvinces] = useState<Province[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [pickerType, setPickerType] = useState<'province' | 'district' | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    addressLine: '',
    provinceCode: '',
    provinceName: '',
    districtCode: '',
    districtName: '',
  });

  const isPlaceholderValue = (val?: string) =>
    !val || val === 'mobile' || val === 'Chưa cập nhật';

  const fetchData = useCallback(async () => {
    setLoadError('');
    try {
      const p = await loadProfile();
      if (!p) {
        setLoadError('Không tải được thông tin hồ sơ tài khoản.');
      } else {
        setProfile(p);
        setForm({
          fullName: p.fullName || '',
          phone: p.phone || '',
          addressLine: p.addressLine || p.address || '',
          provinceCode: isPlaceholderValue(p.provinceCode) ? '' : String(p.provinceCode),
          provinceName: isPlaceholderValue(p.provinceName) ? '' : String(p.provinceName),
          districtCode: isPlaceholderValue(p.districtCode) ? '' : String(p.districtCode),
          districtName: isPlaceholderValue(p.districtName) ? '' : String(p.districtName),
        });
      }
    } catch (e: any) {
      setLoadError(e?.message || 'Không tải được hồ sơ.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openProvincePicker = async () => {
    setPickerQuery('');
    setPickerType('province');
    if (provinces.length === 0) {
      setLoadingLocations(true);
      try {
        const list = await loadProvinces();
        setProvinces(list);
      } catch {
        showError('Không tải được danh sách tỉnh / thành phố.');
      } finally {
        setLoadingLocations(false);
      }
    }
  };

  const openDistrictPicker = async () => {
    if (!form.provinceCode) {
      showError('Vui lòng chọn Tỉnh / Thành phố trước.', 'Thiếu thông tin');
      return;
    }
    setPickerQuery('');
    setPickerType('district');
    setLoadingLocations(true);
    try {
      const list = await loadDistricts(form.provinceCode);
      setDistricts(list);
    } catch {
      showError('Không tải được danh sách quận / huyện.');
    } finally {
      setLoadingLocations(false);
    }
  };

  const handleSelectLocation = (item: { code: string; name: string }) => {
    if (pickerType === 'province') {
      setForm((prev) => ({
        ...prev,
        provinceCode: item.code,
        provinceName: item.name,
        districtCode: prev.provinceCode === item.code ? prev.districtCode : '',
        districtName: prev.provinceCode === item.code ? prev.districtName : '',
      }));
    } else if (pickerType === 'district') {
      setForm((prev) => ({
        ...prev,
        districtCode: item.code,
        districtName: item.name,
      }));
    }
    setPickerType(null);
  };

  const handleSave = async () => {
    if (form.fullName.trim().length < 2) {
      showError('Vui lòng nhập họ tên đầy đủ (tối thiểu 2 ký tự).', 'Thiếu thông tin');
      return;
    }

    const phone = form.phone.trim();
    if (!/^(0|\+84)\d{9,10}$/.test(phone)) {
      showError('Số điện thoại không hợp lệ (VD: 0912345678).', 'Thông tin không hợp lệ');
      return;
    }

    if (!form.provinceCode || !form.provinceName) {
      showError('Vui lòng chọn Tỉnh / Thành phố.', 'Thiếu địa chỉ');
      return;
    }
    if (!form.districtCode || !form.districtName) {
      showError('Vui lòng chọn Quận / Huyện.', 'Thiếu địa chỉ');
      return;
    }

    const addressLine = form.addressLine.trim();
    if (addressLine.length < 5) {
      showError('Vui lòng nhập địa chỉ chi tiết (tối thiểu 5 ký tự).', 'Thiếu địa chỉ');
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        fullName: form.fullName.trim(),
        phone,
        address: addressLine,
        addressLine,
        provinceCode: form.provinceCode,
        provinceName: form.provinceName,
        districtCode: form.districtCode,
        districtName: form.districtName,
      });
      showSuccess('Hồ sơ chủ trọ đã được cập nhật.');
      setEditing(false);
      await fetchData();
    } catch (err: any) {
      showError(err?.message || 'Không thể cập nhật hồ sơ.', 'Cập nhật chưa thành công');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Hồ sơ tài khoản' }} />
        <View style={styles.scroll}>
          <CardSkeleton />
          <CardSkeleton />
        </View>
      </View>
    );
  }

  if (loadError && !profile) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Hồ sơ tài khoản' }} />
        <DataErrorState
          title="Chưa tải được hồ sơ"
          message={loadError}
          onRetry={() => {
            setLoading(true);
            fetchData();
          }}
        />
      </View>
    );
  }

  const pickerItems = (pickerType === 'province' ? provinces : districts).filter((x) =>
    x.name.toLowerCase().includes(pickerQuery.trim().toLowerCase()),
  );

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Hồ sơ tài khoản',
          headerRight: () => (
            <HeaderPillAction
              label={editing ? (saving ? 'Đang lưu...' : 'Lưu') : 'Sửa'}
              icon={editing ? 'checkmark' : 'create-outline'}
              variant={editing ? 'primary' : 'soft'}
              onPress={() => (editing ? handleSave() : setEditing(true))}
              disabled={saving}
              accessibilityLabel={editing ? 'Lưu hồ sơ' : 'Chỉnh sửa hồ sơ'}
            />
          ),
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchData();
              }}
              tintColor={colors.primary}
            />
          }
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >

          {/* Avatar */}
          <View style={styles.avatarSection}>
            <View style={styles.avatar}>
              <AppIcon name="person" size={34} color={colors.textWhite} />
            </View>
            <Text style={styles.avatarName}>{profile?.fullName || 'Chủ trọ'}</Text>
            <Text style={styles.avatarEmail}>{user?.email}</Text>
          </View>

          {/* Info Card */}
          <Card style={styles.infoCard}>
            <InfoRow
              styles={styles}
              colors={colors}
              icon="person-outline"
              label="Họ và tên"
              value={form.fullName}
              editing={editing}
              onChangeText={(v) => setForm({ ...form, fullName: v })}
              placeholder="Nguyễn Văn A"
            />
            <View style={styles.divider} />
            <InfoRow
              styles={styles}
              colors={colors}
              icon="call-outline"
              label="Số điện thoại"
              value={form.phone}
              editing={editing}
              onChangeText={(v) => setForm({ ...form, phone: v })}
              placeholder="0912345678"
              keyboardType="phone-pad"
            />
            <View style={styles.divider} />

            {/* Province Picker Row */}
            <TouchableOpacity
              style={styles.infoRow}
              disabled={!editing}
              onPress={openProvincePicker}
              activeOpacity={editing ? 0.7 : 1}
            >
              <View style={styles.infoIcon}>
                <AppIcon name="map-outline" size={16} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>Tỉnh / Thành phố</Text>
                <Text style={[styles.infoValue, !form.provinceName && styles.infoEmpty]}>
                  {form.provinceName || (editing ? 'Chạm để chọn Tỉnh / Thành phố' : 'Chưa cập nhật')}
                </Text>
              </View>
              {editing ? <AppIcon name="chevron-down" size={18} color={colors.primary} /> : null}
            </TouchableOpacity>
            <View style={styles.divider} />

            {/* District Picker Row */}
            <TouchableOpacity
              style={styles.infoRow}
              disabled={!editing}
              onPress={openDistrictPicker}
              activeOpacity={editing ? 0.7 : 1}
            >
              <View style={styles.infoIcon}>
                <AppIcon name="business-outline" size={16} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>Quận / Huyện</Text>
                <Text style={[styles.infoValue, !form.districtName && styles.infoEmpty]}>
                  {form.districtName || (editing ? 'Chạm để chọn Quận / Huyện' : 'Chưa cập nhật')}
                </Text>
              </View>
              {editing ? <AppIcon name="chevron-down" size={18} color={colors.primary} /> : null}
            </TouchableOpacity>
            <View style={styles.divider} />

            <InfoRow
              styles={styles}
              colors={colors}
              icon="location-outline"
              label="Địa chỉ chi tiết"
              value={form.addressLine}
              editing={editing}
              onChangeText={(v) => setForm({ ...form, addressLine: v })}
              placeholder="Số nhà, đường, phường/xã"
            />
          </Card>

          {/* Email (readonly) */}
          <Card style={styles.infoCard}>
            <View style={styles.infoRow}>
              <View style={styles.infoIcon}>
                <AppIcon name="mail-outline" size={16} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>Email đăng nhập</Text>
                <Text style={styles.infoValue}>{user?.email || 'Chưa cập nhật'}</Text>
              </View>
              <AppIcon name="lock-closed-outline" size={15} color={colors.textMuted} />
            </View>
          </Card>

          {editing && (
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => {
                setEditing(false);
                void fetchData();
              }}
            >
              <Text style={styles.cancelBtnText}>Hủy chỉnh sửa</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Location Picker Modal */}
      <Modal
        visible={!!pickerType}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerType(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPickerType(null)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {pickerType === 'province' ? 'Chọn Tỉnh / Thành phố' : 'Chọn Quận / Huyện'}
              </Text>
              <TouchableOpacity
                style={styles.modalClose}
                onPress={() => setPickerType(null)}
                accessibilityRole="button"
                accessibilityLabel="Đóng"
              >
                <AppIcon name="close" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <View style={styles.modalSearchWrap}>
              <AppIcon name="search-outline" size={17} color={colors.textMuted} />
              <TextInput
                style={styles.modalSearchInput}
                placeholder="Tìm nhanh..."
                placeholderTextColor={colors.textMuted}
                value={pickerQuery}
                onChangeText={setPickerQuery}
              />
            </View>
            {loadingLocations ? (
              <View style={{ padding: 12, gap: 6 }}>
                <ListItemSkeleton />
                <ListItemSkeleton />
                <ListItemSkeleton />
              </View>
            ) : (
              <FlatList
                data={pickerItems}
                keyExtractor={(item) => item.code}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 24 }}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.locRow}
                    onPress={() => handleSelectLocation(item)}
                  >
                    <Text style={styles.locName}>{item.name}</Text>
                    <AppIcon name="chevron-forward" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function InfoRow({
  styles,
  colors,
  icon,
  label,
  value,
  editing,
  onChangeText,
  placeholder,
  keyboardType,
}: {
  styles: ReturnType<typeof createStyles>;
  colors: ThemePalette;
  icon: AppIconName;
  label: string;
  value: string;
  editing: boolean;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'phone-pad' | 'number-pad';
}) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <AppIcon name={icon} size={16} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{label}</Text>
        {editing ? (
          <TextInput
            style={styles.infoInput}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={colors.textMuted}
            keyboardType={keyboardType}
          />
        ) : (
          <Text style={[styles.infoValue, !value && styles.infoEmpty]}>
            {value || 'Chưa cập nhật'}
          </Text>
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: 16, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerTitle: {
    fontSize: 17.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  headerActionBtn: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAction: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    color: colors.primary,
  },
  avatarSection: { alignItems: 'center', marginBottom: 20 },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  avatarName: {
    fontSize: 19,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  avatarEmail: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    marginTop: 2,
  },
  infoCard: { padding: 0, marginBottom: 12, overflow: 'hidden' },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  infoIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
  },
  infoEmpty: { color: colors.textMuted, fontStyle: 'italic' },
  infoInput: {
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.primary,
    paddingVertical: 3,
  },
  divider: { height: 1, backgroundColor: colors.borderLight, marginHorizontal: 14 },
  cancelBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    marginTop: 8,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelBtnText: {
    fontSize: 14.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.danger,
  },
  modalBackdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '72%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  modalClose: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 14,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
  },
  modalSearchInput: {
    flex: 1,
    padding: 0,
    fontSize: 14,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
  },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    minHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  locName: { fontSize: 14.5, fontFamily: Typography.fontFamily.medium, color: colors.textPrimary },
});
