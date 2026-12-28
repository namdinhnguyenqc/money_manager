/**
 * TrọCare Mobile — Chi phí định kỳ & Chốt chi phí vận hành tháng
 * Mirrors web-admin Settings (?tab=monthly-costs) & MonthlyCostGate:
 * - Configure reminder toggle, due day (1..28), and hard-lock toggle
 * - Configure fixed monthly costs (Internet 350k, Rác 120k, Công an 400k, + custom items)
 * - Record current month's electricity + water + fixed costs in 1 tap (odd VND numbers supported)
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import DropdownPicker from '@/components/ui/DropdownPicker';
import DataErrorState from '@/components/ui/DataErrorState';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { useAppToast } from '@/components/ui/ToastProvider';
import {
  FixedMonthlyCostItem,
  MONTHLY_COST_KEYS,
  MonthlyCostConfig,
  evaluateMonthlyCostStatus,
  parseMonthlyCostConfig,
} from '@/lib/monthlyCosts';
import {
  BoardingHouse,
  Wallet,
  createTransaction,
  formatMoney,
  loadBoardingHouses,
  loadSettingsMap,
  loadWallets,
  recordUtilityBill,
  saveOwnerSettings,
} from '@/lib/rentalOps';
import { formatCurrencyInput, parseCurrencyVnd, parseDecimalNumber } from '@/lib/numberInput';

export default function MonthlyCostsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [submittingMonth, setSubmittingMonth] = useState(false);

  const [config, setConfig] = useState<MonthlyCostConfig>(() => parseMonthlyCostConfig({}));
  const [reminderDayText, setReminderDayText] = useState('5');
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [walletId, setWalletId] = useState('');
  const [houses, setHouses] = useState<BoardingHouse[]>([]);
  const [facilityId, setFacilityId] = useState('all');
  const [selectedFixedIds, setSelectedFixedIds] = useState<string[]>([]);

  // Quick monthly submission inputs
  const [elecAmountText, setElecAmountText] = useState('');
  const [elecUsageText, setElecUsageText] = useState('');
  const [waterAmountText, setWaterAmountText] = useState('');
  const [waterUsageText, setWaterUsageText] = useState('');

  const loadData = useCallback(async (forceRefresh = false) => {
    setLoadError('');
    try {
      const [settingsMap, walletList, houseList] = await Promise.all([
        loadSettingsMap({ forceRefresh }),
        loadWallets({ forceRefresh }),
        loadBoardingHouses({ forceRefresh, silentError: true }).catch(() => []),
      ]);
      const parsed = parseMonthlyCostConfig(settingsMap);
      const evalStatus = evaluateMonthlyCostStatus(parsed);
      setConfig(parsed);
      setReminderDayText(String(parsed.reminderDay));
      setWallets(walletList);
      setHouses(houseList);
      // Prevent accidental double-charging fixed monthly costs when period is already settled
      setSelectedFixedIds(
        evalStatus.isCompleted
          ? []
          : parsed.fixedItems.filter((i) => i.enabled && i.amount > 0).map((i) => i.id),
      );
      if (walletList.length > 0) {
        setWalletId((prev) => prev || walletList[0].id);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Không tải được cấu hình chi phí tháng.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData(true);
    }, [loadData]),
  );

  const status = evaluateMonthlyCostStatus(config);
  const enabledFixedItems = config.fixedItems.filter((i) => i.enabled && i.name.trim() && i.amount > 0);
  const selectedFixedItems = enabledFixedItems.filter((i) => selectedFixedIds.includes(i.id));
  const selectedFixedTotal = selectedFixedItems.reduce(
    (sum, i) => sum + Math.max(0, Number(i.amount) || 0),
    0,
  );
  const enabledFixedTotal = enabledFixedItems.reduce(
    (sum, i) => sum + Math.max(0, Number(i.amount) || 0),
    0,
  );

  const toggleSelectedFixed = (id: string) => {
    setSelectedFixedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const updateFixedItem = (id: string, patch: Partial<FixedMonthlyCostItem>) => {
    setConfig((prev) => ({
      ...prev,
      fixedItems: prev.fixedItems.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    }));
  };

  const addFixedItem = () => {
    setConfig((prev) => ({
      ...prev,
      fixedItems: [
        ...prev.fixedItems,
        {
          id: `fixed-${Date.now()}`,
          name: '',
          kind: 'other',
          amount: 0,
          enabled: true,
        },
      ],
    }));
  };

  const removeFixedItem = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      fixedItems: prev.fixedItems.filter((item) => item.id !== id),
    }));
  };

  const handleSaveConfig = async () => {
    const day = Math.min(28, Math.max(1, Math.round(Number(reminderDayText) || 5)));
    const cleanedFixed = config.fixedItems
      .map((item) => ({ ...item, name: item.name.trim(), amount: Math.max(0, Number(item.amount) || 0) }))
      .filter((item) => item.name.length > 0);

    setSavingConfig(true);
    try {
      await saveOwnerSettings([
        {
          key: MONTHLY_COST_KEYS.enabled,
          value: config.enabled,
          type: 'boolean',
          category: 'monthly_costs',
        },
        {
          key: MONTHLY_COST_KEYS.reminderDay,
          value: day,
          type: 'number',
          category: 'monthly_costs',
        },
        {
          key: MONTHLY_COST_KEYS.lockEnabled,
          value: config.lockEnabled,
          type: 'boolean',
          category: 'monthly_costs',
        },
        {
          key: MONTHLY_COST_KEYS.fixedItems,
          value: JSON.stringify(cleanedFixed),
          type: 'string',
          category: 'monthly_costs',
        },
      ]);
      setConfig((prev) => ({ ...prev, reminderDay: day, fixedItems: cleanedFixed }));
      setReminderDayText(String(day));
      showSuccess('Đã lưu cấu hình nhắc nhở & chi phí cố định hàng tháng.');
    } catch (err: any) {
      showError(err?.message || 'Không lưu được cấu hình.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSubmitCurrentMonth = async () => {
    if (!walletId) {
      showError('Vui lòng chọn ví chi trả trước khi chốt chi phí.');
      return;
    }
    const elecAmount = parseCurrencyVnd(elecAmountText);
    const waterAmount = parseCurrencyVnd(waterAmountText);
    const activeFixed = selectedFixedItems;
    const today = new Date().toISOString().slice(0, 10);
    const matchedHouse = houses.find((h) => h.id === facilityId);

    if (elecAmount <= 0 && waterAmount <= 0 && activeFixed.length === 0) {
      showError('Vui lòng nhập điện/nước hoặc tick chọn ít nhất 1 khoản cố định cần ghi.');
      return;
    }

    setSubmittingMonth(true);
    try {
      if (elecAmount > 0) {
        await recordUtilityBill({
          utility: 'electricity',
          month: status.month,
          year: status.year,
          amount: elecAmount,
          usage: elecUsageText.trim() ? parseDecimalNumber(elecUsageText, 0) : null,
          facilityId: facilityId === 'all' ? null : facilityId,
          facilityName: matchedHouse?.name,
          walletId,
          date: today,
        });
      }
      if (waterAmount > 0) {
        await recordUtilityBill({
          utility: 'water',
          month: status.month,
          year: status.year,
          amount: waterAmount,
          usage: waterUsageText.trim() ? parseDecimalNumber(waterUsageText, 0) : null,
          facilityId: facilityId === 'all' ? null : facilityId,
          facilityName: matchedHouse?.name,
          walletId,
          date: today,
        });
      }
      for (const item of activeFixed) {
        await createTransaction({
          type: 'expense',
          amount: item.amount,
          description: `${item.name} tháng ${status.month}/${status.year}${matchedHouse ? ` · ${matchedHouse.name}` : ''}`,
          walletId,
          date: today,
          metadata: {
            costKind: item.kind,
            costLabel: item.name,
            isFixed: true,
            facilityId: facilityId === 'all' ? null : facilityId,
            month: status.month,
            year: status.year,
          },
        });
      }

      const nextPeriods = Array.from(new Set([...config.completedPeriods, status.periodKey]));
      await saveOwnerSettings([
        {
          key: MONTHLY_COST_KEYS.completedPeriods,
          value: JSON.stringify(nextPeriods),
          type: 'string',
          category: 'monthly_costs',
        },
      ]);
      setConfig((prev) => ({ ...prev, completedPeriods: nextPeriods }));
      setSelectedFixedIds([]);
      setElecAmountText('');
      setElecUsageText('');
      setWaterAmountText('');
      setWaterUsageText('');
      showSuccess(`Đã ghi nhận chi phí vận hành ${status.periodLabel} vào sổ quỹ.`);
    } catch (err: any) {
      showError(err?.message || 'Không chốt được chi phí tháng.');
    } finally {
      setSubmittingMonth(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Chi phí định kỳ tháng' }} />
      {loading ? (
        <View style={styles.loadingWrap}>
          <CardSkeleton />
          <CardSkeleton />
        </View>
      ) : loadError ? (
        <DataErrorState
          title="Chưa tải được cấu hình chi phí"
          message={loadError}
          onRetry={() => loadData(true)}
        />
      ) : (
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadData(true);
              }}
              tintColor={colors.primary}
            />
          }
        >
          {/* Current Month Quick Entry */}
          <Card style={styles.sectionCard}>
            <View style={styles.statusHeader}>
              <View style={styles.flex}>
                <Text style={styles.sectionTitle}>Chốt chi phí kỳ {status.periodLabel}</Text>
                <Text style={styles.subtitle}>
                  {status.isCompleted
                    ? `Kỳ ${status.periodLabel} đã được ghi nhận vào sổ quỹ.`
                    : `Ghi 1 lần cả tiền điện, nước & ${config.fixedItems.filter((i) => i.enabled).length} khoản cố định (${formatMoney(enabledFixedTotal)}).`}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  status.isCompleted ? styles.statusDone : styles.statusPending,
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: status.isCompleted ? colors.successDark : colors.warningDark },
                  ]}
                >
                  {status.isCompleted ? 'Đã chốt' : 'Chưa chốt'}
                </Text>
              </View>
            </View>

            <View style={styles.row2}>
              <View style={styles.flex}>
                <Input
                  label="Tiền điện trả EVN (₫)"
                  keyboardType="numeric"
                  clearable
                  value={elecAmountText}
                  onChangeText={(v) => setElecAmountText(formatCurrencyInput(v))}
                  placeholder="VD: 4.235.600"
                />
              </View>
              <View style={styles.smallCol}>
                <Input
                  label="Số kWh"
                  keyboardType="decimal-pad"
                  value={elecUsageText}
                  onChangeText={setElecUsageText}
                  placeholder="Tùy chọn"
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={styles.flex}>
                <Input
                  label="Tiền nước nhà nước (₫)"
                  keyboardType="numeric"
                  clearable
                  value={waterAmountText}
                  onChangeText={(v) => setWaterAmountText(formatCurrencyInput(v))}
                  placeholder="VD: 950.500"
                />
              </View>
              <View style={styles.smallCol}>
                <Input
                  label="Số m³"
                  keyboardType="decimal-pad"
                  value={waterUsageText}
                  onChangeText={setWaterUsageText}
                  placeholder="Tùy chọn"
                />
              </View>
            </View>

            {wallets.length > 0 ? (
              <View style={styles.walletBlock}>
                <Text style={styles.fieldLabel}>Ví ghi nhận chi phí</Text>
                <View style={styles.walletWrap}>
                  {wallets.map((w) => {
                    const active = String(w.id) === String(walletId);
                    return (
                      <Pressable
                        key={w.id}
                        onPress={() => setWalletId(w.id)}
                        style={[styles.walletChip, active && styles.walletChipActive]}
                      >
                        <Text style={[styles.walletChipText, active && styles.walletChipTextActive]}>
                          {w.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {houses.length > 1 ? (
              <View style={styles.walletBlock}>
                <Text style={styles.fieldLabel}>Áp dụng cho cơ sở</Text>
                <DropdownPicker
                  title="Chọn cơ sở ghi chi phí"
                  icon="business-outline"
                  value={facilityId}
                  defaultValue="all"
                  onChange={setFacilityId}
                  options={[
                    { value: 'all', label: 'Chung tất cả cơ sở' },
                    ...houses.map((h) => ({ value: h.id, label: h.name })),
                  ]}
                />
              </View>
            ) : null}

            {enabledFixedItems.length > 0 ? (
              <View style={styles.walletBlock}>
                <Text style={styles.fieldLabel}>
                  {status.isCompleted
                    ? 'Khoản cố định (bỏ chọn sẵn để tránh ghi trùng)'
                    : 'Khoản cố định ghi kèm đợt này'}
                </Text>
                <View style={styles.fixedChecklist}>
                  {enabledFixedItems.map((item) => {
                    const checked = selectedFixedIds.includes(item.id);
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => toggleSelectedFixed(item.id)}
                        style={[styles.checkRow, checked && styles.checkRowActive]}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked }}
                      >
                        <AppIcon                          name={checked ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={checked ? colors.primary : colors.textMuted}
                        />
                        <Text style={styles.checkLabel} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.checkAmount}>{formatMoney(item.amount)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View style={styles.totalBar}>
              <Text style={styles.totalLabel}>Tổng chi ghi đợt này</Text>
              <Text style={styles.totalValue}>
                {formatMoney(
                  parseCurrencyVnd(elecAmountText) +
                    parseCurrencyVnd(waterAmountText) +
                    selectedFixedTotal,
                )}
              </Text>
            </View>

            <Button
              title={status.isCompleted ? `Ghi bổ sung cho ${status.periodLabel}` : `Chốt chi phí ${status.periodLabel}`}
              variant="primary"
              size="md"
              fullWidth
              loading={submittingMonth}
              disabled={
                parseCurrencyVnd(elecAmountText) +
                  parseCurrencyVnd(waterAmountText) +
                  selectedFixedTotal <=
                0
              }
              onPress={handleSubmitCurrentMonth}
              icon={<AppIcon name="checkmark-circle-outline" size={18} color={colors.textWhite} />}
            />
          </Card>

          {/* Fixed Monthly Recurring Costs Config */}
          <Card style={styles.sectionCard}>
            <View style={styles.statusHeader}>
              <View style={styles.flex}>
                <Text style={styles.sectionTitle}>Các khoản chi cố định hàng tháng</Text>
                <Text style={styles.subtitle}>
                  Tự động điền sẵn mỗi tháng (Internet, Rác, Phí công an / tạm trú...). Hỗ trợ mọi số lẻ.
                </Text>
              </View>
              <Button
                title="Thêm"
                variant="soft-primary"
                size="xs"
                onPress={addFixedItem}
                icon={<AppIcon name="add" size={15} color={colors.primaryDark} />}
              />
            </View>

            {config.fixedItems.map((item) => (
              <View key={item.id} style={styles.fixedItemCard}>
                <View style={styles.fixedItemHeader}>
                  <Switch
                    value={item.enabled}
                    onValueChange={(v) => updateFixedItem(item.id, { enabled: v })}
                    trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    thumbColor="#FFFFFF"
                    {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                  />
                  <Text style={styles.fixedToggleLabel}>
                    {item.enabled ? 'Đang áp dụng' : 'Tạm tắt'}
                  </Text>
                  <Pressable
                    onPress={() => removeFixedItem(item.id)}
                    hitSlop={8}
                    style={styles.removeBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Xóa khoản ${item.name || 'chi cố định'}`}
                  >
                    <AppIcon name="trash-outline" size={18} color={colors.danger} />
                  </Pressable>
                </View>

                <Input
                  label="Tên khoản chi"
                  value={item.name}
                  onChangeText={(v) => updateFixedItem(item.id, { name: v })}
                  placeholder="Ví dụ: Phí công an / tạm trú"
                  containerStyle={{ marginBottom: 10 }}
                />
                <Input
                  label="Số tiền cố định / tháng (₫)"
                  keyboardType="numeric"
                  value={item.amount > 0 ? formatCurrencyInput(item.amount) : ''}
                  onChangeText={(v) => updateFixedItem(item.id, { amount: parseCurrencyVnd(v) })}
                  placeholder="400.000"
                  containerStyle={{ marginBottom: 0 }}
                />
              </View>
            ))}

            {/* Reminder Settings */}
            <View style={styles.divider} />
            <Text style={styles.sectionTitle}>Lịch nhắc chốt chi phí tháng</Text>
            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <Text style={styles.switchTitle}>Bật nhắc nhập chi phí hàng tháng</Text>
                <Text style={styles.switchDesc}>
                  Hiển thị nhắc nhở trên Trang chủ từ ngày đã chọn nếu tháng này chưa chốt.
                </Text>
              </View>
              <Switch
                value={config.enabled}
                onValueChange={(v) => setConfig((prev) => ({ ...prev, enabled: v }))}
                trackColor={{ false: colors.borderStrong, true: colors.primary }}
                thumbColor="#FFFFFF"
                {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
              />
            </View>

            {config.enabled ? (
              <>
                <Input
                  label="Ngày bắt đầu nhắc mỗi tháng (1–28)"
                  keyboardType="numeric"
                  value={reminderDayText}
                  onChangeText={setReminderDayText}
                />
                <View style={styles.switchRow}>
                  <View style={styles.flex}>
                    <Text style={styles.switchTitle}>Nhắc mạnh đầu tháng trước khi tạo hóa đơn</Text>
                    <Text style={styles.switchDesc}>
                      Tự đồng bộ giữa điện thoại và máy tính.
                    </Text>
                  </View>
                  <Switch
                    value={config.lockEnabled}
                    onValueChange={(v) => setConfig((prev) => ({ ...prev, lockEnabled: v }))}
                    trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    thumbColor="#FFFFFF"
                    {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                  />
                </View>
              </>
            ) : null}

            <Button
              title="Lưu cấu hình chi phí định kỳ"
              variant="soft-primary"
              size="md"
              fullWidth
              loading={savingConfig}
              onPress={handleSaveConfig}
            />
          </Card>
        </ScrollView>
      )}
    </>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  loadingWrap: { flex: 1, backgroundColor: colors.background, padding: 16, gap: 12 },
  sectionCard: { gap: 12 },
  statusHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  sectionTitle: { fontSize: 15, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  subtitle: {
    marginTop: 3,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 9999, borderWidth: 1 },
  statusDone: { backgroundColor: colors.successLight, borderColor: colors.successBorder },
  statusPending: { backgroundColor: colors.warningLight, borderColor: colors.warningBorder },
  statusBadgeText: { fontSize: 11, fontFamily: Typography.fontFamily.semibold },
  row2: { flexDirection: 'row', gap: 10 },
  smallCol: { width: 105 },
  walletBlock: { gap: 8 },
  fieldLabel: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  walletWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  walletChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  walletChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  walletChipText: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  walletChipTextActive: { fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark },
  totalBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: 12,
    padding: 12,
  },
  fixedChecklist: { gap: 6 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
  },
  checkRowActive: {
    backgroundColor: colors.primarySoft,
  },
  checkLabel: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
  },
  checkAmount: {
    fontSize: 13.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  totalLabel: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  totalValue: {
    fontSize: 17,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  fixedItemCard: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: 12,
    padding: 12,
  },
  fixedItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  fixedToggleLabel: {
    flex: 1,
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  removeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchTitle: { fontSize: 14, fontFamily: Typography.fontFamily.medium, color: colors.textPrimary },
  switchDesc: { marginTop: 2, fontSize: 12, lineHeight: 17, color: colors.textMuted },
});
