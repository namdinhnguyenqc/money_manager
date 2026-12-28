/**
 * TrọCare Mobile — Quản lý (True Mercury Account, Asset Vault & Operations Hub)
 * - Crisp White Chrome Header ("Quản lý" — zero Dark/Light toggle on header)
 * - Signature Obsidian-Indigo Account & Portfolio Vault Card (Profile + Live Wallet / Deposit / Contract strip)
 * - Clean borderless-icon Mercury grouped list rows (zero clunky 2×3 icon box grid!)
 * - Clean bottom Sign-Out action + version caption
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import { useThemeStore } from '@/store/themeStore';
import Typography from '@/constants/Typography';
import MercuryTopStage, { StageIconBtn } from '@/components/ui/MercuryTopStage';
import { TabScreenTransition } from '@/components/ui/Motion';
import { useAuthStore } from '@/store/authStore';
import { apiGet, peekApiCache } from '@/lib/api';
import { loadProfile, type OwnerProfile } from '@/lib/profile';
import { depositPaidAmount, loadSettingsMap } from '@/lib/rentalOps';
import {
  evaluateMonthlyCostStatus,
  parseMonthlyCostConfig,
  type MonthlyCostStatus,
} from '@/lib/monthlyCosts';

type MenuRowItem = {
  key: string;
  icon: AppIconName;
  label: string;
  detail: string;
  route: string;
  metaRight?: string;
  badgeText?: string;
  badgeDot?: boolean;
};

type PortfolioSnapshot = {
  walletBalance: number;
  depositsHeld: number;
  activeContracts: number;
  facilityCount: number;
  roomCount: number;
};

const DASHBOARD_PATH = '/owner/dashboard-init';

function computeSnapshot(raw: any): PortfolioSnapshot | null {
  if (!raw) return null;
  const wallets: any[] = raw.wallets ?? [];
  const rooms: any[] = raw.rooms ?? [];
  const deposits: any[] = raw.deposits ?? [];
  const houses: any[] = raw.boardingHouses ?? [];

  const walletBalance = wallets.reduce((sum, w) => sum + Number(w.balance || 0), 0);
  const occupiedRooms = rooms.filter((r) =>
    ['occupied', 'occupied_soon'].includes(String(r.status || '').trim().toLowerCase()),
  );
  const contractDeposits = occupiedRooms.reduce((sum, r) => sum + Number(r.deposit || 0), 0);
  const holdingReservations = deposits
    .filter(
      (d) =>
        ['active', 'holding', 'held'].includes(String(d.status || '').toLowerCase()) &&
        !d.contract_id,
    )
    .reduce((sum, d) => sum + depositPaidAmount(d), 0);

  return {
    walletBalance,
    depositsHeld: contractDeposits + holdingReservations,
    activeContracts: occupiedRooms.length,
    facilityCount: houses.length,
    roomCount: rooms.length,
  };
}

function compactVnd(value?: number | null): string {
  const n = Number(value || 0);
  if (Math.abs(n) >= 1_000_000_000) {
    return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(n / 1_000_000_000)} tỷ`;
  }
  if (Math.abs(n) >= 1_000_000) {
    return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(n / 1_000_000)} tr`;
  }
  if (Math.abs(n) >= 1_000) {
    return `${Math.round(n / 1_000)}k`;
  }
  return `${Math.round(n)} ₫`;
}

function fullVnd(value?: number | null): string {
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Math.round(Number(value || 0)))} ₫`;
}

export default function SettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const isDark = useThemeStore((s) => s.isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { user, isDemo, logout } = useAuthStore();
  const [profile, setProfile] = useState<OwnerProfile | null>(null);
  const [snapshot, setSnapshot] = useState<PortfolioSnapshot | null>(() =>
    computeSnapshot(peekApiCache<any>(DASHBOARD_PATH)),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [dueDay, setDueDay] = useState<number>(5);
  const [monthlyCostStatus, setMonthlyCostStatus] = useState<MonthlyCostStatus | null>(null);

  const fetchData = useCallback(async (force = false) => {
    try {
      const [nextProfile, settingsMap, dashRes] = await Promise.all([
        loadProfile().catch(() => null),
        loadSettingsMap({ silentError: true }).catch(() => ({} as Record<string, any>)),
        apiGet<any>(DASHBOARD_PATH, {
          forceRefresh: force,
          cacheTtlMs: 60 * 1000,
          silentError: true,
        }).catch(() => null),
      ]);
      if (nextProfile) setProfile(nextProfile);
      if (dashRes) setSnapshot(computeSnapshot(dashRes));
      const parsedDay = Math.min(28, Math.max(1, Number(settingsMap.invoice_due_day || 5)));
      if (Number.isFinite(parsedDay)) setDueDay(parsedDay);
      setMonthlyCostStatus(evaluateMonthlyCostStatus(parseMonthlyCostConfig(settingsMap)));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void fetchData(false);
    }, [fetchData]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    void fetchData(true);
  };

  const handleLogout = () => {
    if (Platform.OS === 'web') {
      void (async () => {
        await logout();
        router.replace('/(auth)/login');
      })();
      return;
    }
    Alert.alert('Đăng xuất', 'Bạn có chắc chắn muốn đăng xuất?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const displayName = profile?.fullName || (user as any)?.fullName || user?.email || 'Chủ trọ';
  const initials = String(displayName)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'TC';
  const portfolioMeta = snapshot
    ? `Chủ trọ · ${snapshot.facilityCount} cơ sở · ${snapshot.roomCount} phòng`
    : user?.email || 'Chủ trọ TrọCare';

  const operationsBento: Array<{
    key: string;
    icon: AppIconName;
    label: string;
    sub: string;
    route: string;
    accentColor: string;
    badgeDot?: boolean;
  }> = [
    {
      key: 'contracts',
      icon: 'file-pen',
      label: 'Hợp đồng',
      sub: snapshot ? `${snapshot.activeContracts} hiệu lực` : 'Quản lý HĐ',
      route: '/(tabs)/contracts',
      accentColor: isDark ? '#60A5FA' : '#0057FF',
    },
    {
      key: 'tenants',
      icon: 'people',
      label: 'Khách thuê',
      sub: 'Hồ sơ & CCCD',
      route: '/tenants',
      accentColor: isDark ? '#60A5FA' : '#0057FF',
    },
    {
      key: 'deposits',
      icon: 'qr-code',
      label: 'Tiền cọc QR',
      sub: snapshot && snapshot.depositsHeld > 0 ? compactVnd(snapshot.depositsHeld) : 'Phiếu cọc QR',
      route: '/deposit',
      accentColor: isDark ? '#16E0CC' : '#009E90',
    },
    {
      key: 'utilities',
      icon: 'flash',
      label: 'Điện nước',
      sub: monthlyCostStatus?.isDue ? 'Cần chốt kỳ này' : 'Chốt định kỳ',
      route: '/utilities',
      accentColor: isDark ? '#60A5FA' : '#0057FF',
      badgeDot: Boolean(monthlyCostStatus?.isDue),
    },
    {
      key: 'reports',
      icon: 'bar-chart',
      label: 'Báo cáo',
      sub: 'Lãi lỗ & quỹ',
      route: '/(tabs)/reports',
      accentColor: isDark ? '#16E0CC' : '#009E90',
    },
    {
      key: 'wallets',
      icon: 'wallet',
      label: 'Ví & Quỹ',
      sub: 'SePay tự động',
      route: '/wallets',
      accentColor: isDark ? '#60A5FA' : '#0057FF',
    },
  ];

  const configRows: Array<MenuRowItem & { iconColor: string }> = [
    {
      key: 'system',
      icon: 'settings',
      label: 'Cài đặt ứng dụng',
      detail: `${isDark ? 'Giao diện tối' : 'Giao diện sáng'} · Nhắc lịch · SePay`,
      route: '/app-settings?tab=system',
      iconColor: isDark ? '#60A5FA' : '#0057FF',
    },
    {
      key: 'house',
      icon: 'flash',
      label: 'Biểu giá & Cài đặt nhà trọ',
      detail: `Điện, nước, wifi, rác · Hạn ngày ${dueDay}`,
      route: '/app-settings?tab=house',
      badgeText: monthlyCostStatus?.isDue ? 'Cần chốt' : undefined,
      iconColor: isDark ? '#16E0CC' : '#009E90',
    },
    {
      key: 'automation',
      icon: 'credit-card',
      label: 'Thanh toán & Tự động',
      detail: 'VietQR SePay · Gửi Zalo · Thông báo',
      route: '/app-settings?tab=automation',
      iconColor: isDark ? '#60A5FA' : '#0057FF',
    },
    {
      key: 'profile',
      icon: 'people',
      label: 'Hồ sơ chủ trọ & Góp ý',
      detail: user?.email || 'Cập nhật thông tin tài khoản',
      route: '/profile',
      iconColor: isDark ? '#16E0CC' : '#009E90',
    },
  ];

  return (
    <TabScreenTransition style={styles.container}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollOuter}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* ─── #01 Private Navy Executive Vault Header (ZERO Dark/Light button on header!) ─── */}
        <MercuryTopStage
          paddingBottom={22}
          left={
            <TouchableOpacity
              style={styles.vaultProfileRow}
              onPress={() => router.push('/profile' as any)}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel="Mở hồ sơ chủ trọ"
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initials}</Text>
              </View>
              <View style={styles.profileCopy}>
                <Text style={styles.profileName} numberOfLines={1}>
                  {displayName}
                </Text>
                <Text style={styles.profileMeta} numberOfLines={1}>
                  {portfolioMeta}
                </Text>
              </View>
            </TouchableOpacity>
          }
          right={
            <View style={styles.proPill}>
              <Text style={styles.proPillText}>{isDemo ? 'Demo' : 'Gói Pro'}</Text>
            </View>
          }
        >
          <View style={styles.vaultCardsRow}>
            <TouchableOpacity
              style={styles.vaultGlassTile}
              onPress={() => router.push('/wallets' as any)}
              activeOpacity={0.76}
            >
              <Text style={styles.vaultMetricLabel}>Tổng số dư ví</Text>
              <Text style={styles.vaultMetricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
                {snapshot ? fullVnd(snapshot.walletBalance) : '—'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.vaultGlassTile}
              onPress={() => router.push('/deposit' as any)}
              activeOpacity={0.76}
            >
              <Text style={styles.vaultMetricLabel}>Tiền cọc đang giữ</Text>
              <Text style={styles.vaultMetricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
                {snapshot ? fullVnd(snapshot.depositsHeld) : '—'}
              </Text>
            </TouchableOpacity>
          </View>
        </MercuryTopStage>

        <View style={styles.bodyContent}>
          {/* ─── Group 1: Nghiệp vụ vận hành (Clean 2x3 Bento Grid · Zero Truncation) ─── */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>NGHIỆP VỤ VẬN HÀNH</Text>
            <View style={styles.bentoGrid}>
              {operationsBento.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  style={styles.bentoCard}
                  onPress={() => router.push(item.route as any)}
                  activeOpacity={0.76}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                >
                  <View style={styles.bentoIconWrap}>
                    <AppIcon name={item.icon} size={19} color={item.accentColor} weight="duotone" />
                    {item.badgeDot ? <View style={styles.rowDot} /> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.bentoLabel} numberOfLines={1}>
                      {item.label}
                    </Text>
                    <Text style={styles.bentoSub} numberOfLines={1}>
                      {item.sub}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* ─── Group 2: Hệ thống & Cấu hình (Elevated White Card) ─── */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>HỆ THỐNG & CẤU HÌNH</Text>
            <View style={styles.menuGroup}>
              {configRows.map((row, index) => (
                <React.Fragment key={row.key}>
                  <MercuryMenuRow
                    item={row}
                    iconColor={row.iconColor}
                    onPress={() => router.push(row.route as any)}
                    colors={colors}
                    styles={styles}
                  />
                  {index < configRows.length - 1 ? <View style={styles.divider} /> : null}
                </React.Fragment>
              ))}
            </View>
          </View>

          {/* ─── Bottom Sign-Out Action (Strictly at bottom) ─── */}
          <View style={styles.logoutFooter}>
            <TouchableOpacity
              style={styles.logoutBtn}
              onPress={handleLogout}
              activeOpacity={0.74}
              accessibilityRole="button"
              accessibilityLabel="Đăng xuất"
            >
              <AppIcon name="log-out-outline" size={17} color={colors.danger} />
              <Text style={styles.logoutText}>Đăng xuất tài khoản</Text>
            </TouchableOpacity>
            <Text style={styles.versionCaption}>
              TrọCare · Phiên bản 1.0{isDemo ? ' · Dữ liệu mẫu local' : ''}
            </Text>
          </View>
        </View>
      </ScrollView>
    </TabScreenTransition>
  );
}

function MercuryMenuRow({
  item,
  iconColor,
  onPress,
  colors,
  styles,
}: {
  item: MenuRowItem;
  iconColor: string;
  onPress: () => void;
  colors: ThemePalette;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <TouchableOpacity
      style={styles.menuItem}
      onPress={onPress}
      activeOpacity={0.68}
      accessibilityRole="button"
      accessibilityLabel={item.label}
    >
      <View style={styles.iconSlot}>
        <AppIcon name={item.icon} size={18} color={iconColor} weight="duotone" />
        {item.badgeDot ? <View style={styles.rowDot} /> : null}
      </View>
      <View style={styles.menuContent}>
        <Text style={styles.menuLabel} numberOfLines={1}>
          {item.label}
        </Text>
        <Text style={styles.menuDetail} numberOfLines={1}>
          {item.detail}
        </Text>
      </View>
      {item.badgeText ? (
        <View style={styles.rowAlertTag}>
          <Text style={styles.rowAlertTagText}>{item.badgeText}</Text>
        </View>
      ) : item.metaRight ? (
        <Text style={styles.menuMetaRight} numberOfLines={1}>
          {item.metaRight}
        </Text>
      ) : null}
      <AppIcon name="chevron-forward" size={15} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemePalette, isDark: boolean) => {
  const softShadow = isDark
    ? { borderWidth: 1, borderColor: colors.border }
    : Platform.select({
        web: { boxShadow: '0 2px 10px rgba(7, 22, 51, 0.05)' } as any,
        ios: {
          shadowColor: '#071633',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
        },
        android: { elevation: 2 },
      });

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    scrollOuter: { paddingBottom: 108 },
    bodyContent: {
      paddingHorizontal: 16,
      paddingTop: 18,
      gap: 20,
    },

    // ─── #01 Private Navy Executive Vault Header ───
    vaultProfileRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minWidth: 0,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 16,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.22)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      fontSize: 15,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
    },
    profileCopy: { flex: 1, minWidth: 0 },
    profileName: {
      fontSize: 17,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      letterSpacing: -0.25,
    },
    profileMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(224, 242, 254, 0.76)',
    },
    proPill: {
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: 'rgba(22, 224, 204, 0.16)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(22, 224, 204, 0.34)',
    },
    proPillText: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.bold,
      color: '#5EEAD4',
    },
    vaultCardsRow: {
      flexDirection: 'row',
      gap: 10,
    },
    vaultGlassTile: {
      flex: 1,
      borderRadius: 16,
      padding: 13,
      backgroundColor: 'rgba(255, 255, 255, 0.10)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255, 255, 255, 0.12)',
      gap: 4,
    },
    vaultMetricLabel: {
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: 'rgba(224, 242, 254, 0.74)',
    },
    vaultMetricValue: {
      fontSize: 16,
      fontFamily: Typography.fontFamily.bold,
      color: '#FFFFFF',
      fontVariant: ['tabular-nums'],
      letterSpacing: -0.3,
    },

    // ─── Section Headers & 2x3 Operations Bento Grid ───
    section: { gap: 10 },
    sectionTitle: {
      paddingHorizontal: 2,
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textMuted,
      letterSpacing: 0.55,
    },
    bentoGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 10,
    },
    bentoCard: {
      width: '48.5%',
      borderRadius: 16,
      backgroundColor: colors.surface,
      paddingHorizontal: 12,
      paddingVertical: 13,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      ...softShadow,
    },
    bentoIconWrap: {
      position: 'relative',
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: isDark ? 'rgba(22, 224, 204, 0.12)' : '#EBF2FF',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    bentoLabel: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.15,
    },
    bentoSub: {
      marginTop: 2,
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },

    // ─── System & Config Grouped Card ───
    menuGroup: {
      borderRadius: 18,
      backgroundColor: colors.surface,
      overflow: 'hidden',
      ...softShadow,
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 60,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    iconSlot: {
      position: 'relative',
      width: 36,
      height: 36,
      borderRadius: 11,
      backgroundColor: isDark ? 'rgba(22, 224, 204, 0.10)' : '#EBF2FF',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    rowDot: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: colors.danger,
      borderWidth: 1.5,
      borderColor: colors.surface,
    },
    menuContent: { flex: 1, minWidth: 0 },
    menuLabel: {
      fontSize: 14,
      fontFamily: Typography.fontFamily.bold,
      color: colors.textPrimary,
      letterSpacing: -0.15,
    },
    menuDetail: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
    menuMetaRight: {
      fontSize: 12.5,
      fontFamily: Typography.fontFamily.semibold,
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    rowAlertTag: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: colors.warningLight,
    },
    rowAlertTagText: {
      fontSize: 11,
      fontFamily: Typography.fontFamily.bold,
      color: colors.warningDark,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.borderLight,
      marginLeft: 62,
    },

    // ─── Bottom Sign Out ───
    logoutFooter: {
      paddingTop: 4,
      gap: 12,
    },
    logoutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 48,
      borderRadius: 16,
      backgroundColor: colors.dangerLight,
    },
    logoutText: {
      fontSize: 13.5,
      fontFamily: Typography.fontFamily.bold,
      color: colors.dangerDark,
    },
    versionCaption: {
      textAlign: 'center',
      fontSize: 11.5,
      fontFamily: Typography.fontFamily.regular,
      color: colors.textMuted,
    },
  });
};
