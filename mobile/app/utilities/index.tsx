/**
 * TrọCare Mobile — Cân đối điện nước (Utilities Balance) Screen
 * Calls GET /owner/utilities?year=&facilityId= and records EVN / water utility bills
 * via recordUtilityBill (with safe odd VND + decimal comma parsing).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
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
import { HeaderPillAction } from '@/components/ui/HeaderActions';
import DataErrorState from '@/components/ui/DataErrorState';
import { CardSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { useAppToast } from '@/components/ui/ToastProvider';
import { useAppResume } from '@/lib/appLifecycle';
import {
  BoardingHouse,
  UtilityBalance,
  UtilityKind,
  Wallet,
  formatMoney,
  loadBoardingHouses,
  loadUtilityBalance,
  loadWallets,
  recordUtilityBill,
} from '@/lib/rentalOps';
import { formatCurrencyInput, parseCurrencyVnd, parseDecimalNumber } from '@/lib/numberInput';

export default function UtilitiesBalanceScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;

  const [year, setYear] = useState(currentYear);
  const [facilityId, setFacilityId] = useState<string>('all');
  const [houses, setHouses] = useState<BoardingHouse[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [balance, setBalance] = useState<UtilityBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Record Bill Modal
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billKind, setBillKind] = useState<UtilityKind>('electricity');
  const [billMonth, setBillMonth] = useState(String(currentMonth));
  const [billAmountText, setBillAmountText] = useState('');
  const [billUsageText, setBillUsageText] = useState('');
  const [billWalletId, setBillWalletId] = useState('');
  const [billNote, setBillNote] = useState('');
  const [savingBill, setSavingBill] = useState(false);

  const hasBalanceRef = useRef(false);
  const housesRef = useRef<BoardingHouse[]>([]);
  const walletsRef = useRef<Wallet[]>([]);

  const loadData = useCallback(
    async (forceRefresh = false) => {
      setLoadError('');
      if (hasBalanceRef.current) setRevalidating(true);
      try {
        const [bal, houseList, walletList] = await Promise.all([
          loadUtilityBalance(year, facilityId === 'all' ? undefined : facilityId, { forceRefresh }),
          housesRef.current.length === 0 ? loadBoardingHouses() : Promise.resolve(housesRef.current),
          walletsRef.current.length === 0 ? loadWallets() : Promise.resolve(walletsRef.current),
        ]);
        hasBalanceRef.current = true;
        setBalance(bal);
        if (houseList.length > 0 && housesRef.current.length === 0) {
          housesRef.current = houseList;
          setHouses(houseList);
        }
        if (walletList.length > 0 && walletsRef.current.length === 0) {
          walletsRef.current = walletList;
          setWallets(walletList);
          setBillWalletId((prev) => prev || walletList[0].id);
        }
      } catch (err: any) {
        setLoadError(err?.message || 'Không tải được dữ liệu cân đối điện nước.');
      } finally {
        setLoading(false);
        setRevalidating(false);
        setRefreshing(false);
      }
    },
    [year, facilityId],
  );

  useFocusEffect(
    useCallback(() => {
      void loadData(true);
    }, [loadData]),
  );

  useAppResume(
    () => {
      void loadData(true);
    },
    { minAwayMs: 5000 },
  );

  const facilityChips = useMemo(
    () => [
      { value: 'all', label: 'Tất cả cơ sở' },
      ...houses.map((h) => ({ value: h.id, label: h.name })),
    ],
    [houses],
  );

  const activeMonths = useMemo(() => {
    if (!balance?.months) return [];
    return [...balance.months]
      .filter(
        (m) =>
          m.electricity.revenue > 0 ||
          m.electricity.expense > 0 ||
          m.water.revenue > 0 ||
          m.water.expense > 0,
      )
      .sort((a, b) => Number(b.month) - Number(a.month));
  }, [balance]);

  const handleSaveBill = async () => {
    const amount = parseCurrencyVnd(billAmountText);
    const monthNum = Math.min(12, Math.max(1, Math.round(Number(billMonth) || currentMonth)));
    if (amount <= 0) {
      showError('Vui lòng nhập số tiền hóa đơn lớn hơn 0 ₫.');
      return;
    }
    if (!billWalletId) {
      showError('Vui lòng chọn ví chi trả.');
      return;
    }
    const usage = billUsageText.trim() ? parseDecimalNumber(billUsageText, 0) : null;
    const matchedHouse = houses.find((h) => h.id === facilityId);

    setSavingBill(true);
    try {
      await recordUtilityBill({
        utility: billKind,
        month: monthNum,
        year,
        amount,
        usage,
        facilityId: facilityId === 'all' ? null : facilityId,
        facilityName: matchedHouse?.name,
        walletId: billWalletId,
        date: new Date().toISOString().slice(0, 10),
        note: billNote.trim() || undefined,
      });
      showSuccess(
        `Đã ghi nhận hóa đơn ${billKind === 'electricity' ? 'tiền điện' : 'tiền nước'} T${monthNum}/${year}.`,
      );
      setBillModalOpen(false);
      setBillAmountText('');
      setBillUsageText('');
      setBillNote('');
      await loadData(true);
    } catch (err: any) {
      showError(err?.message || 'Không thể ghi nhận hóa đơn.');
    } finally {
      setSavingBill(false);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Cân đối điện nước',
          headerRight: () => (
            <HeaderPillAction
              icon="add"
              label="Ghi hóa đơn"
              onPress={() => setBillModalOpen(true)}
              accessibilityLabel="Ghi hóa đơn điện nước"
            />
          ),
        }}
      />
      <TopLoadingBar visible={revalidating && !refreshing} />

      {loading && !balance ? (
        <View style={styles.loadingWrap}>
          <CardSkeleton />
          <CardSkeleton />
        </View>
      ) : loadError && !balance ? (
        <DataErrorState
          title="Chưa tải được cân đối điện nước"
          message={loadError}
          onRetry={() => loadData(true)}
        />
      ) : (
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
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
          {/* Year Switcher + Facility Chips */}
          <View style={styles.yearRow}>
            <Pressable
              onPress={() => setYear((y) => y - 1)}
              style={styles.yearBtn}
              accessibilityRole="button"
              accessibilityLabel="Năm trước"
            >
              <AppIcon name="chevron-back" size={18} color={colors.textPrimary} />
            </Pressable>
            <Text style={styles.yearText}>Năm {year}</Text>
            <Pressable
              onPress={() => setYear((y) => y + 1)}
              style={styles.yearBtn}
              accessibilityRole="button"
              accessibilityLabel="Năm sau"
            >
              <AppIcon name="chevron-forward" size={18} color={colors.textPrimary} />
            </Pressable>
          </View>

          {houses.length > 1 ? (
            <DropdownPicker
              title="Lọc theo cơ sở"
              icon="business-outline"
              options={facilityChips}
              value={facilityId}
              defaultValue="all"
              onChange={setFacilityId}
            />
          ) : null}

          {/* Totals Summary */}
          {balance ? (
            <Card style={styles.totalsCard}>
              <View style={styles.netRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.netLabel}>Chênh lệch điện nước năm {year}</Text>
                  <Text
                    style={[
                      styles.netValue,
                      {
                        color:
                          balance.totals.profit >= 0 ? colors.successDark : colors.dangerDark,
                      },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {balance.totals.profit >= 0 ? '+' : ''}
                    {formatMoney(balance.totals.profit)}
                  </Text>
                </View>
              </View>

              <View style={styles.splitRow}>
                <View style={styles.splitBox}>
                  <View style={styles.splitHeader}>
                    <AppIcon name="flash-outline" size={15} color={colors.warningDark} />
                    <Text style={styles.splitTitle} numberOfLines={1}>
                      Điện ({Math.round(balance.totals.electricity.usage)} kWh)
                    </Text>
                  </View>
                  <View style={styles.splitMetricRow}>
                    <Text style={styles.splitLine}>Thu</Text>
                    <Text style={styles.boldNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
                      {formatMoney(balance.totals.electricity.revenue)}
                    </Text>
                  </View>
                  <View style={styles.splitMetricRow}>
                    <Text style={styles.splitLine}>Chi</Text>
                    <Text style={styles.boldNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
                      {formatMoney(balance.totals.electricity.expense)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.splitProfit,
                      {
                        color:
                          balance.totals.electricity.profit >= 0
                            ? colors.successDark
                            : colors.dangerDark,
                      },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {balance.totals.electricity.profit >= 0 ? '+' : ''}
                    {formatMoney(balance.totals.electricity.profit)}
                  </Text>
                </View>

                <View style={styles.splitBox}>
                  <View style={styles.splitHeader}>
                    <AppIcon name="water-outline" size={15} color={colors.primary} />
                    <Text style={styles.splitTitle} numberOfLines={1}>
                      Nước ({Math.round(balance.totals.water.usage)} m³)
                    </Text>
                  </View>
                  <View style={styles.splitMetricRow}>
                    <Text style={styles.splitLine}>Thu</Text>
                    <Text style={styles.boldNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
                      {formatMoney(balance.totals.water.revenue)}
                    </Text>
                  </View>
                  <View style={styles.splitMetricRow}>
                    <Text style={styles.splitLine}>Chi</Text>
                    <Text style={styles.boldNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
                      {formatMoney(balance.totals.water.expense)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.splitProfit,
                      {
                        color:
                          balance.totals.water.profit >= 0
                            ? colors.successDark
                            : colors.dangerDark,
                      },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {balance.totals.water.profit >= 0 ? '+' : ''}
                    {formatMoney(balance.totals.water.profit)}
                  </Text>
                </View>
              </View>
            </Card>
          ) : null}

          {/* Monthly Breakdown */}
          <Text style={styles.sectionTitle}>Chi tiết theo tháng</Text>
          {activeMonths.length === 0 ? (
            <Card>
              <Text style={styles.emptyText}>
                Chưa có số liệu điện nước năm {year}. Bấm “Ghi hóa đơn” để nhập tiền trả điện lực / cấp nước.
              </Text>
            </Card>
          ) : (
            activeMonths.map((m) => (
              <Card key={m.month} style={styles.monthCard}>
                <View style={styles.monthHeader}>
                  <Text style={styles.monthTitle}>Tháng {m.month}/{year}</Text>
                  <Text
                    style={[
                      styles.monthProfit,
                      { color: m.profit >= 0 ? colors.successDark : colors.dangerDark },
                    ]}
                  >
                    {m.profit >= 0 ? '+' : ''}
                    {formatMoney(m.profit)}
                  </Text>
                </View>
                <View style={styles.monthGrid}>
                  <View style={styles.monthCol}>
                    <Text style={styles.monthColLabel}>Điện</Text>
                    <Text style={styles.monthColLine}>
                      Thu {formatMoney(m.electricity.revenue)} · Chi {formatMoney(m.electricity.expense)}
                    </Text>
                  </View>
                  <View style={styles.monthCol}>
                    <Text style={styles.monthColLabel}>Nước</Text>
                    <Text style={styles.monthColLine}>
                      Thu {formatMoney(m.water.revenue)} · Chi {formatMoney(m.water.expense)}
                    </Text>
                  </View>
                </View>
              </Card>
            ))
          )}
        </ScrollView>
      )}

      {/* Record Utility Bill Modal */}
      <Modal
        visible={billModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => !savingBill && setBillModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => !savingBill && setBillModalOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Ghi hóa đơn điện / nước nhà nước</Text>

            <View style={styles.kindRow}>
              {(['electricity', 'water'] as const).map((k) => {
                const active = billKind === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => setBillKind(k)}
                    style={[styles.kindChip, active && styles.kindChipActive]}
                  >
                    <AppIcon                      name={k === 'electricity' ? 'flash-outline' : 'water-outline'}
                      size={16}
                      color={active ? colors.primaryDark : colors.textSecondary}
                    />
                    <Text style={[styles.kindText, active && styles.kindTextActive]}>
                      {k === 'electricity' ? 'Tiền điện (EVN)' : 'Tiền nước'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.row2}>
              <View style={styles.flex}>
                <Input
                  label="Tháng (1–12)"
                  keyboardType="numeric"
                  value={billMonth}
                  onChangeText={setBillMonth}
                />
              </View>
              <View style={styles.flex}>
                <Input
                  label={billKind === 'electricity' ? 'Sản lượng (kWh)' : 'Sản lượng (m³)'}
                  keyboardType="decimal-pad"
                  value={billUsageText}
                  onChangeText={setBillUsageText}
                  placeholder="Tùy chọn"
                />
              </View>
            </View>

            <Input
              label="Số tiền trả thực tế (₫)"
              required
              keyboardType="numeric"
              value={billAmountText}
              onChangeText={(v) => setBillAmountText(formatCurrencyInput(v))}
              placeholder="Ví dụ: 4.235.600"
              hint="Hỗ trợ mọi số lẻ chính xác theo hóa đơn nhà nước."
            />

            {wallets.length > 0 ? (
              <View style={styles.walletSection}>
                <Text style={styles.walletLabel}>Ví chi trả</Text>
                <View style={styles.walletWrap}>
                  {wallets.map((w) => {
                    const active = String(w.id) === String(billWalletId);
                    return (
                      <Pressable
                        key={w.id}
                        onPress={() => setBillWalletId(w.id)}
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

            <Input
              label="Ghi chú (tùy chọn)"
              value={billNote}
              onChangeText={setBillNote}
              placeholder="Ví dụ: Công tơ tổng tầng 1-3"
              containerStyle={{ marginTop: 10 }}
            />

            <View style={styles.modalActions}>
              <Button
                title="Hủy"
                variant="outline"
                size="sm"
                onPress={() => setBillModalOpen(false)}
                disabled={savingBill}
                style={styles.flex}
              />
              <Button
                title="Lưu hóa đơn"
                variant="primary"
                size="sm"
                loading={savingBill}
                onPress={handleSaveBill}
                style={styles.flex}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  loadingWrap: { flex: 1, backgroundColor: colors.background, padding: 16, gap: 12 },
  headerAddBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  yearBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  yearText: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  totalsCard: { gap: 14 },
  netRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  netLabel: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  netValue: {
    marginTop: 4,
    fontSize: 22,
    fontFamily: Typography.fontFamily.bold,
    fontVariant: ['tabular-nums'],
  },
  splitRow: { flexDirection: 'row', gap: 10 },
  splitBox: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 12,
    padding: 12,
    gap: 5,
  },
  splitHeader: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 },
  splitTitle: {
    flex: 1,
    fontSize: 12,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  splitMetricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  splitLine: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  boldNum: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  splitProfit: {
    marginTop: 4,
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: 8,
  },
  monthCard: { gap: 8 },
  monthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  monthTitle: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  monthProfit: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.bold,
    fontVariant: ['tabular-nums'],
  },
  monthGrid: { gap: 4 },
  monthCol: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  monthColLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textSecondary,
    width: 44,
  },
  monthColLine: {
    flex: 1,
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
    marginBottom: 14,
  },
  kindRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  kindChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  kindChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  kindText: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  kindTextActive: { fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark },
  row2: { flexDirection: 'row', gap: 10 },
  walletSection: { gap: 8 },
  walletLabel: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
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
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
});
