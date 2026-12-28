/**
 * TrọCare Mobile — Global Monthly Operating Cost Lock Gate
 * Mirrors web-admin's MonthlyCostGate: when the owner explicitly enables
 * `monthly_cost_reminder_enabled` + `monthly_cost_lock_enabled` and the current month
 * is past `reminderDay` without being completed, prompts to enter utility + fixed monthly
 * costs (Internet, Rác, Công an...) and unlocks upon submission.
 * Safe default: disabled (`enabled=false, lockEnabled=false`) for existing users.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { useAppToast } from '@/components/ui/ToastProvider';
import { subscribeAppResume } from '@/lib/appLifecycle';
import {
  evaluateMonthlyCostStatus,
  type FixedMonthlyCostItem,
  MONTHLY_COST_KEYS,
  type MonthlyCostStatus,
  parseMonthlyCostConfig,
} from '@/lib/monthlyCosts';
import {
  type BoardingHouse,
  createTransaction,
  formatMoney,
  loadBoardingHouses,
  loadSettingsMap,
  loadWallets,
  recordUtilityBill,
  saveOwnerSettings,
  todayInVietnam,
  type Wallet,
} from '@/lib/rentalOps';
import { formatCurrencyInput, parseCurrencyVnd, parseDecimalNumber } from '@/lib/numberInput';

type FixedEntryRow = FixedMonthlyCostItem & { checked: boolean; inputAmount: string };
type ExtraCostRow = { id: string; label: string; amount: string };

export default function MonthlyCostGate() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const pathname = usePathname();
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();

  const [status, setStatus] = useState<MonthlyCostStatus | null>(null);
  const [dismissedForConfig, setDismissedForConfig] = useState(false);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [facilities, setFacilities] = useState<BoardingHouse[]>([]);
  const [selectedWalletId, setSelectedWalletId] = useState('');
  const [selectedFacilityId, setSelectedFacilityId] = useState('');

  // Form inputs
  const [elecAmount, setElecAmount] = useState('');
  const [elecUsage, setElecUsage] = useState('');
  const [waterAmount, setWaterAmount] = useState('');
  const [waterUsage, setWaterUsage] = useState('');
  const [fixedRows, setFixedRows] = useState<FixedEntryRow[]>([]);
  const [extraRows, setExtraRows] = useState<ExtraCostRow[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const checkGate = useCallback(async () => {
    try {
      const settingsMap = await loadSettingsMap({ silentError: true, forceRefresh: true });
      const config = parseMonthlyCostConfig(settingsMap);
      const evalStatus = evaluateMonthlyCostStatus(config);
      setStatus(evalStatus);

      if (evalStatus.isLocked) {
        setDismissedForConfig(false);
        const [walletList, facilityList] = await Promise.all([
          loadWallets({ silentError: true }).catch(() => []),
          loadBoardingHouses({ silentError: true }).catch(() => []),
        ]);
        setWallets(walletList);
        setFacilities(facilityList);
        const defaultWallet = walletList.find((w) => w.type === 'rental') || walletList[0];
        setSelectedWalletId((prev) => prev || defaultWallet?.id || '');
        setFixedRows(
          config.fixedItems
            .filter((item) => item.enabled)
            .map((item) => ({
              ...item,
              checked: true,
              inputAmount: item.amount > 0 ? formatCurrencyInput(item.amount) : '',
            })),
        );
      }
    } catch {
      // Never block app usage on a background settings read failure
    }
  }, []);

  useEffect(() => {
    void checkGate();
    return subscribeAppResume(({ awayMs }) => {
      if (awayMs >= 5000) {
        void checkGate();
      }
    });
  }, [checkGate]);

  // Re-check whenever returning from /monthly-costs
  useEffect(() => {
    if (!pathname.includes('monthly-costs')) {
      void checkGate();
    }
  }, [pathname, checkGate]);

  const shouldShow =
    Boolean(status?.isLocked) &&
    !dismissedForConfig &&
    !pathname.includes('monthly-costs');

  if (!shouldShow || !status) return null;

  const totalPreview =
    parseCurrencyVnd(elecAmount) +
    parseCurrencyVnd(waterAmount) +
    fixedRows
      .filter((r) => r.checked)
      .reduce((sum, r) => sum + parseCurrencyVnd(r.inputAmount), 0) +
    extraRows.reduce((sum, r) => sum + parseCurrencyVnd(r.amount), 0);

  const addExtraRow = () => {
    setExtraRows((prev) => [
      ...prev,
      { id: `extra-${Date.now()}-${prev.length}`, label: '', amount: '' },
    ]);
  };

  const handleSubmit = async () => {
    if (totalPreview > 0 && !selectedWalletId) {
      showError('Vui lòng chọn ví chi tiền trước khi lưu.', 'Thiếu ví thanh toán');
      return;
    }

    try {
      setSubmitting(true);
      const today = todayInVietnam();
      const selectedFacility = facilities.find((f) => f.id === selectedFacilityId);
      const tasks: Promise<any>[] = [];

      const elecVal = parseCurrencyVnd(elecAmount);
      if (elecVal > 0 && selectedWalletId) {
        tasks.push(
          recordUtilityBill({
            utility: 'electricity',
            month: status.month,
            year: status.year,
            amount: elecVal,
            usage: elecUsage.trim() ? parseDecimalNumber(elecUsage, 0) : null,
            facilityId: selectedFacilityId || null,
            facilityName: selectedFacility?.name,
            walletId: selectedWalletId,
            date: today,
          }),
        );
      }

      const waterVal = parseCurrencyVnd(waterAmount);
      if (waterVal > 0 && selectedWalletId) {
        tasks.push(
          recordUtilityBill({
            utility: 'water',
            month: status.month,
            year: status.year,
            amount: waterVal,
            usage: waterUsage.trim() ? parseDecimalNumber(waterUsage, 0) : null,
            facilityId: selectedFacilityId || null,
            facilityName: selectedFacility?.name,
            walletId: selectedWalletId,
            date: today,
          }),
        );
      }

      for (const row of fixedRows) {
        if (!row.checked) continue;
        const amt = parseCurrencyVnd(row.inputAmount);
        if (amt <= 0 || !selectedWalletId) continue;
        tasks.push(
          createTransaction({
            type: 'expense',
            amount: amt,
            description: `${row.name} kỳ ${status.periodLabel}${selectedFacility ? ` – ${selectedFacility.name}` : ''}`,
            walletId: selectedWalletId,
            date: today,
            metadata: {
              costKind: row.kind,
              costLabel: row.name,
              isFixed: true,
              periodKey: status.periodKey,
              month: status.month,
              year: status.year,
              facilityId: selectedFacilityId || null,
            },
          }),
        );
      }

      for (const row of extraRows) {
        const amt = parseCurrencyVnd(row.amount);
        if (amt <= 0 || !row.label.trim() || !selectedWalletId) continue;
        tasks.push(
          createTransaction({
            type: 'expense',
            amount: amt,
            description: `${row.label.trim()} kỳ ${status.periodLabel}${selectedFacility ? ` – ${selectedFacility.name}` : ''}`,
            walletId: selectedWalletId,
            date: today,
            metadata: {
              costKind: 'other',
              costLabel: row.label.trim(),
              isFixed: false,
              periodKey: status.periodKey,
              month: status.month,
              year: status.year,
              facilityId: selectedFacilityId || null,
            },
          }),
        );
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }

      const nextCompleted = Array.from(
        new Set([...status.config.completedPeriods, status.periodKey]),
      );
      await saveOwnerSettings([
        {
          key: MONTHLY_COST_KEYS.completedPeriods,
          value: JSON.stringify(nextCompleted),
          type: 'string',
          category: 'operations',
        },
      ]);

      setStatus((prev) =>
        prev ? { ...prev, isCompleted: true, isDue: false, isLocked: false } : null,
      );
      showSuccess(
        tasks.length > 0
          ? `Đã ghi nhận ${tasks.length} khoản chi (${formatMoney(totalPreview)}) và chốt kỳ ${status.periodLabel}.`
          : `Đã đánh dấu hoàn tất chốt chi phí kỳ ${status.periodLabel}.`,
        'Hoàn tất chốt chi phí tháng',
      );
    } catch (e: any) {
      showError(e?.message || 'Chưa thể ghi nhận chi phí vận hành tháng.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={shouldShow} animationType="slide" transparent={false} onRequestClose={() => {}}>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <View style={styles.headerBadge}>
            <AppIcon name="alert-circle" size={16} color={colors.warningDark} />
            <Text style={styles.headerBadgeText}>
              Chốt chi phí kỳ {status.periodLabel}
              {status.daysOverdue > 0 ? ` · Quá hạn ${status.daysOverdue} ngày` : ''}
            </Text>
          </View>
          <Text style={styles.title}>Nhập chi phí vận hành tháng này</Text>
          <Text style={styles.subtitle}>
            Ghi nhận tiền điện nước đầu vào và các chi phí định kỳ để báo cáo lợi nhuận chính xác.
          </Text>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Wallet selector */}
          {wallets.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Ví chi tiền</Text>
              <View style={styles.chipWrap}>
                {wallets.map((w) => {
                  const active = selectedWalletId === w.id;
                  return (
                    <TouchableOpacity
                      key={w.id}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setSelectedWalletId(w.id)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {w.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* Optional Facility selector */}
          {facilities.length > 1 && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Áp dụng cho cơ sở</Text>
              <View style={styles.chipWrap}>
                <TouchableOpacity
                  style={[styles.chip, !selectedFacilityId && styles.chipActive]}
                  onPress={() => setSelectedFacilityId('')}
                >
                  <Text style={[styles.chipText, !selectedFacilityId && styles.chipTextActive]}>
                    Chung toàn hệ thống
                  </Text>
                </TouchableOpacity>
                {facilities.map((f) => {
                  const active = selectedFacilityId === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setSelectedFacilityId(f.id)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {f.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* Utilities */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>1. Hóa đơn điện nước đầu vào</Text>
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Tiền điện trả EVN (₫)"
                  keyboardType="numeric"
                  value={elecAmount}
                  onChangeText={(v) => setElecAmount(formatCurrencyInput(v))}
                  placeholder="0"
                />
              </View>
              <View style={{ width: 105 }}>
                <Input
                  label="Số kWh"
                  keyboardType="decimal-pad"
                  value={elecUsage}
                  onChangeText={setElecUsage}
                  placeholder="Tuỳ chọn"
                />
              </View>
            </View>
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Tiền nước đầu vào (₫)"
                  keyboardType="numeric"
                  value={waterAmount}
                  onChangeText={(v) => setWaterAmount(formatCurrencyInput(v))}
                  placeholder="0"
                />
              </View>
              <View style={{ width: 105 }}>
                <Input
                  label="Số m³"
                  keyboardType="decimal-pad"
                  value={waterUsage}
                  onChangeText={setWaterUsage}
                  placeholder="Tuỳ chọn"
                />
              </View>
            </View>
          </View>

          {/* Fixed monthly costs */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>2. Chi phí định kỳ đã cấu hình</Text>
            {fixedRows.length === 0 ? (
              <Text style={styles.emptyText}>Chưa cấu hình khoản cố định nào (Internet, Rác, Công an...).</Text>
            ) : (
              fixedRows.map((row) => (
                <View key={row.id} style={styles.fixedRow}>
                  <TouchableOpacity
                    style={styles.fixedToggle}
                    onPress={() =>
                      setFixedRows((prev) =>
                        prev.map((item) =>
                          item.id === row.id ? { ...item, checked: !item.checked } : item,
                        ),
                      )
                    }
                  >
                    <AppIcon                      name={row.checked ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={row.checked ? colors.primary : colors.textMuted}
                    />
                    <Text style={styles.fixedName} numberOfLines={1}>
                      {row.name}
                    </Text>
                  </TouchableOpacity>
                  <TextInput
                    style={[styles.fixedAmountInput, !row.checked && { opacity: 0.45 }]}
                    editable={row.checked}
                    keyboardType="numeric"
                    value={row.inputAmount}
                    onChangeText={(v) =>
                      setFixedRows((prev) =>
                        prev.map((item) =>
                          item.id === row.id
                            ? { ...item, inputAmount: formatCurrencyInput(v) }
                            : item,
                        ),
                      )
                    }
                    placeholder="0"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
              ))
            )}
          </View>

          {/* Extra one-off costs */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>3. Chi phí phát sinh khác</Text>
              <TouchableOpacity style={styles.addRowBtn} onPress={addExtraRow}>
                <AppIcon name="add" size={16} color={colors.primary} />
                <Text style={styles.addRowText}>Thêm khoản</Text>
              </TouchableOpacity>
            </View>
            {extraRows.map((row) => (
              <View key={row.id} style={styles.extraRow}>
                <TextInput
                  style={[styles.extraInput, { flex: 1.2 }]}
                  placeholder="Tên khoản chi (VD: Công an, sửa bơm)"
                  placeholderTextColor={colors.textMuted}
                  value={row.label}
                  onChangeText={(v) =>
                    setExtraRows((prev) =>
                      prev.map((item) => (item.id === row.id ? { ...item, label: v } : item)),
                    )
                  }
                />
                <TextInput
                  style={[styles.extraInput, { flex: 0.8, textAlign: 'right' }]}
                  placeholder="Số tiền"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={row.amount}
                  onChangeText={(v) =>
                    setExtraRows((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, amount: formatCurrencyInput(v) } : item,
                      ),
                    )
                  }
                />
                <TouchableOpacity
                  style={styles.removeBtn}
                  onPress={() => setExtraRows((prev) => prev.filter((item) => item.id !== row.id))}
                >
                  <AppIcon name="trash-outline" size={16} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Tổng chi phí ghi nhận</Text>
            <Text style={styles.totalValue}>{formatMoney(totalPreview)}</Text>
          </View>
          <Button
            title={submitting ? 'Đang ghi nhận...' : `Chốt chi phí kỳ ${status.periodLabel}`}
            variant="primary"
            onPress={handleSubmit}
            loading={submitting}
            fullWidth
          />
          <TouchableOpacity
            style={styles.configLinkBtn}
            onPress={() => {
              setDismissedForConfig(true);
              router.push('/monthly-costs' as any);
            }}
          >
            <Text style={styles.configLinkText}>Mở cài đặt nhắc chốt chi phí</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: {
    paddingTop: 54,
    paddingHorizontal: 18,
    paddingBottom: 14,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 6,
  },
  headerBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.warningLight,
  },
  headerBadgeText: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.warningDark,
  },
  title: {
    fontSize: 20,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 28, gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    justifyContent: 'center',
  },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  chipText: { fontSize: 12.5, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  chipTextActive: { color: colors.primary },
  twoCol: { flexDirection: 'row', gap: 10 },
  emptyText: { fontSize: 12.5, color: colors.textMuted },
  fixedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  fixedToggle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38 },
  fixedName: { flex: 1, fontSize: 13.5, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  fixedAmountInput: {
    width: 118,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 10,
    textAlign: 'right',
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    minHeight: 34,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
  },
  addRowText: { fontSize: 12, fontFamily: Typography.fontFamily.bold, color: colors.primary },
  extraRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  extraInput: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 10,
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
  },
  removeBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    padding: 16,
    paddingBottom: 28,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 10,
  },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  totalLabel: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  totalValue: {
    fontSize: 17,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  configLinkBtn: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  configLinkText: {
    fontSize: 12.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
  },
});
