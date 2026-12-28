/**
 * TrọCare Mobile — Wallets Management Screen
 * List wallets with balances, create new wallet, delete wallet, bootstrap defaults.
 */

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Alert, RefreshControl, TextInput, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import { HeaderIconAction } from '@/components/ui/HeaderActions';
import DataErrorState from '@/components/ui/DataErrorState';
import { useAppToast } from '@/components/ui/ToastProvider';
import { CardSkeleton } from '@/components/ui/Skeleton';
import {
  loadWallets, createWallet, deleteWallet, formatMoney,
  type Wallet,
} from '@/lib/rentalOps';

const WALLET_TYPES = [
  { value: 'personal', label: 'Cá nhân (Chi tiêu riêng)' },
  { value: 'rental', label: 'Quỹ trọ (Thu chi phòng trọ)' },
  { value: 'trading', label: 'Kinh doanh (Vốn nhập hàng)' },
];

export default function WalletsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { showSuccess, showError, showToast } = useAppToast();
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    type: 'personal',
  });

  const fetchData = useCallback(async (force = false) => {
    setLoadError('');
    try {
      const data = await loadWallets(force ? { forceRefresh: true } : undefined);
      setWallets(data);
    } catch (err: any) {
      setLoadError(err?.message || 'Không tải được danh sách ví.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData(true);
  };

  const handleCreate = async () => {
    if (!form.name.trim()) {
      showError('Vui lòng nhập tên ví.', 'Thiếu thông tin');
      return;
    }
    setSaving(true);
    try {
      await createWallet({
        name: form.name.trim(),
        type: form.type,
      });
      setForm({ name: '', type: 'personal' });
      setShowAdd(false);
      await fetchData(true);
      showSuccess('Ví mới đã được tạo.');
    } catch (err: any) {
      showError(err?.message || 'Không thể tạo ví.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id: string, name: string) => {
    Alert.alert('Xóa ví', `Bạn có chắc chắn muốn xóa ví "${name}"? Thao tác này có thể ảnh hưởng đến các giao dịch liên kết.`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteWallet(id);
            await fetchData(true);
            showSuccess('Ví đã được xóa.');
          } catch (err: any) {
            showError(err?.message || 'Không thể xóa ví.');
          }
        },
      },
    ]);
  };

  const bootstrapWallets = async () => {
    setSaving(true);
    try {
      const DEFAULT_WALLETS = [
        { name: 'Ví cá nhân', type: 'personal' },
        { name: 'Quỹ nhà trọ', type: 'rental' },
        { name: 'Vốn nhập hàng', type: 'trading' },
      ];
      const existingTypes = new Set(wallets.map((w) => w.type));
      const missing = DEFAULT_WALLETS.filter((w) => !existingTypes.has(w.type));

      if (missing.length === 0) {
        showToast('Bạn đã có đầy đủ các loại ví mặc định.', 'info');
        return;
      }

      for (const w of missing) {
        await createWallet(w);
      }
      await fetchData(true);
      showSuccess('Bộ ví mặc định đã được khởi tạo.');
    } catch (err: any) {
      showError(err?.message || 'Không thể khởi tạo ví mặc định.');
    } finally {
      setSaving(false);
    }
  };

  const getWalletIcon = (type?: string) => {
    switch (type) {
      case 'personal':
        return { name: 'person-outline' as const, color: colors.primary, bg: colors.primarySoft };
      case 'rental':
        return { name: 'home-outline' as const, color: colors.success, bg: colors.successLight };
      case 'trading':
        return { name: 'trending-up-outline' as const, color: colors.warning, bg: colors.warningLight };
      default:
        return { name: 'wallet-outline' as const, color: colors.primary, bg: colors.primaryLight };
    }
  };

  const getWalletTypeDescription = (type?: string) => {
    switch (type) {
      case 'personal':
        return 'Chi tiêu cá nhân tách biệt';
      case 'rental':
        return 'Thu chi vận hành phòng trọ';
      case 'trading':
        return 'Vốn nhập hàng kinh doanh';
      default:
        return 'Tài khoản tùy chỉnh';
    }
  };

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Ví & Tài khoản',
          headerRight: () => (
            <HeaderIconAction
              icon={showAdd ? 'close' : 'add'}
              tone={showAdd ? 'soft' : 'primary'}
              onPress={() => setShowAdd((prev) => !prev)}
              accessibilityLabel={showAdd ? 'Đóng biểu mẫu thêm ví' : 'Thêm ví mới'}
            />
          ),
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.container}>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
        >
          {/* Quick Bootstrap Card */}
          {!loadError && wallets.length < 3 && (
            <Card style={styles.promoCard}>
              <View style={styles.promoHeader}>
                <AppIcon name="sparkles-outline" size={20} color={colors.primary} />
                <Text style={styles.promoTitle}>Khởi tạo bộ ví mặc định</Text>
              </View>
              <Text style={styles.promoText}>
                Tạo nhanh 3 ví thiết yếu: Ví cá nhân, Quỹ nhà trọ, Vốn nhập hàng để quản lý dòng tiền tách bạch.
              </Text>
              <TouchableOpacity style={styles.promoBtn} onPress={bootstrapWallets} disabled={saving}>
                <Text style={styles.promoBtnText}>{saving ? 'Đang tạo...' : 'Khởi tạo ngay'}</Text>
              </TouchableOpacity>
            </Card>
          )}

          {/* Add Form */}
          {showAdd && (
            <Card style={styles.addCard}>
              <Text style={styles.addTitle}>Thêm ví / Tài khoản mới</Text>
              <TextInput
                style={styles.input}
                placeholder="Tên ví (VD: BIDV cá nhân)"
                placeholderTextColor={colors.textMuted}
                value={form.name}
                onChangeText={(v) => setForm({ ...form, name: v })}
              />

              <Text style={styles.label}>Loại ví</Text>
              <View style={styles.typeRow}>
                {WALLET_TYPES.map((t) => (
                  <TouchableOpacity
                    key={t.value}
                    style={[styles.typeChip, form.type === t.value && styles.typeChipActive]}
                    onPress={() => setForm({ ...form, type: t.value })}
                  >
                    <Text style={[styles.typeChipText, form.type === t.value && styles.typeChipTextActive]}>
                      {t.label.split(' (')[0]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.addActions}>
                <TouchableOpacity style={styles.cancelAction} onPress={() => setShowAdd(false)}>
                  <Text style={styles.cancelActionText}>Hủy</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.saveAction} onPress={handleCreate} disabled={saving}>
                  <Text style={styles.saveActionText}>{saving ? 'Đang tạo...' : 'Lưu ví'}</Text>
                </TouchableOpacity>
              </View>
            </Card>
          )}

          {/* Wallets List */}
          {loading ? (
            <View style={{ gap: 10 }}>
              <CardSkeleton />
              <CardSkeleton />
            </View>
          ) : loadError && wallets.length === 0 ? (
            <DataErrorState
              title="Chưa tải được danh sách ví"
              message={loadError}
              onRetry={() => {
                setLoading(true);
                fetchData(true);
              }}
            />
          ) : wallets.length === 0 ? (
            <Card style={styles.emptyCard}>
              <AppIcon name="wallet-outline" size={44} color={colors.textMuted} />
              <Text style={styles.emptyText}>Chưa có ví nào được tạo</Text>
              <Text style={styles.emptySubtext}>Ấn nút + góc trên hoặc khởi tạo bộ ví mặc định</Text>
            </Card>
          ) : (
            wallets.map((wallet) => {
              const iconConfig = getWalletIcon(wallet.type);
              const isDefault = ['personal', 'rental', 'trading'].includes(wallet.type || '');
              return (
                <TouchableOpacity
                  key={wallet.id}
                  activeOpacity={0.7}
                  onPress={() => router.push({
                    pathname: '/transactions',
                    params: { walletId: wallet.id, walletName: wallet.name }
                  } as any)}
                >
                  <Card style={styles.walletCard}>
                    <View style={styles.walletHeader}>
                      <View style={[styles.iconContainer, { backgroundColor: iconConfig.bg }]}>
                        <AppIcon name={iconConfig.name} size={20} color={iconConfig.color} />
                      </View>
                      <View style={{ flex: 1, paddingRight: isDefault ? 0 : 40 }}>
                        <View style={styles.nameRow}>
                          <Text style={styles.walletName}>{wallet.name}</Text>
                          {isDefault && (
                            <View style={styles.tag}>
                              <Text style={styles.tagText}>Mặc định</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.walletType}>{getWalletTypeDescription(wallet.type)}</Text>
                      </View>
                    </View>

                    <View style={styles.balanceContainer}>
                      <Text style={styles.balanceLabel}>Số dư khả dụng</Text>
                      <Text style={styles.balanceValue}>{formatMoney(wallet.balance ?? 0)}</Text>
                    </View>

                    {!isDefault ? (
                      <TouchableOpacity
                        style={[styles.deleteBtn, { position: 'absolute', right: 12, top: 12 }]}
                        accessibilityRole="button"
                        accessibilityLabel={`Xóa ví ${wallet.name}`}
                        onPress={(e) => {
                          e.stopPropagation();
                          handleDelete(wallet.id, wallet.name);
                        }}
                      >
                        <AppIcon name="trash-outline" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    ) : null}
                  </Card>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: colors.background,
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
    fontSize: 18,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 12,
  },
  promoCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 8,
  },
  promoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  promoTitle: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  promoText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  promoBtn: {
    backgroundColor: colors.primary,
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    marginTop: 4,
  },
  promoBtnText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textWhite,
  },
  addCard: {
    padding: 16,
    gap: 12,
  },
  addTitle: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  label: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textPrimary,
    backgroundColor: colors.inputBg,
    minWidth: 0,
    width: '100%',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  typeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  typeChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  typeChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  typeChipText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  typeChipTextActive: {
    color: colors.primary,
    fontFamily: Typography.fontFamily.semibold,
  },
  addActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  cancelAction: {
    padding: 10,
    borderRadius: 8,
  },
  cancelActionText: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  saveAction: {
    padding: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  saveActionText: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textWhite,
  },
  walletCard: {
    padding: 16,
    gap: 16,
  },
  walletHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  walletName: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  tag: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tagText: {
    fontSize: 10,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  walletType: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    marginTop: 2,
  },
  deleteBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.dangerLight,
  },
  balanceContainer: {
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: 12,
    gap: 4,
  },
  balanceLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  balanceValue: {
    fontSize: 22,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  emptyCard: {
    alignItems: 'center',
    padding: 40,
    gap: 8,
  },
  emptyText: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  emptySubtext: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
