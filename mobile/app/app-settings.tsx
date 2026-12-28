/**
 * TrọCare Mobile — Unified Settings Hub (/app-settings)
 * Consolidates all fragmented configuration screens into 3 clean, scannable tabs:
 * 1. Nhà trọ  : Bảng giá dịch vụ · Chi phí định kỳ tháng · Hạn thanh toán hóa đơn
 * 2. Tự động  : SePay & VietQR tự báo · Zalo & Mẫu tin · Cài đặt thông báo
 * 3. Hệ thống : Giao diện Sáng/Tối · Hồ sơ chủ trọ · Nhật ký thao tác · Góp ý · Kinh doanh thêm · Xóa tài khoản
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import BottomSheetModal from '@/components/ui/BottomSheetModal';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { ScreenReveal } from '@/components/ui/Motion';
import { useAppToast } from '@/components/ui/ToastProvider';
import { useAuthStore } from '@/store/authStore';
import { deleteMyAccount } from '@/lib/auth';
import { loadSettingsMap, saveOwnerSettings } from '@/lib/rentalOps';
import {
  evaluateMonthlyCostStatus,
  parseMonthlyCostConfig,
  type MonthlyCostStatus,
} from '@/lib/monthlyCosts';

type SettingsTabKey = 'house' | 'automation' | 'system';

type MenuRowConfig = {
  key: string;
  icon: AppIconName;
  label: string;
  detail: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
  badgeText?: string;
  onPress: () => void;
};

function parseTabParam(raw?: string): SettingsTabKey {
  if (raw === 'automation' || raw === 'system' || raw === 'house') return raw;
  return 'house';
}

export default function UnifiedSettingsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const colors = useThemeColors();
  const { isDark, toggleMode, setMode } = useThemeStore();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { showSuccess, showError } = useAppToast();
  const { logout } = useAuthStore();

  const [activeTab, setActiveTab] = useState<SettingsTabKey>(() => parseTabParam(params.tab));
  const [refreshing, setRefreshing] = useState(false);
  const [dueDay, setDueDay] = useState<number>(5);
  const [dueDayModalVisible, setDueDayModalVisible] = useState(false);
  const [draftDueDay, setDraftDueDay] = useState<number>(5);
  const [savingDueDay, setSavingDueDay] = useState(false);
  const [monthlyCostStatus, setMonthlyCostStatus] = useState<MonthlyCostStatus | null>(null);

  useEffect(() => {
    if (params.tab) {
      setActiveTab(parseTabParam(params.tab));
    }
  }, [params.tab]);

  const loadConfig = useCallback(async () => {
    try {
      const settingsMap = await loadSettingsMap({ silentError: true }).catch(
        () => ({} as Record<string, any>),
      );
      const parsedDay = Math.min(28, Math.max(1, Number(settingsMap.invoice_due_day || 5)));
      if (Number.isFinite(parsedDay)) setDueDay(parsedDay);
      setMonthlyCostStatus(evaluateMonthlyCostStatus(parseMonthlyCostConfig(settingsMap)));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadConfig();
    }, [loadConfig]),
  );

  const handleSaveDueDay = async () => {
    try {
      setSavingDueDay(true);
      await saveOwnerSettings([
        { key: 'invoice_due_day', value: draftDueDay, type: 'number', category: 'overdue' },
      ]);
      setDueDay(draftDueDay);
      setDueDayModalVisible(false);
      showSuccess(`Hạn thanh toán hóa đơn mới là ngày ${draftDueDay} hằng tháng.`);
    } catch (err: any) {
      showError(err?.message || 'Không thể lưu ngày hạn thanh toán.');
    } finally {
      setSavingDueDay(false);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Xóa tài khoản vĩnh viễn',
      'Bạn có chắc chắn muốn xóa tài khoản? Mọi phiên đăng nhập sẽ bị thu hồi ngay lập tức.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Tiếp tục xóa',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Xác nhận lần cuối',
              'Thao tác này không thể hoàn tác. Bạn xác nhận muốn xóa tài khoản TrọCare?',
              [
                { text: 'Không', style: 'cancel' },
                {
                  text: 'Xóa tài khoản',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await deleteMyAccount();
                      await logout();
                      router.replace('/(auth)/login');
                    } catch (err: any) {
                      Alert.alert(
                        'Không thể xóa tài khoản',
                        err?.message || 'Vui lòng thử lại sau.',
                      );
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  };

  const houseRows: MenuRowConfig[] = [
    {
      key: 'services',
      icon: 'list-outline',
      label: 'Bảng giá dịch vụ',
      detail: 'Đơn giá điện, nước, wifi, rác & phụ phí phòng',
      onPress: () => router.push('/services' as any),
    },
    {
      key: 'monthly_costs',
      icon: 'calendar-outline',
      label: 'Chi phí định kỳ tháng',
      detail: 'Tiền mạng, rác, công an & lịch nhắc chốt tháng',
      tone: monthlyCostStatus?.isDue ? 'warning' : 'default',
      badgeText: monthlyCostStatus?.isDue ? 'Cần chốt' : undefined,
      onPress: () => router.push('/monthly-costs' as any),
    },
    {
      key: 'due_day',
      icon: 'alarm-outline',
      label: 'Hạn thanh toán hóa đơn',
      detail: `Ngày ${dueDay} hằng tháng · quá hạn tự cảnh báo`,
      onPress: () => {
        setDraftDueDay(dueDay);
        setDueDayModalVisible(true);
      },
    },
  ];

  const automationRows: MenuRowConfig[] = [
    {
      key: 'sepay',
      icon: 'swap-horizontal-outline',
      label: 'SePay & VietQR tự báo',
      detail: 'Tài khoản nhận tiền & tự động gạch nợ chuyển khoản',
      tone: 'success',
      onPress: () => router.push('/sepay' as any),
    },
    {
      key: 'zalo',
      icon: 'chatbubble-ellipses-outline',
      label: 'Zalo & Mẫu tin nhắn',
      detail: 'Quét QR gửi hóa đơn, phiếu cọc & nhắc nợ nhanh',
      onPress: () => router.push('/zalo' as any),
    },
    {
      key: 'notifications',
      icon: 'notifications-outline',
      label: 'Cài đặt thông báo',
      detail: 'Bật/tắt báo tiền về và nhắc hóa đơn quá hạn',
      onPress: () => router.push('/notifications/settings' as any),
    },
  ];

  const systemRows: MenuRowConfig[] = [
    {
      key: 'profile',
      icon: 'person-outline',
      label: 'Hồ sơ chủ trọ',
      detail: 'Thông tin cá nhân, số điện thoại, địa chỉ & xác thực',
      onPress: () => router.push('/profile' as any),
    },
    {
      key: 'audit_logs',
      icon: 'time-outline',
      label: 'Nhật ký thao tác',
      detail: 'Lịch sử tạo, sửa, xóa dữ liệu của nhà trọ',
      onPress: () => router.push('/audit-logs' as any),
    },
    {
      key: 'feedback',
      icon: 'help-circle-outline',
      label: 'Báo cáo lỗi / Góp ý',
      detail: 'Gửi yêu cầu hỗ trợ hoặc đề xuất tính năng',
      onPress: () => router.push('/feedback' as any),
    },
    {
      key: 'trading',
      icon: 'trending-up-outline',
      label: 'Kinh doanh hàng hóa',
      detail: 'Tiện ích mở rộng quản lý bán thêm ngoài phòng trọ',
      onPress: () => router.push('/trading' as any),
    },
  ];

  const screenTitle =
    activeTab === 'house'
      ? 'Cài đặt nhà trọ'
      : activeTab === 'automation'
      ? 'Thanh toán & Tự động'
      : 'Cài đặt ứng dụng';

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: true, title: screenTitle }} />

      {/* Animated Segmented 3-Tab Switcher */}
      <View style={styles.tabBarWrap}>
        <SegmentedControl
          value={activeTab}
          onChange={setActiveTab}
          options={[
            {
              key: 'house',
              label: 'Nhà trọ',
              icon: 'home-outline',
              badgeDot: Boolean(monthlyCostStatus?.isDue),
            },
            { key: 'automation', label: 'Tự động', icon: 'flash-outline' },
            { key: 'system', label: 'Hệ thống', icon: 'settings-outline' },
          ]}
        />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadConfig();
            }}
            tintColor={colors.primary}
          />
        }
      >
        {activeTab === 'house' ? (
          <ScreenReveal key="house" style={styles.tabPanel}>
            <Text style={styles.sectionHint}>
              Thiết lập đơn giá, chi phí cố định và lịch chốt tiền áp dụng chung cho các dãy trọ.
            </Text>
            <View style={styles.menuGroup}>
              {houseRows.map((row, index) => (
                <React.Fragment key={row.key}>
                  <ConfigRow row={row} colors={colors} styles={styles} />
                  {index < houseRows.length - 1 ? <View style={styles.divider} /> : null}
                </React.Fragment>
              ))}
            </View>
          </ScreenReveal>
        ) : null}

        {activeTab === 'automation' ? (
          <ScreenReveal key="automation" style={styles.tabPanel}>
            <Text style={styles.sectionHint}>
              Kết nối tài khoản ngân hàng VietQR, Zalo và thông báo để tự động gạch nợ và gửi hóa đơn.
            </Text>
            <View style={styles.menuGroup}>
              {automationRows.map((row, index) => (
                <React.Fragment key={row.key}>
                  <ConfigRow row={row} colors={colors} styles={styles} />
                  {index < automationRows.length - 1 ? <View style={styles.divider} /> : null}
                </React.Fragment>
              ))}
            </View>
          </ScreenReveal>
        ) : null}

        {activeTab === 'system' ? (
          <ScreenReveal key="system" style={styles.tabPanel}>
            <Text style={styles.sectionHint}>
              Tùy chỉnh giao diện hiển thị, tra cứu lịch sử thao tác và các công cụ hỗ trợ tài khoản.
            </Text>

            <View style={styles.menuGroup}>
              <TouchableOpacity
                style={styles.menuItem}
                onPress={toggleMode}
                activeOpacity={0.75}
                accessibilityRole="switch"
                accessibilityState={{ checked: isDark }}
              >
                <View style={[styles.menuIcon, { backgroundColor: colors.surfaceMuted }]}>
                  <AppIcon
                    name={isDark ? 'moon-outline' : 'sunny-outline'}
                    size={18}
                    color={colors.textPrimary}
                  />
                </View>
                <View style={styles.menuContent}>
                  <Text style={styles.menuLabel}>Chế độ tối (Dark Mode)</Text>
                  <Text style={styles.menuDetail}>
                    {isDark ? 'Đang bật chế độ tối dịu mắt' : 'Đang dùng giao diện sáng tối giản'}
                  </Text>
                </View>
                <Switch
                  value={isDark}
                  onValueChange={(next) => setMode(next ? 'dark' : 'light')}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                  {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                />
              </TouchableOpacity>

              <View style={styles.divider} />

              {systemRows.map((row, index) => (
                <React.Fragment key={row.key}>
                  <ConfigRow row={row} colors={colors} styles={styles} />
                  {index < systemRows.length - 1 ? <View style={styles.divider} /> : null}
                </React.Fragment>
              ))}
            </View>

            <View style={styles.dangerCard}>
              <Text style={styles.dangerSectionTitle}>Quản lý tài khoản</Text>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={handleDeleteAccount}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Xóa tài khoản vĩnh viễn"
              >
                <AppIcon name="trash-outline" size={16} color={colors.danger} />
                <Text style={styles.deleteBtnText}>Xóa tài khoản vĩnh viễn</Text>
              </TouchableOpacity>
            </View>
          </ScreenReveal>
        ) : null}
      </ScrollView>

      {/* Animated Invoice Due Day Picker Sheet */}
      <BottomSheetModal
        visible={dueDayModalVisible}
        title="Hạn thanh toán hóa đơn"
        subtitle="Tự chuyển sang Quá hạn sau ngày đã chọn"
        onClose={() => setDueDayModalVisible(false)}
        footer={
          <Button
            title={savingDueDay ? 'Đang lưu...' : `Lưu hạn ngày ${draftDueDay} hằng tháng`}
            variant="primary"
            onPress={handleSaveDueDay}
            loading={savingDueDay}
            fullWidth
          />
        }
      >
        <Text style={styles.modalDesc}>
          Hóa đơn chưa đóng sau ngày này sẽ tự chuyển sang trạng thái Quá hạn (đồng bộ trên điện thoại và máy tính).
        </Text>
        <View style={styles.dayGrid}>
          {Array.from({ length: 28 }, (_, idx) => idx + 1).map((day) => {
            const selected = draftDueDay === day;
            return (
              <TouchableOpacity
                key={day}
                style={[styles.dayCell, selected && styles.dayCellActive]}
                onPress={() => setDraftDueDay(day)}
              >
                <Text style={[styles.dayCellText, selected && styles.dayCellTextActive]}>
                  {day}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheetModal>
    </View>
  );
}

function ConfigRow({
  row,
  colors,
  styles,
}: {
  row: MenuRowConfig;
  colors: ThemePalette;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <TouchableOpacity style={styles.menuItem} onPress={row.onPress} activeOpacity={0.74}>
      <View style={[styles.menuIcon, { backgroundColor: colors.surfaceMuted }]}>
        <AppIcon
          name={row.icon}
          size={18}
          color={row.tone === 'danger' ? colors.danger : colors.textPrimary}
        />
      </View>
      <View style={styles.menuContent}>
        <Text style={styles.menuLabel} numberOfLines={1}>
          {row.label}
        </Text>
        <Text style={styles.menuDetail} numberOfLines={2}>
          {row.detail}
        </Text>
      </View>
      {row.badgeText ? (
        <View style={styles.rowAlertPill}>
          <Text style={styles.rowAlertPillText}>{row.badgeText}</Text>
        </View>
      ) : null}
      <AppIcon name="chevron-forward" size={16} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemePalette, isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    tabBarWrap: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 6,
      backgroundColor: colors.background,
    },
    tabBar: {
      flexDirection: 'row',
      padding: 4,
      borderRadius: 14,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 4,
    },
    tabPill: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: 38,
      borderRadius: 10,
    },
    tabPillActive: {
      backgroundColor: colors.surface,
      ...(isDark
        ? {}
        : Platform.select({
            web: { boxShadow: '0 1px 4px rgba(15, 23, 42, 0.08)' } as any,
            ios: {
              shadowColor: '#0F172A',
              shadowOffset: { width: 0, height: 1 },
              shadowOpacity: 0.08,
              shadowRadius: 3,
            },
            android: { elevation: 1 },
          })),
    },
    tabPillText: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textSecondary,
    },
    tabPillTextActive: {
      color: colors.primary,
      fontFamily: Typography.fontFamily.bold,
    },
    tabDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: colors.danger,
    },
    scroll: { flex: 1 },
    scrollContent: { padding: 16, paddingBottom: 36, gap: 14 },
    tabPanel: { gap: 14 },
    sectionHint: {
      fontSize: 12.5,
      lineHeight: 18,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
      paddingHorizontal: 2,
    },
    menuGroup: {
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 60,
      paddingHorizontal: 14,
      paddingVertical: 11,
    },
    menuIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    menuContent: { flex: 1, minWidth: 0 },
    menuLabel: {
      fontSize: 14.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textPrimary,
    },
    menuDetail: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 16.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginLeft: 64,
    },
    rowAlertPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: colors.warningLight,
      borderWidth: 1,
      borderColor: colors.warningBorder,
    },
    rowAlertPillText: {
      fontSize: 10.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.warningDark,
    },
    dangerCard: {
      marginTop: 8,
      padding: 14,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
      gap: 10,
    },
    dangerSectionTitle: {
      fontSize: 12,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    deleteBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 44,
      borderRadius: 12,
      backgroundColor: colors.dangerLight,
    },
    deleteBtnText: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.danger,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 30,
      gap: 14,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 38,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.borderStrong,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    modalTitle: {
      fontSize: 16.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
    },
    modalCloseBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalDesc: {
      fontSize: 12.5,
      lineHeight: 18,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textSecondary,
    },
    dayGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    dayCell: {
      width: '12.2%',
      minHeight: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCellActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    dayCellText: {
      fontSize: 13,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    dayCellTextActive: { color: '#FFFFFF' },
  });
