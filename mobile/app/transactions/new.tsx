/**
 * TrọCare Mobile — Record Transaction Screen (Thu Chi)
 * Form fields:
 * - Segmented Type Selector: Thu nhập (Income) / Chi phí (Expense)
 * - Amount input with currency label
 * - Description input
 * - Dynamic Category picker (shows only categories matching active type)
 * - Wallet picker
 * - Transaction Date picker
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import DropdownPicker from '@/components/ui/DropdownPicker';
import StickyActionFooter from '@/components/ui/StickyActionFooter';
import { useAppToast } from '@/components/ui/ToastProvider';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { apiGet } from '@/lib/api';
import {
  BoardingHouse,
  loadBoardingHouses,
  loadWallets,
  createTransaction,
  formatMoney,
} from '@/lib/rentalOps';
import { isoToDisplayVN, parseFlexibleDateToIso, todayIso } from '@/lib/dateInput';

export default function NewTransactionScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string }>();
  const { showToast, showError } = useAppToast();

  // Loading States
  const [dataLoading, setDataLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Dropdowns / Catalogs
  const [wallets, setWallets] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [houses, setHouses] = useState<BoardingHouse[]>([]);

  // Form Inputs (Default to expense since rent income flows through Invoices)
  const initialType: 'income' | 'expense' = params.type === 'income' ? 'income' : 'expense';
  const [type, setType] = useState<'income' | 'expense'>(initialType);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [walletId, setWalletId] = useState('');
  const [facilityId, setFacilityId] = useState('all');
  const [categoryId, setCategoryId] = useState<string>('');
  const [date, setDate] = useState(isoToDisplayVN(todayIso()));

  useEffect(() => {
    function init() {
      setLoadError('');
      Promise.all([
        loadWallets(),
        apiGet<any>('/categories'),
        loadBoardingHouses({ silentError: true }).catch(() => []),
      ])
        .then(([wRes, cRes, bhList]) => {
          setWallets(wRes);
          if (wRes.length > 0) setWalletId(wRes[0].id);
          const cats = cRes?.data ?? [];
          setCategories(cats);
          setHouses(bhList);
          const matchingCats = cats.filter((c: any) => c.type === initialType);
          if (matchingCats.length > 0) setCategoryId(matchingCats[0].id);
        })
        .catch((error: any) => setLoadError(error?.message || 'Chưa tải được ví hoặc danh mục. Vui lòng kéo xuống để thử lại.'))
        .finally(() => setDataLoading(false));
    }
    init();
  }, [initialType]);

  // Update category when transaction type toggles
  const handleTypeChange = (newType: 'income' | 'expense') => {
    setType(newType);
    const matchingCats = categories.filter((c: any) => c.type === newType);
    if (matchingCats.length > 0) {
      setCategoryId(matchingCats[0].id);
    } else {
      setCategoryId('');
    }
  };

  const parseIsoDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const parts = value.split('-');
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1; // 0-indexed
    const d = parseInt(parts[2], 10);
    const date = new Date(y, m, d);
    if (Number.isNaN(date.getTime())) return null;
    return date.getFullYear() === y && date.getMonth() === m && date.getDate() === d ? date : null;
  };

  const handleSubmit = async () => {
    if (!amount || Number(amount) <= 0) {
      showError('Vui lòng nhập số tiền hợp lệ lớn hơn 0.', 'Thông tin không hợp lệ');
      return;
    }
    if (!description.trim()) {
      showError('Vui lòng nhập mô tả / lý do thu chi.', 'Thiếu thông tin');
      return;
    }
    if (!walletId) {
      showError('Vui lòng chọn ví thực hiện giao dịch.', 'Thiếu thông tin');
      return;
    }
    const isoDate = parseFlexibleDateToIso(date);
    if (!isoDate) {
      showError('Ngày giao dịch cần theo định dạng DD/MM/YYYY (VD: 24/12/2026).', 'Ngày không hợp lệ');
      return;
    }

    try {
      setSubmitting(true);
      await createTransaction({
        type,
        amount: Number(amount),
        description: description.trim(),
        walletId,
        categoryId: categoryId || null,
        date: isoDate,
        ...(facilityId !== 'all' ? { metadata: { facilityId } } : {}),
      });

      showToast('Ghi nhận giao dịch thành công!', 'success');
      setTimeout(() => {
        router.replace('/transactions');
      }, 1000);
    } catch (e: any) {
      showError(e?.message || 'Không thể tạo giao dịch.', 'Tạo giao dịch chưa thành công');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredCategories = categories.filter((c: any) => c.type === type);
  const selectedWallet = wallets.find((wallet) => wallet.id === walletId);
  const amountDisplay = amount ? Number(amount).toLocaleString('vi-VN') : '';
  const quickAmounts = [50000, 100000, 500000, 1000000, 2000000];

  const updateAmount = (value: string) => {
    const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    setAmount(digits);
  };

  const adjustDate = (days: number) => {
    const iso = parseFlexibleDateToIso(date) || todayIso();
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d + days);
    const nextIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    setDate(isoToDisplayVN(nextIso));
  };

  const resetToday = () => setDate(isoToDisplayVN(todayIso()));

  const categoryIcon = (name?: string): AppIconName => {
    const value = String(name || '').toLowerCase();
    if (value.includes('nước') || value.includes('nuoc') || value.includes('water')) return 'water-outline';
    if (value.includes('điện') || value.includes('dien') || value.includes('electric')) return 'flash-outline';
    if (value.includes('wifi') || value.includes('internet') || value.includes('mạng')) return 'wifi-outline';
    if (value.includes('rác') || value.includes('vệ sinh')) return 'trash-outline';
    if (value.includes('sửa') || value.includes('bảo trì')) return 'construct-outline';
    if (value.includes('dịch vụ')) return 'receipt-outline';
    if (value.includes('lương')) return 'people-outline';
    if (value.includes('thuê') || value.includes('phòng')) return 'home-outline';
    return type === 'expense' ? 'cart-outline' : 'cash-outline';
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: type === 'expense' ? 'Tạo phiếu chi' : 'Tạo phiếu thu', headerBackTitle: 'Quay lại' }} />
      <View style={styles.container}>
        {dataLoading ? (
          <View style={styles.stateBox} accessibilityLabel="Đang chuẩn bị phiếu thu chi">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </View>
        ) : (
          <KeyboardAvoidingView style={styles.form} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
              {loadError ? (
                <View style={styles.errorBanner}>
                  <AppIcon name="cloud-offline-outline" size={20} color={colors.warningDark} />
                  <Text style={styles.errorBannerText}>{loadError}</Text>
                </View>
              ) : null}
              <View style={styles.typeSegment}>
                <TransactionTypeButton styles={styles} colors={colors} active={type === 'income'} icon="arrow-down-outline" label="Phiếu thu" onPress={() => handleTypeChange('income')} />
                <TransactionTypeButton styles={styles} colors={colors} active={type === 'expense'} icon="arrow-up-outline" label="Phiếu chi" danger onPress={() => handleTypeChange('expense')} />
              </View>

              <View style={[styles.amountPanel, type === 'expense' && styles.amountPanelExpense]}>
                <Text style={[styles.amountLabel, type === 'expense' && styles.amountLabelExpense]}>
                  {type === 'expense' ? 'SỐ TIỀN CHI' : 'SỐ TIỀN THU'}
                </Text>
                <View style={styles.amountInputRow}>
                  <TextInput
                    value={amountDisplay}
                    onChangeText={updateAmount}
                    keyboardType="number-pad"
                    placeholder="0"
                    placeholderTextColor={colors.textMuted}
                    style={styles.amountInput}
                    maxLength={18}
                    autoFocus={Platform.OS !== 'web'}
                    accessibilityLabel={type === 'expense' ? 'Số tiền chi' : 'Số tiền thu'}
                  />
                  {amount ? (
                    <TouchableOpacity
                      onPress={() => setAmount('')}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Xóa số tiền"
                      style={{ marginRight: 4 }}
                    >
                      <AppIcon name="close-circle" size={20} color={colors.textMuted} />
                    </TouchableOpacity>
                  ) : null}
                  <Text style={styles.currency}>₫</Text>
                </View>
                <View style={styles.quickAmountRow}>
                  {quickAmounts.map((value) => (
                    <TouchableOpacity
                      key={value}
                      style={styles.quickAmount}
                      onPress={() => setAmount(String((Number(amount) || 0) + value))}
                      activeOpacity={0.72}
                    >
                      <Text style={styles.quickAmountText}>+{value >= 1000000 ? `${value / 1000000}tr` : `${value / 1000}k`}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Nội dung giao dịch</Text>
                <Text style={styles.requiredHint}>Bắt buộc</Text>
              </View>
              <View style={styles.textField}>
                <AppIcon name="create-outline" size={19} color={colors.textSecondary} />
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  placeholder={type === 'expense' ? 'Ví dụ: Sửa máy bơm, mua vật tư…' : 'Ví dụ: Thu tiền phòng tháng này…'}
                  placeholderTextColor={colors.textMuted}
                  style={styles.textInput}
                  returnKeyType="done"
                />
              </View>

              {filteredCategories.length > 0 ? (
                <View style={styles.pickerSection}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Danh mục</Text>
                    <TouchableOpacity onPress={() => router.push('/transactions/categories')} style={styles.manageButton} activeOpacity={0.72}>
                      <Text style={styles.manageText}>Quản lý</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {filteredCategories.map((cat) => {
                      const selected = categoryId === cat.id;
                      return (
                        <TouchableOpacity
                          key={cat.id}
                          style={[
                            styles.categoryItem,
                            { width: '23%', flexGrow: 1, maxWidth: '24%', minHeight: 74, paddingHorizontal: 4, paddingVertical: 8 },
                            selected && styles.categoryItemActive,
                          ]}
                          onPress={() => setCategoryId(cat.id)}
                          activeOpacity={0.72}
                        >
                          <View style={[styles.categoryIcon, selected && styles.categoryIconActive]}>
                            <AppIcon name={categoryIcon(cat.name)} size={19} color={selected ? colors.primary : colors.textSecondary} />
                          </View>
                          <Text style={[styles.categoryLabel, selected && styles.categoryLabelActive]} numberOfLines={2}>
                            {cat.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ) : (
                <View style={styles.categoryEmpty}>
                  <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Danh mục</Text><TouchableOpacity onPress={() => router.push('/transactions/categories')} style={styles.manageButton}><Text style={styles.manageText}>+ Thêm danh mục</Text></TouchableOpacity></View>
                  <Text style={styles.categoryEmptyText}>Chưa có danh mục {type === 'income' ? 'thu' : 'chi'}. Thêm một danh mục để theo dõi giao dịch rõ ràng hơn.</Text>
                </View>
              )}

              <View style={styles.detailsPanel}>
                <Text style={styles.sectionTitle}>Chi tiết phiếu</Text>
                <View style={styles.detailRow}>
                  <View style={styles.detailIcon}><AppIcon name="wallet-outline" size={19} color={colors.primary} /></View>
                  <View style={styles.detailCopy}>
                    <Text style={styles.detailLabel}>Nguồn tiền</Text>
                    <Text style={styles.detailValue} numberOfLines={1}>{selectedWallet ? `${selectedWallet.name} · ${formatMoney(selectedWallet.balance)}` : 'Chọn ví giao dịch'}</Text>
                  </View>
                </View>
                {wallets.length > 1 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
                    {wallets.map((wallet) => (
                      <TouchableOpacity key={wallet.id} style={[styles.walletChip, walletId === wallet.id && styles.walletChipActive]} onPress={() => setWalletId(wallet.id)}>
                        <Text style={[styles.walletChipText, walletId === wallet.id && styles.walletChipTextActive]}>{wallet.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
                {houses.length > 1 ? (
                  <>
                    <View style={styles.divider} />
                    <View style={styles.facilityRow}>
                      <Text style={styles.detailLabel}>Gắn cơ sở (tùy chọn)</Text>
                      <DropdownPicker
                        title="Chọn cơ sở"
                        icon="business-outline"
                        value={facilityId}
                        defaultValue="all"
                        onChange={setFacilityId}
                        options={[
                          { value: 'all', label: 'Không gắn cơ sở riêng' },
                          ...houses.map((h) => ({ value: h.id, label: h.name })),
                        ]}
                      />
                    </View>
                  </>
                ) : null}
                <View style={styles.divider} />
                <View style={styles.detailRow}>
                  <View style={styles.detailIcon}><AppIcon name="calendar-outline" size={19} color={colors.primary} /></View>
                  <View style={styles.detailCopy}>
                    <View style={styles.dateLabelRow}>
                      <Text style={styles.detailLabel}>Ngày ghi nhận</Text>
                      <TouchableOpacity onPress={resetToday} hitSlop={8} accessibilityLabel="Đặt ngày hôm nay">
                        <Text style={styles.todayText}>Hôm nay</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.dateControl}>
                      <TouchableOpacity style={styles.dateStep} onPress={() => adjustDate(-1)} accessibilityLabel="Lùi một ngày"><AppIcon name="chevron-back" size={18} color={colors.primary} /></TouchableOpacity>
                      <TextInput value={date} onChangeText={setDate} style={styles.dateInput} placeholder="DD/MM/YYYY" placeholderTextColor={colors.textMuted} keyboardType="numbers-and-punctuation" maxLength={10} accessibilityLabel="Ngày giao dịch định dạng ngày tháng năm" />
                      <TouchableOpacity style={styles.dateStep} onPress={() => adjustDate(1)} accessibilityLabel="Tới một ngày"><AppIcon name="chevron-forward" size={18} color={colors.primary} /></TouchableOpacity>
                    </View>
                  </View>
                </View>
              </View>
            </ScrollView>

            <StickyActionFooter>
              <TouchableOpacity style={[styles.submitButton, submitting && styles.submitDisabled]} onPress={handleSubmit} disabled={submitting} activeOpacity={0.82}>
                {submitting ? <ActivityIndicator color={colors.textWhite} /> : (
                  <>
                    <AppIcon name="checkmark-circle-outline" size={20} color={colors.textWhite} />
                    <Text style={styles.submitText}>{type === 'expense' ? 'Xác nhận chi tiền' : 'Xác nhận thu tiền'}</Text>
                  </>
                )}
              </TouchableOpacity>
            </StickyActionFooter>
          </KeyboardAvoidingView>
        )}
      </View>
    </>
  );
}

function TransactionTypeButton({ styles, colors, active, icon, label, danger, onPress }: { styles: ReturnType<typeof createStyles>; colors: ThemePalette; active: boolean; icon: AppIconName; label: string; danger?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[styles.segmentBtn, active && styles.segmentBtnActive]} onPress={onPress} activeOpacity={0.72} accessibilityState={{ selected: active }}>
      <View style={[styles.segmentIcon, active && (danger ? styles.segmentIconExpense : styles.segmentIconIncome)]}>
        <AppIcon name={icon} size={17} color={active ? (danger ? colors.danger : colors.successDark) : colors.textMuted} />
      </View>
      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  stateBox: { flex: 1, padding: 16, gap: 14 },
  stateTitle: { fontSize: 17, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  stateText: { fontSize: 14, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, textAlign: 'center', lineHeight: 20 },
  errorBanner: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.warningLight, borderWidth: 1, borderColor: colors.warningBorder },
  errorBannerText: { flex: 1, fontSize: 12, lineHeight: 17, fontFamily: Typography.fontFamily.medium, color: colors.warningDark },
  form: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 32, gap: 16 },
  typeSegment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    padding: 4,
    borderRadius: 12,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 48,
    paddingVertical: 8,
    borderRadius: 8,
  },
  segmentBtnActive: { backgroundColor: colors.surface },
  segmentIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentIconIncome: { backgroundColor: colors.successLight },
  segmentIconExpense: { backgroundColor: colors.dangerLight },
  segmentText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  segmentTextActive: {
    color: colors.textPrimary,
    fontFamily: Typography.fontFamily.bold,
  },
  amountPanel: { overflow: 'hidden', borderRadius: 16, padding: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primarySoftBorder },
  amountPanelExpense: { borderColor: colors.dangerBorder },
  amountLabel: { fontSize: 10.5, lineHeight: 14, fontFamily: Typography.fontFamily.bold, color: colors.primary, letterSpacing: 0.6 },
  amountLabelExpense: { color: colors.danger },
  amountInputRow: { flexDirection: 'row', alignItems: 'center', marginTop: 5 },
  amountInput: {
    flex: 1,
    minWidth: 0,
    padding: 0,
    fontSize: 34,
    lineHeight: 43,
    fontFamily: Typography.fontFamily.extrabold,
    color: colors.textPrimary,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  currency: { marginLeft: 7, fontSize: 24, fontFamily: Typography.fontFamily.bold, color: colors.textSecondary },
  quickAmountRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  quickAmount: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.surfaceMuted },
  quickAmountText: { fontSize: 11.5, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  sectionHeader: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 15, lineHeight: 21, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  requiredHint: { fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  textField: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  textInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 12,
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textPrimary,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  pickerSection: { gap: 10 },
  categoryEmpty: { gap: 8, padding: 14, borderRadius: 12, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  categoryEmptyText: { fontSize: 13, lineHeight: 19, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary },
  manageButton: { minHeight: 40, justifyContent: 'center', paddingLeft: 14 },
  manageText: { fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.primary },
  categoryScroll: { gap: 8, paddingRight: 16 },
  categoryItem: { width: 88, alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 12 },
  categoryItemActive: { backgroundColor: colors.primarySoft },
  categoryIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  categoryIconActive: { borderColor: colors.primarySoftBorder },
  categoryLabel: { width: '100%', fontSize: 11, lineHeight: 14, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary, textAlign: 'center' },
  categoryLabelActive: { color: colors.primary, fontFamily: Typography.fontFamily.semibold },
  detailsPanel: { overflow: 'hidden', borderRadius: 16, paddingTop: 16, paddingHorizontal: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  facilityRow: { paddingVertical: 12, gap: 8 },
  detailRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12 },
  detailIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  detailCopy: { flex: 1, minWidth: 0 },
  detailLabel: { fontSize: 11, lineHeight: 15, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  detailValue: { marginTop: 3, fontSize: 13, lineHeight: 18, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 50, backgroundColor: colors.border },
  dateLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  todayText: { fontSize: 11, fontFamily: Typography.fontFamily.semibold, color: colors.primary },
  dateControl: { flexDirection: 'row', alignItems: 'center', marginTop: 3, marginLeft: -8 },
  dateStep: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.primarySoft },
  dateInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  walletScroll: { gap: 8, paddingLeft: 50, paddingRight: 16, paddingBottom: 12 },
  walletChip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.surfaceMuted },
  walletChipActive: { backgroundColor: colors.primarySoft },
  walletChipText: { fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  walletChipTextActive: { color: colors.primary, fontFamily: Typography.fontFamily.semibold },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, paddingBottom: Platform.OS === 'ios' ? 10 : 18, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  submitButton: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, backgroundColor: colors.primary },
  submitDisabled: { opacity: 0.55 },
  submitText: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textWhite },
});
