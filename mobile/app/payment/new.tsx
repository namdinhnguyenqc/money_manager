/**
 * TrọCare Mobile — Record Payment Screen
 * Payment form: amount, wallet selection, method, date, note.
 * Uses collect-payment endpoint matching web-admin's recordPayment flow.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import StickyActionFooter from '@/components/ui/StickyActionFooter';
import { useAppToast } from '@/components/ui/ToastProvider';
import { CardSkeleton } from '@/components/ui/Skeleton';
import DataErrorState from '@/components/ui/DataErrorState';
import { apiGet } from '@/lib/api';
import { formatMoney, getDisplayInvoiceStatus, isInvoiceUnpaid, recordPayment } from '@/lib/rentalOps';
import { formatCurrencyInput, parseCurrencyVnd } from '@/lib/numberInput';
import { isoToDisplayVN, parseFlexibleDateToIso, todayIso, yesterdayIso } from '@/lib/dateInput';

const PAYMENT_METHODS = ['Tiền mặt', 'Chuyển khoản', 'Ví điện tử'];

export default function NewPaymentScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { invoice_id } = useLocalSearchParams<{ invoice_id: string }>();
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();
  const [invoice, setInvoice] = useState<any>(null);
  const [wallets, setWallets] = useState<any[]>([]);
  const [outstandingInvoices, setOutstandingInvoices] = useState<any[]>([]);
  const [amount, setAmount] = useState('');
  const [walletId, setWalletId] = useState('');
  const [method, setMethod] = useState('Tiền mặt');
  const [date, setDate] = useState(isoToDisplayVN(todayIso()));
  const [collector, setCollector] = useState('Chủ trọ');
  const [transactionCode, setTransactionCode] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [allPaidEmpty, setAllPaidEmpty] = useState(false);

  useEffect(() => {
    setDataLoading(true);
    setLoadError('');
    setAllPaidEmpty(false);
    Promise.all([
      invoice_id ? apiGet<any>(`/invoices/${invoice_id}`) : apiGet<any>('/invoices'),
      apiGet<any>('/wallets'),
    ]).then(([invRes, walRes]) => {
      const wals = walRes?.data ?? [];
      setWallets(wals);
      if (wals.length > 0) setWalletId(wals[0].id);

      if (invoice_id) {
        const inv = invRes?.data ?? invRes;
        if (inv) {
          const outstanding = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
          if (!isInvoiceUnpaid(inv)) {
            setInvoice(null);
            setAllPaidEmpty(true);
          } else {
            setInvoice(inv);
            setAmount(formatCurrencyInput(outstanding));
          }
        } else {
          setLoadError('Không tìm thấy hóa đơn cần thu tiền.');
        }
      } else {
        const allInvoices = invRes?.data ?? [];
        // Prioritize OVERDUE invoices first, then oldest billing period first (FIFO)
        const unpaid = allInvoices
          .filter((i: any) => isInvoiceUnpaid(i))
          .sort((a: any, b: any) => {
            const aOverdue = getDisplayInvoiceStatus(a) === 'overdue' ? 0 : 1;
            const bOverdue = getDisplayInvoiceStatus(b) === 'overdue' ? 0 : 1;
            if (aOverdue !== bOverdue) return aOverdue - bOverdue;
            return Number(a.year) * 12 + Number(a.month) - (Number(b.year) * 12 + Number(b.month));
          });
        setOutstandingInvoices(unpaid);
        if (unpaid.length === 0) {
          setAllPaidEmpty(true);
        } else {
          const first = unpaid[0];
          const outstanding = Math.max(0, Number(first.total_amount || 0) - Number(first.paid_amount || 0));
          setInvoice(first);
          setAmount(formatCurrencyInput(outstanding));
        }
      }
    }).catch((error: any) => {
      setLoadError(error?.message || 'Không tải được thông tin thu tiền.');
    }).finally(() => setDataLoading(false));
  }, [invoice_id]);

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
    const activeInvoiceId = invoice_id || invoice?.id;
    if (!activeInvoiceId) {
      showError('Vui lòng chọn hóa đơn cần thu tiền.', 'Thiếu thông tin');
      return;
    }
    const parsedAmount = parseCurrencyVnd(amount);
  const currentRemaining = invoice
    ? Math.max(0, Number(invoice.total_amount || 0) - Number(invoice.paid_amount || 0))
    : 0;
  const otherUnpaidSameRoom = useMemo(() => {
    if (!invoice || outstandingInvoices.length <= 1) return 0;
    return outstandingInvoices.filter(
      (i) => String(i.room_id) === String(invoice.room_id) && String(i.id) !== String(invoice.id),
    ).length;
  }, [invoice, outstandingInvoices]);
  const quickAmountChips = useMemo(() => {
    if (currentRemaining <= 0) return [];
    const list: Array<{ label: string; value: number }> = [
      { label: 'Trả đủ', value: currentRemaining },
    ];
    const half = Math.round(currentRemaining / 2 / 1000) * 1000;
    if (half > 0 && half < currentRemaining) list.push({ label: '50%', value: half });
    if (currentRemaining > 1_000_000) list.push({ label: '1 triệu', value: 1_000_000 });
    if (currentRemaining > 2_000_000) list.push({ label: '2 triệu', value: 2_000_000 });
    return list;
  }, [currentRemaining]);
    if (!parsedAmount || parsedAmount <= 0) {
      showError('Vui lòng nhập số tiền hợp lệ.', 'Thông tin không hợp lệ');
      return;
    }
    if (!walletId) {
      showError('Vui lòng chọn ví thanh toán.', 'Thiếu thông tin');
      return;
    }
    if (!invoice) {
      showError('Không tải được hóa đơn cần thu tiền.', 'Chưa thể thu tiền');
      return;
    }
    const isoDate = parseFlexibleDateToIso(date);
    if (!isoDate) {
      showError('Ngày thu tiền cần theo định dạng DD/MM/YYYY (VD: 24/12/2026).', 'Ngày thu không hợp lệ');
      return;
    }

    setLoading(true);
    try {
      await recordPayment(invoice, {
        amount: parsedAmount,
        walletId,
        date: isoDate,
        method,
        collector: collector.trim(),
        note: [
          method !== 'Tiền mặt' && transactionCode.trim() ? `Mã GD: ${transactionCode.trim()}` : '',
          note.trim(),
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
      });
      showSuccess('Thanh toán đã được ghi nhận.');
      router.replace(`/invoice/${activeInvoiceId}`);
    } catch (e: any) {
      showError(e?.message || 'Không thể ghi nhận thanh toán.', 'Thu tiền chưa thành công');
    } finally {
      setLoading(false);
    }
  };

  const parsedAmount = parseCurrencyVnd(amount);
  const currentRemaining = invoice
    ? Math.max(0, Number(invoice.total_amount || 0) - Number(invoice.paid_amount || 0))
    : 0;
  const otherUnpaidSameRoom = useMemo(() => {
    if (!invoice || outstandingInvoices.length <= 1) return 0;
    return outstandingInvoices.filter(
      (i) => String(i.room_id) === String(invoice.room_id) && String(i.id) !== String(invoice.id),
    ).length;
  }, [invoice, outstandingInvoices]);
  const quickAmountChips = useMemo(() => {
    if (currentRemaining <= 0) return [];
    const list: Array<{ label: string; value: number }> = [
      { label: 'Trả đủ', value: currentRemaining },
    ];
    const half = Math.round(currentRemaining / 2 / 1000) * 1000;
    if (half > 0 && half < currentRemaining) list.push({ label: '50%', value: half });
    if (currentRemaining > 1_000_000) list.push({ label: '1 triệu', value: 1_000_000 });
    if (currentRemaining > 2_000_000) list.push({ label: '2 triệu', value: 2_000_000 });
    return list;
  }, [currentRemaining]);

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Thu tiền', headerBackTitle: 'Quay lại' }} />
      <View style={styles.container}>
        {dataLoading ? (
          <View style={styles.stateBox} accessibilityLabel="Đang chuẩn bị phiếu thu tiền">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </View>
        ) : allPaidEmpty ? (
          <EmptyState
            icon="checkmark-circle-outline"
            title="Tất cả hóa đơn đã thu đủ!"
            description={
              invoice_id
                ? 'Hóa đơn này đã được thanh toán xong hoặc đã gộp sang kỳ sau.'
                : 'Không còn hóa đơn nào đang chờ thu tiền trong hệ thống.'
            }
            actionLabel="Xem danh sách hóa đơn"
            onAction={() => router.replace('/(tabs)/invoices')}
          />
        ) : loadError ? (
          <DataErrorState title="Không thể thu tiền" message={loadError} onRetry={() => router.replace(`/payment/new?invoice_id=${invoice_id || ''}`)} />
        ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {/* Outstanding Invoice Selector (General Collection Mode) */}
          {!invoice_id && outstandingInvoices.length > 0 && (
            <View style={{ marginBottom: 20 }}>
              <Text style={styles.fieldLabel}>Chọn hóa đơn cần thu tiền</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.invoicePickerScroll}>
                {outstandingInvoices.map((inv) => {
                  const isSelected = invoice?.id === inv.id;
                  const isOverdue = getDisplayInvoiceStatus(inv) === 'overdue';
                  const total = Number(inv.total_amount || 0);
                  const paid = Number(inv.paid_amount || 0);
                  const balance = total - paid;
                  return (
                    <TouchableOpacity
                      key={inv.id}
                      style={[
                        styles.invoicePickerChip,
                        isOverdue && !isSelected && { borderColor: colors.dangerBorder },
                        isSelected && styles.invoicePickerChipActive,
                      ]}
                      onPress={() => {
                        setInvoice(inv);
                        setAmount(formatCurrencyInput(Math.max(0, balance)));
                      }}
                      activeOpacity={0.8}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <Text style={[styles.invoicePickerRoom, isSelected && styles.invoicePickerRoomActive]}>
                          {inv.room_name || 'Phòng'}
                        </Text>
                        {isOverdue ? (
                          <View style={{ backgroundColor: colors.dangerLight, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                            <Text style={{ fontSize: 10, fontFamily: Typography.fontFamily.bold, color: colors.danger }}>
                              Quá hạn
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.invoicePickerMeta, isSelected && styles.invoicePickerMetaActive]}>
                        T{inv.month}/{inv.year} · {inv.tenant_name}
                      </Text>
                      <Text style={[styles.invoicePickerBalance, isSelected && styles.invoicePickerBalanceActive]}>
                        Còn nợ: {formatMoney(balance)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {invoice && (
            <Card style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>{invoice.room_name || 'Phòng'}</Text>
              <Text style={styles.summaryMeta}>T{invoice.month}/{invoice.year} · {invoice.tenant_name}</Text>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Tổng tiền:</Text>
                <Text style={styles.summaryValue}>{formatMoney(invoice.total_amount)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Đã thu:</Text>
                <Text style={[styles.summaryValue, { color: colors.successDark }]}>{formatMoney(invoice.paid_amount)}</Text>
              </View>
              <View style={[styles.summaryRow, styles.outstandingRow]}>
                <Text style={styles.outstandingLabel}>Còn lại:</Text>
                <Text style={styles.outstandingValue}>
                  {formatMoney(Number(invoice.total_amount || 0) - Number(invoice.paid_amount || 0))}
                </Text>
              </View>
            </Card>
          )}

          {otherUnpaidSameRoom > 0 ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                backgroundColor: colors.warningLight,
                borderWidth: 1,
                borderColor: colors.warningBorder,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 9,
                marginBottom: 14,
              }}
            >
              <AppIcon name="information-circle-outline" size={16} color={colors.warningDark} />
              <Text style={{ flex: 1, fontSize: 12.5, fontFamily: Typography.fontFamily.medium, color: colors.warningDark }}>
                Phòng {invoice?.room_name} còn {otherUnpaidSameRoom} hóa đơn khác chưa thu (đang ưu tiên kỳ cũ nhất trước).
              </Text>
            </View>
          ) : null}

          <Input
            label="Số tiền thu (₫)"
            value={amount}
            onChangeText={(v) => setAmount(formatCurrencyInput(v))}
            keyboardType="numeric"
            placeholder="VD: 1.000.000"
            required
            clearable
            inputStyle={Typography.tabularNums}
            icon={<AppIcon name="cash-outline" size={18} color={colors.textMuted} />}
          />

          {quickAmountChips.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -6, marginBottom: 16 }}>
              {quickAmountChips.map((chip) => {
                const active = parsedAmount === chip.value;
                return (
                  <TouchableOpacity
                    key={chip.label}
                    onPress={() => setAmount(formatCurrencyInput(chip.value))}
                    activeOpacity={0.76}
                    accessibilityRole="button"
                    style={{
                      height: 34,
                      paddingHorizontal: 12,
                      borderRadius: 10,
                      borderWidth: active ? 1.5 : 1,
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.primarySoft : colors.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontFamily: Typography.fontFamily.semibold,
                        color: active ? colors.primaryDark : colors.textSecondary,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {chip.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          {/* Wallet selector (Unified chip grammar) */}
          <Text style={styles.fieldLabel}>Ví thanh toán</Text>
          <View style={styles.walletGrid}>
            {wallets.map((w: any) => {
              const active = walletId === w.id;
              return (
                <TouchableOpacity
                  key={w.id}
                  style={[styles.methodChip, active && styles.methodChipActive]}
                  onPress={() => setWalletId(w.id)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <AppIcon                    name="wallet-outline"
                    size={15}
                    color={active ? colors.primary : colors.textMuted}
                  />
                  <Text style={[styles.methodText, active && styles.methodTextActive]} numberOfLines={1}>
                    {w.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Phương thức</Text>
          <View style={styles.methodRow}>
            {PAYMENT_METHODS.map((item) => (
              <TouchableOpacity
                key={item}
                style={[styles.methodColChip, method === item && styles.methodChipActive]}
                onPress={() => setMethod(item)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: method === item }}
              >
                <AppIcon                  name={item === 'Chuyển khoản' ? 'card-outline' : item === 'Ví điện tử' ? 'phone-portrait-outline' : 'cash-outline'}
                  size={15}
                  color={method === item ? colors.primary : colors.textMuted}
                />
                <Text
                  style={[styles.methodText, method === item && styles.methodTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {item}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={[styles.fieldLabel, { marginBottom: 0 }]}>Ngày thu tiền *</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <TouchableOpacity
                onPress={() => setDate(isoToDisplayVN(todayIso()))}
                style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.primarySoft }}
              >
                <Text style={{ fontSize: 11.5, fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark }}>
                  Hôm nay
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setDate(isoToDisplayVN(yesterdayIso()))}
                style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.surfaceMuted }}
              >
                <Text style={{ fontSize: 11.5, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary }}>
                  Hôm qua
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          <Input
            value={date}
            onChangeText={setDate}
            placeholder="DD/MM/YYYY (VD: 24/12/2026)"
            icon={<AppIcon name="calendar-outline" size={18} color={colors.textMuted} />}
          />

          <Input
            label="Người thu"
            value={collector}
            onChangeText={setCollector}
            placeholder="Tên người thu tiền"
            required
            icon={<AppIcon name="person-outline" size={18} color={colors.textMuted} />}
          />

          {method !== 'Tiền mặt' ? (
            <Input
              label="Mã giao dịch chuyển khoản (tùy chọn)"
              value={transactionCode}
              onChangeText={setTransactionCode}
              placeholder="VD: FT2612098123"
              icon={<AppIcon name="receipt-outline" size={18} color={colors.textMuted} />}
            />
          ) : null}

          <Input
            label="Ghi chú"
            value={note}
            onChangeText={setNote}
            placeholder="Ghi chú thêm..."
            multiline
          />

        </ScrollView>
        <StickyActionFooter style={styles.stickyFooterRow}>
          <View style={styles.footerSummary}>
            <Text style={styles.footerLabel}>{invoice?.room_name || 'Số tiền thu'}</Text>
            <Text style={[styles.footerAmount, { color: colors.success }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
              {formatMoney(parsedAmount)}
            </Text>
          </View>
          <Button
            title="Xác nhận thu"
            onPress={handleSubmit}
            variant="primary"
            size="md"
            loading={loading}
            disabled={!invoice || parsedAmount <= 0 || !walletId}
            icon={<AppIcon name="checkmark-circle-outline" size={18} color={colors.textWhite} />}
            style={styles.footerButton}
          />
        </StickyActionFooter>
        </KeyboardAvoidingView>
        )}
      </View>
    </>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  stickyFooterRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerSummary: { flex: 1, minWidth: 0 },
  footerLabel: { fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  footerAmount: { marginTop: 2, fontSize: 19, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  footerButton: { minWidth: 168, paddingHorizontal: 14 },
  invoicePickerScroll: {
    flexDirection: 'row',
    gap: 8,
  },
  invoicePickerChip: {
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    width: 170,
    marginRight: 8,
    gap: 4,
  },
  invoicePickerChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  invoicePickerRoom: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
  },
  invoicePickerRoomActive: {
    color: colors.primary,
  },
  invoicePickerMeta: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  invoicePickerMetaActive: {
    color: colors.primary,
    opacity: 0.8,
  },
  invoicePickerBalance: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: colors.danger,
    marginTop: 2,
  },
  invoicePickerBalanceActive: {
    color: colors.primary,
  },
  stateBox: { flex: 1, padding: 16, gap: 14 },
  stateTitle: { fontSize: 17, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  stateText: { fontSize: 14, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, textAlign: 'center', lineHeight: 20 },
  scroll: { padding: 16, paddingBottom: 36 },
  summaryCard: { padding: 16, marginBottom: 16 },
  summaryTitle: { fontSize: 16, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, letterSpacing: -0.3 },
  summaryMeta: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, marginTop: 2, marginBottom: 12 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  summaryLabel: { fontSize: 14, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary },
  summaryValue: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  outstandingRow: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 8, paddingTop: 10 },
  outstandingLabel: { fontSize: 15, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  outstandingValue: { fontSize: 18, fontFamily: Typography.fontFamily.bold, color: colors.danger, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  fieldLabel: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary, marginBottom: 8 },
  walletGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  methodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  methodColChip: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 42,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  methodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  methodChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  methodText: { fontSize: 12.5, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  methodTextActive: { color: colors.primaryDark, fontFamily: Typography.fontFamily.semibold },
});
