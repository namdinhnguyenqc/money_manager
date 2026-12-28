/**
 * TrọCare Mobile — Invoice Detail Screen
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, Image, TouchableOpacity, Share, Modal, Pressable } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import VietQrCard from '@/components/ui/VietQrCard';
import { LIGHT_COLORS, useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import StatusBadge from '@/components/ui/StatusBadge';
import { HeaderIconAction } from '@/components/ui/HeaderActions';
import { DetailScreenSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { ScreenReveal, runAfterTransition } from '@/components/ui/Motion';
import DataErrorState from '@/components/ui/DataErrorState';
import { apiGet, apiDelete, apiPost, peekApiCache } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import {
  addInvoiceItem,
  buildInvoiceQrUrl,
  formatDateVN,
  formatMoney,
  getDisplayInvoiceStatus,
  invoicePaymentView,
  loadInvoiceZaloHistory,
  loadTransactionsByInvoice,
  type Transaction,
} from '@/lib/rentalOps';
import { formatCurrencyInput, parseCurrencyVnd } from '@/lib/numberInput';
import { useAppToast } from '@/components/ui/ToastProvider';

const BANK_LABELS: Record<string, string> = {
  '970416': 'ACB',
  ACB: 'ACB',
  '970436': 'Vietcombank',
  VCB: 'Vietcombank',
  '970418': 'BIDV',
  BIDV: 'BIDV',
  '970422': 'MB Bank',
  MB: 'MB Bank',
  '970407': 'Techcombank',
  TCB: 'Techcombank',
  '970415': 'VietinBank',
  VTB: 'VietinBank',
  '970423': 'TPBank',
  TPB: 'TPBank',
};

const getBankLabel = (bankId?: string) => BANK_LABELS[String(bankId || '').trim()] || bankId || '';

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();
  const invoiceCardRef = useRef<View>(null);
  const initialInvoice = React.useMemo(() => {
    if (!id) return null;
    const cached = peekApiCache<any>(`/invoices/${id}`);
    return cached?.data ?? cached ?? null;
  }, [id]);
  const [invoice, setInvoice] = useState<any>(initialInvoice);
  const [bankConfig, setBankConfig] = useState<any>(() => peekApiCache<any>('/bank-config')?.data ?? null);
  const [loading, setLoading] = useState(!initialInvoice);
  const [revalidating, setRevalidating] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [sharingInvoice, setSharingInvoice] = useState(false);
  const [zaloSending, setZaloSending] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [merging, setMerging] = useState(false);
  const [payments, setPayments] = useState<Transaction[]>([]);
  const [zaloLogs, setZaloLogs] = useState<any[]>([]);
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemAmount, setNewItemAmount] = useState('');
  const [newItemNote, setNewItemNote] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  const reloadInvoice = async () => {
    const [res, txList, zLogs] = await Promise.all([
      apiGet<any>(`/invoices/${id}`, { forceRefresh: true }),
      loadTransactionsByInvoice(String(id), { forceRefresh: true, silentError: true }).catch(() => []),
      loadInvoiceZaloHistory(String(id)).catch(() => []),
    ]);
    setInvoice(res?.data ?? res);
    setPayments(txList);
    setZaloLogs(zLogs);
  };

  const hasInvoiceRef = useRef(Boolean(initialInvoice));

  const loadInvoiceDetail = React.useCallback((quiet = false) => {
    if (!id) return;
    if (hasInvoiceRef.current) setRevalidating(true);
    else if (!quiet) setLoading(true);
    setLoadError('');
    Promise.all([
      apiGet<any>(`/invoices/${id}`, { forceRefresh: true }),
      apiGet<any>('/bank-config', { silentError: true }).catch(() => null),
      loadTransactionsByInvoice(String(id), { forceRefresh: true, silentError: true }).catch(() => []),
      loadInvoiceZaloHistory(String(id)).catch(() => []),
    ])
      .then(([invoiceRes, bankRes, txList, zLogs]) => {
        const next = invoiceRes?.data ?? invoiceRes;
        hasInvoiceRef.current = Boolean(next);
        setInvoice(next);
        setBankConfig(bankRes?.data ?? null);
        setPayments(txList);
        setZaloLogs(zLogs);
      })
      .catch((error: any) => {
        if (!hasInvoiceRef.current) setLoadError(error?.message || 'Không thể tải chi tiết hóa đơn.');
      })
      .finally(() => {
        setLoading(false);
        setRevalidating(false);
      });
  }, [id]);

  useEffect(() => {
    return runAfterTransition(() => {
      loadInvoiceDetail();
    });
  }, [id]);

  useAppResume(
    () => {
      loadInvoiceDetail(true);
    },
    { minAwayMs: 3000 },
  );

  const handleDelete = () => {
    Alert.alert('Xóa hóa đơn', 'Bạn có chắc chắn muốn xóa?', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa', style: 'destructive', onPress: async () => {
        try {
          await apiDelete(`/invoices/${id}`);
          showSuccess('Hóa đơn đã được xoá.');
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/invoices');
        }
        catch (e: any) { showError(e?.message || 'Không thể xoá hóa đơn.'); }
      }},
    ]);
  };

  if (loading) return (<><Stack.Screen options={{ headerShown: true, title: 'Hóa đơn' }} /><View style={styles.container}><DetailScreenSkeleton /></View></>);

  if (!invoice) return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Hóa đơn' }} />
      <DataErrorState
        title={loadError ? 'Chưa tải được hóa đơn' : 'Không tìm thấy hóa đơn'}
        message={loadError || 'Hóa đơn có thể đã bị xóa hoặc bạn không còn quyền truy cập.'}
        onRetry={loadInvoiceDetail}
      />
    </>
  );

  const total = Number(invoice.total_amount || 0);
  const paid = Number(invoice.paid_amount || 0);
  const outstanding = Math.max(0, total - paid);
  // Part of this bill moved onto a later invoice: nothing left to collect here.
  const carriedAmount = Number(invoice.carried_forward_amount || 0);
  // Gộp hóa đơn: this bill went into a later one, or took over earlier ones.
  const mergedInto = invoice.mergedInto ?? null;
  const mergedFrom: any[] = invoice.mergedFrom ?? [];
  const payVia = invoice.paymentInvoice ?? null;
  const mergedTotal = mergedFrom.reduce((sum: number, m: any) => sum + Number(m.amount || 0), 0);
  const status = getDisplayInvoiceStatus(invoice);
  const isPaid = status === 'paid' || status === 'merged_paid';
  const isCarriedOrMerged = status === 'carried_forward' || status === 'merged' || status === 'merged_paid';

  const handleAddItem = async () => {
    const amt = parseCurrencyVnd(newItemAmount, { allowNegative: true });
    if (!newItemName.trim()) {
      showError('Vui lòng nhập tên khoản phát sinh.');
      return;
    }
    if (amt === 0) {
      showError('Số tiền phải khác 0 ₫ (nhập số âm để giảm trừ).');
      return;
    }
    setSavingItem(true);
    try {
      await addInvoiceItem(String(id), {
        name: newItemName.trim(),
        amount: amt,
        note: newItemNote.trim() || undefined,
      });
      setAddItemOpen(false);
      setNewItemName('');
      setNewItemAmount('');
      setNewItemNote('');
      await reloadInvoice();
      showSuccess('Đã thêm khoản phát sinh vào hóa đơn.');
    } catch (e: any) {
      showError(e?.message || 'Không thêm được khoản phát sinh.');
    } finally {
      setSavingItem(false);
    }
  };
  const items = invoice.items || [];
  // Account, amount and QR come from the server, the same as web and the tenant
  // app; bank config is only a fallback for older server responses.
  const pay = invoicePaymentView(invoice);
  const paymentCode = pay.content;
  const channel = invoice.payment_channel;
  const bankId = pay.bankId || bankConfig?.bank_id || '';
  const bankLabel = getBankLabel(bankId);
  const accountNo = pay.accountNo || bankConfig?.account_no || '';
  const accountName = pay.accountName || bankConfig?.account_name || '';
  const qrUrl = pay.qrUrl || pay.staticQrUrl || (invoice.payment ? '' : buildInvoiceQrUrl(invoice, { bankId, accountNo }));
  const paymentProvider = (pay.provider ?? channel?.provider) === 'sepay' ? 'SePay tự động' : 'Chuyển khoản';
  const previousDebt = Number(invoice.previous_debt || invoice.previousDebt || 0);
  const previousCredit = Number((invoice as any).previous_credit || 0);
  const currentPayable = Math.max(0, total + carriedAmount - previousDebt + previousCredit);
  const depositReturn = 0;
  const formatInvoiceLineDetail = (item: any) => {
    const nameLower = String(item?.name || '').toLowerCase();
    const rawDetail = String(item?.detail || '').trim();
    const isGeneric = !rawDetail || /theo chỉ số/i.test(rawDetail);
    const elecOld = invoice.elec_old ?? (invoice as any).elecOld;
    const elecNew = invoice.elec_new ?? (invoice as any).elecNew;
    const waterOld = invoice.water_old ?? (invoice as any).waterOld;
    const waterNew = invoice.water_new ?? (invoice as any).waterNew;

    if (isGeneric && (nameLower.includes('điện') || nameLower.includes('dien')) && elecOld != null && elecNew != null) {
      const used = Math.max(0, Number(elecNew) - Number(elecOld));
      const rate = Number(item.unit_price || item.unitPrice || 0) || (used > 0 ? Math.round(Number(item.amount || 0) / used) : 0);
      return rate > 0
        ? `${elecOld} → ${elecNew} (${used} kWh)\n× ${formatMoney(rate)}/kWh`
        : `${elecOld} → ${elecNew} (${used} kWh)`;
    }
    if (isGeneric && (nameLower.includes('nước') || nameLower.includes('nuoc')) && waterOld != null && waterNew != null) {
      const used = Math.max(0, Number(waterNew) - Number(waterOld));
      const rate = Number(item.unit_price || item.unitPrice || 0) || (used > 0 ? Math.round(Number(item.amount || 0) / used) : 0);
      return rate > 0
        ? `${waterOld} → ${waterNew} (${used} m³)\n× ${formatMoney(rate)}/m³`
        : `${waterOld} → ${waterNew} (${used} m³)`;
    }
    return rawDetail;
  };

  const invoiceRows = [
    {
      name: 'Phòng',
      detail: `Tháng ${invoice.month}/${invoice.year}`,
      amount: Number(invoice.room_fee || invoice.roomFee || 0),
    },
    ...items.map((item: any) => ({
      name: item.name || 'Khoản phí',
      detail: formatInvoiceLineDetail(item),
      amount: Number(item.amount || 0),
    })),
    // Extra rows so the table adds up to its total.
    ...(mergedFrom.length > 0
      ? [
          ...mergedFrom.map((m: any) => ({ name: 'Nợ cũ', detail: `Gộp từ HĐ T${m.month}/${m.year}`, amount: Number(m.amount || 0) })),
          ...(mergedTotal > previousDebt + 0.5 ? [{ name: 'Trừ nợ cũ', detail: 'Tiền khách trả dư trước đó', amount: previousDebt - mergedTotal }] : []),
        ]
      : previousDebt > 0 ? [{ name: 'Nợ kỳ trước', detail: 'Cộng từ hóa đơn kỳ trước', amount: previousDebt }] : []),
    ...(previousCredit > 0 ? [{ name: 'Số dư', detail: 'Tiền trả dư kỳ trước', amount: -previousCredit }] : []),
    ...(carriedAmount > 0
      ? [{ name: mergedInto ? 'Đã gộp' : 'Chuyển kỳ sau', detail: mergedInto ? `Gộp vào HĐ T${mergedInto.month}/${mergedInto.year}` : 'Cộng vào hóa đơn kỳ sau', amount: -carriedAmount }]
      : []),
  ];

  const handleMerge = () => {
    const target = invoice.mergeCandidate;
    if (!target) return;
    Alert.alert(
      'Gộp hóa đơn',
      `Gộp ${formatMoney(outstanding)} còn nợ vào hóa đơn T${target.month}/${target.year}? Khách chỉ cần quét QR của hóa đơn T${target.month}/${target.year} để trả cả hai.`,
      [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Gộp', onPress: async () => {
          setMerging(true);
          try {
            await apiPost(`/invoices/${id}/merge`, { targetInvoiceId: target.id });
            await reloadInvoice();
            showSuccess(`Đã gộp vào hóa đơn T${target.month}/${target.year}.`);
          } catch (e: any) {
            showError(e?.message || 'Không gộp được hóa đơn.');
          } finally {
            setMerging(false);
          }
        } },
      ],
    );
  };

  const handleUnmerge = () => {
    if (!mergedInto) return;
    Alert.alert('Tách hóa đơn', `${formatMoney(mergedInto.amount)} sẽ quay về thu trên hóa đơn này.`, [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Tách', style: 'destructive', onPress: async () => {
        setMerging(true);
        try {
          await apiPost(`/invoices/${id}/unmerge`, {});
          await reloadInvoice();
          showSuccess('Đã tách hóa đơn.');
        } catch (e: any) {
          showError(e?.message || 'Không tách được hóa đơn.');
        } finally {
          setMerging(false);
        }
      } },
    ]);
  };

  const sharePaymentValue = async (label: string, value: string) => {
    if (!value) return;
    try {
      await Share.share({ message: value, title: label });
    } catch {
      showError(value, label);
    }
  };

  const shareInvoiceImage = async () => {
    try {
      if (!invoiceCardRef.current) return;
      setSharingInvoice(true);
      const uri = await captureRef(invoiceCardRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });

      if (!(await Sharing.isAvailableAsync())) {
        showError('Thiết bị chưa hỗ trợ chia sẻ file ảnh.', 'Không thể chia sẻ ảnh');
        return;
      }

      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: `Hóa đơn phòng ${invoice.room_name || ''} T${invoice.month}/${invoice.year}`,
      });
    } catch {
      showError('Vui lòng thử lại sau khi hóa đơn hiển thị đầy đủ.', 'Không thể chia sẻ ảnh');
    } finally {
      setSharingInvoice(false);
    }
  };

  const sendZalo = async (reminder = false) => {
    const phone = String(invoice?.tenant_phone || '').replace(/\D/g, '').replace(/^84(?=\d{9}$)/, '0');
    if (!/^0\d{9}$/.test(phone)) {
      showError('Cập nhật SĐT Việt Nam 10 số của khách trong hợp đồng trước khi gửi Zalo.', 'Thiếu số điện thoại');
      return;
    }
    const label = reminder ? 'nhắc nợ' : 'gửi ảnh hóa đơn';
    Alert.alert(`Xác nhận ${label}`, reminder ? 'Tin nhắc không kèm ảnh hóa đơn.' : 'Hóa đơn sẽ được gửi dưới dạng ảnh PNG.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Gửi', onPress: async () => {
        reminder ? setReminding(true) : setZaloSending(true);
        try {
          // Zalo routes are mounted below /api, unlike the regular invoice API.
          const path = reminder ? `/api/invoices/${id}/send-reminder-zalo` : `/api/invoices/${id}/send-zalo`;
          const res = await apiPost<any>(path, { phoneNumber: phone });
          if (!res?.success) throw new Error(res?.error || 'Gửi Zalo thất bại.');
          showSuccess(reminder ? 'Tin nhắc đã được gửi tới Zalo của khách.' : 'Ảnh hóa đơn PNG đã được gửi tới Zalo của khách.', reminder ? 'Đã gửi nhắc nợ' : 'Đã gửi hóa đơn');
        } catch (error: any) {
          showError(error?.message || 'Kiểm tra kết nối Zalo và thử lại.', 'Gửi Zalo thất bại');
        } finally {
          reminder ? setReminding(false) : setZaloSending(false);
        }
      } },
    ]);
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: `Hóa đơn T${invoice.month}/${invoice.year}`,
          headerBackTitle: 'Quay lại',
          headerRight:
            !isPaid && !isCarriedOrMerged && paid <= 0
              ? () => (
                  <HeaderIconAction
                    icon="trash-outline"
                    tone="danger"
                    onPress={handleDelete}
                    accessibilityLabel="Xóa hóa đơn"
                  />
                )
              : undefined,
        }}
      />
      <TopLoadingBar visible={revalidating} />
      <ScreenReveal style={styles.screenRoot}>
      <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
        <View ref={invoiceCardRef} collapsable={false}>
          <Card style={styles.paperCard}>
            <Text style={styles.noticeTitle}>THÔNG BÁO TIỀN PHÒNG TRỌ T{invoice.month}</Text>

            <View style={styles.recipientGrid}>
              <View style={styles.recipientCell}>
                <Text style={styles.recipientLabel}>Kính gửi:</Text>
                <Text style={styles.recipientValue}>{invoice.tenant_name || 'Khách thuê'}</Text>
              </View>
              <View style={styles.recipientCell}>
                <Text style={styles.recipientLabel}>Số điện thoại:</Text>
                <Text style={styles.recipientMuted}>{invoice.tenant_phone || '-'}</Text>
              </View>
              <View style={styles.recipientCell}>
                <Text style={styles.recipientLabel}>Ở phòng số:</Text>
                <View style={styles.roomChip}>
                  <Text style={styles.roomChipText}>{invoice.room_name || 'Phòng'}</Text>
                </View>
              </View>
              <View style={styles.recipientCell}>
                <Text style={styles.recipientLabel}>Trạng thái:</Text>
                <Text style={[styles.statusText, (status === 'paid' || status === 'carried_forward') && styles.statusPaid]}>
                  {mergedInto
                    ? mergedInto.state === 'paid'
                      ? `Đã thanh toán (gộp HĐ T${mergedInto.month})`
                      : `Đã gộp vào HĐ T${mergedInto.month}/${mergedInto.year}`
                    : status === 'carried_forward' ? 'Đã chuyển nợ sang kỳ sau' : status === 'paid' ? 'Đã thanh toán' : status === 'partial' ? 'Còn thiếu' : 'Chưa thanh toán'}
                </Text>
              </View>
            </View>

            <View style={styles.invoiceTable}>
              <View style={[styles.tableRow, styles.tableHead]}>
                <Text style={[styles.thText, styles.sttCell]} numberOfLines={1}>STT</Text>
                <Text style={[styles.thText, styles.itemCell]}>Khoản</Text>
                <Text style={[styles.thText, styles.detailCell]}>Chi tiết</Text>
                <Text style={[styles.thText, styles.amountCell]}>Thành tiền</Text>
              </View>
              {invoiceRows.map((row, index) => (
                <View key={`${row.name}-${index}`} style={styles.tableRow}>
                  <Text style={[styles.tdText, styles.sttCell]}>{index + 1}</Text>
                  <Text style={[styles.tdText, styles.itemCell]}>{row.name}</Text>
                  <Text style={[styles.tdText, styles.detailCell, styles.detailCellText]} numberOfLines={3}>
                    {row.detail || ''}
                  </Text>
                  <Text style={[styles.tdText, styles.amountCell, styles.amountCellText]}>
                    {formatMoney(row.amount)}
                  </Text>
                </View>
              ))}
              <View style={[styles.tableRow, styles.totalTableRow]}>
                <Text style={[styles.tdText, styles.sttCell]} />
                <Text style={[styles.tdText, styles.itemCell]} />
                <Text style={[styles.totalText, styles.detailCell]}>Tổng cộng:</Text>
                <Text style={[styles.totalText, styles.amountCell]}>{formatMoney(total)}</Text>
              </View>
            </View>

            <View style={styles.paymentSection}>
              <View style={styles.paymentSummaryBox}>
                <Text style={styles.paymentTitle}>Phần Thanh toán:</Text>
                <PaymentLine label="Nợ tháng trước:" value={formatMoney(previousDebt)} />
                {previousCredit > 0 && <PaymentLine label="Số dư kỳ trước:" value={`-${formatMoney(previousCredit)}`} />}
                <PaymentLine label="Phải trả tháng này:" value={formatMoney(currentPayable)} />
                {paid > 0 && <PaymentLine label="Đã thanh toán:" value={formatMoney(paid)} />}
                {carriedAmount > 0 && <PaymentLine label="Đã chuyển sang kỳ sau:" value={formatMoney(carriedAmount)} />}
                <View style={styles.payableLine}>
                  <Text style={styles.payableLabel}>Còn lại phải trả:</Text>
                  <Text
                    style={[
                      styles.payableValue,
                      (isPaid || outstanding <= 0) && { color: LIGHT_COLORS.successDark },
                    ]}
                  >
                    {formatMoney(outstanding)}
                  </Text>
                </View>
              </View>

              {isPaid || outstanding <= 0 ? (
                <View style={styles.paidSummaryCard}>
                  <View style={styles.paidSealRow}>
                    <AppIcon name="checkmark-circle" size={28} color={LIGHT_COLORS.success} duotone />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.paidSealTitle}>ĐÃ THANH TOÁN HOÀN TẤT</Text>
                      <Text style={styles.paidSealSub}>
                        {paymentCode ? `Mã đối soát: ${paymentCode}` : 'Hóa đơn đã được ghi nhận đầy đủ'}
                      </Text>
                    </View>
                  </View>
                  {bankLabel || accountNo ? (
                    <Text style={styles.paidBankMeta}>
                      {bankLabel} · {accountNo}{accountName ? ` · ${accountName}` : ''}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <VietQrCard
                  title="Chuyển khoản"
                  amount={outstanding}
                  qrUrl={qrUrl}
                  bankLabel={bankLabel}
                  accountNo={accountNo}
                  accountName={accountName}
                  transferContent={paymentCode}
                  helperNote={
                    payVia && pay.qrUrl
                      ? `QR của HĐ T${payVia.month}/${payVia.year} (đã gộp nợ)`
                      : undefined
                  }
                  liveStatusText={
                    (pay.provider ?? channel?.provider) === 'sepay'
                      ? 'Tự động gạch nợ khi khách chuyển khoản đúng nội dung'
                      : undefined
                  }
                  onCopy={async (label, value) => {
                    if (!value) return;
                    await Clipboard.setStringAsync(value).catch(() => {});
                    showSuccess(`Đã sao chép ${label}`);
                  }}
                />
              )}
            </View>
          </Card>
        </View>

        {mergedInto && (
          <Card style={styles.mergeCard}>
            <View style={styles.mergeHeader}>
              <AppIcon name="layers-outline" size={18} color={colors.primary} />
              <Text style={styles.mergeTitle}>Đã gộp {formatMoney(mergedInto.amount)} vào HĐ T{mergedInto.month}/{mergedInto.year}</Text>
            </View>
            <Text style={styles.mergeText}>
              Khách quét QR của HĐ T{mergedInto.payVia?.month}/{mergedInto.payVia?.year} là trả luôn cả hai. Tiền về trừ nợ cũ trước, hóa đơn này tự chuyển sang "Đã thanh toán".
            </Text>
            <MergeProgress settled={mergedInto.settledAmount} amount={mergedInto.amount} />
            <View style={styles.mergeLinks}>
              <TouchableOpacity onPress={() => router.push(`/invoice/${mergedInto.id}`)}>
                <Text style={styles.mergeLink}>Mở HĐ T{mergedInto.month}/{mergedInto.year}</Text>
              </TouchableOpacity>
              {invoice.unmerge?.allowed ? (
                <TouchableOpacity onPress={handleUnmerge} disabled={merging}>
                  <Text style={styles.mergeUnlink}>Tách ra</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </Card>
        )}
        {mergedFrom.length > 0 && (
          <Card style={styles.mergeCard}>
            <View style={styles.mergeHeader}>
              <AppIcon name="layers-outline" size={18} color={colors.primary} />
              <Text style={styles.mergeTitle}>Hóa đơn đã gộp vào đây</Text>
            </View>
            {mergedFrom.map((m: any) => (
              <TouchableOpacity key={m.id} style={styles.mergeRow} onPress={() => router.push(`/invoice/${m.id}`)}>
                <Text style={styles.mergeLink}>HĐ T{m.month}/{m.year}</Text>
                <Text style={styles.mergeAmount}>
                  {formatMoney(m.amount)} · {m.state === 'paid' ? 'Đã trả' : m.state === 'partial' ? 'Trả một phần' : 'Chờ trả'}
                </Text>
              </TouchableOpacity>
            ))}
            <MergeProgress
              settled={mergedFrom.reduce((sum: number, m: any) => sum + Number(m.settledAmount || 0), 0)}
              amount={mergedTotal}
            />
          </Card>
        )}

        {/* Single-Row Compact Secondary Tools Bar (all tools immediately visible!) */}
        <View style={styles.toolsRow}>
          <TouchableOpacity
            style={styles.toolPill}
            onPress={shareInvoiceImage}
            disabled={sharingInvoice}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Chia sẻ Zalo / Messenger"
          >
            <View style={styles.toolIconCircle}>
              <AppIcon name="share-social-outline" size={17} color={colors.primary} />
            </View>
            <Text style={styles.toolPillLabel} numberOfLines={1}>
              {sharingInvoice ? 'Đang xuất' : 'Chia sẻ'}
            </Text>
          </TouchableOpacity>

          {total > 0 && paid < total && outstanding > 0 ? (
            <TouchableOpacity
              style={styles.toolPill}
              onPress={() => sendZalo(true)}
              disabled={zaloSending || reminding}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Nhắc nợ qua Zalo"
            >
              <View style={[styles.toolIconCircle, { backgroundColor: colors.warningLight }]}>
                <AppIcon name="notifications-outline" size={17} color={colors.warningDark} />
              </View>
              <Text style={styles.toolPillLabel} numberOfLines={1}>
                {reminding ? 'Đang gửi' : 'Nhắc nợ'}
              </Text>
            </TouchableOpacity>
          ) : null}

          {!isPaid && !isCarriedOrMerged ? (
            <TouchableOpacity
              style={styles.toolPill}
              onPress={() => setAddItemOpen(true)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Thêm khoản phát sinh / giảm trừ"
            >
              <View style={styles.toolIconCircle}>
                <AppIcon name="add-circle-outline" size={17} color={colors.primary} />
              </View>
              <Text style={styles.toolPillLabel} numberOfLines={1}>Phụ phí</Text>
            </TouchableOpacity>
          ) : null}

          {!mergedInto && invoice.mergeCandidate && outstanding > 0 ? (
            <TouchableOpacity
              style={styles.toolPill}
              onPress={handleMerge}
              disabled={merging}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Gộp vào HĐ T${invoice.mergeCandidate.month}/${invoice.mergeCandidate.year}`}
            >
              <View style={styles.toolIconCircle}>
                <AppIcon name="layers-outline" size={17} color={colors.primary} />
              </View>
              <Text style={styles.toolPillLabel} numberOfLines={1}>
                Gộp T{invoice.mergeCandidate.month}
              </Text>
            </TouchableOpacity>
          ) : null}

          {(invoice.room_id || invoice.roomId) ? (
            <TouchableOpacity
              style={styles.toolPill}
              onPress={() =>
                router.push({
                  pathname: '/room/invoices',
                  params: {
                    roomId: String(invoice.room_id || invoice.roomId),
                    contractId: invoice.contract_id || invoice.contractId ? String(invoice.contract_id || invoice.contractId) : '',
                    roomName: String(invoice.room_name || invoice.roomName || ''),
                    tenantName: String(invoice.tenant_name || invoice.tenantName || ''),
                  },
                } as any)
              }
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Xem tất cả hóa đơn của ${invoice.tenant_name || invoice.room_name || 'phòng này'}`}
            >
              <View style={styles.toolIconCircle}>
                <AppIcon name="receipt-outline" size={17} color={colors.primary} />
              </View>
              <Text style={styles.toolPillLabel} numberOfLines={1}>
                Tất cả HĐ
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Payment History (exact parity with web-admin) */}
        {payments.length > 0 ? (
          <Card style={{ marginTop: 14, gap: 10 }}>
            <Text style={{ fontSize: 15, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary }}>
              Lịch sử thanh toán ({payments.length})
            </Text>
            {payments.map((tx, idx) => (
              <View
                key={tx.id || idx}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: idx > 0 ? 8 : 0,
                  borderTopWidth: idx > 0 ? 1 : 0,
                  borderTopColor: colors.border,
                }}
              >
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={{ fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textPrimary }}>
                    {tx.description || 'Thu tiền hóa đơn'}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                    {formatDateVN(tx.date)}
                    {tx.wallet_name ? ` · ${tx.wallet_name}` : ''}
                  </Text>
                </View>
                <Text
                  style={{
                    fontSize: 14,
                    fontFamily: Typography.fontFamily.semibold,
                    color: colors.successDark,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  +{formatMoney(tx.amount)}
                </Text>
              </View>
            ))}
          </Card>
        ) : null}

        {/* Zalo Send History */}
        {zaloLogs.length > 0 ? (
          <Card style={{ marginTop: 14, gap: 8 }}>
            <Text style={{ fontSize: 15, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary }}>
              Lịch sử gửi Zalo ({zaloLogs.length})
            </Text>
            {zaloLogs.slice(0, 5).map((log, idx) => (
              <View
                key={log.id || idx}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: idx > 0 ? 8 : 0,
                  borderTopWidth: idx > 0 ? 1 : 0,
                  borderTopColor: colors.border,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textPrimary }}>
                    {log.phone || invoice.tenant_phone || 'Khách thuê'}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                    {log.created_at ? new Date(log.created_at).toLocaleString('vi-VN') : ''}
                  </Text>
                </View>
                <StatusBadge
                  status={log.status === 'sent' || log.status === 'success' ? 'sent' : 'failed'}
                  type="zalo"
                />
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>

      {/* Clean Sticky Primary Action Footer */}
      <View style={styles.stickyBar}>
        <Button
          title={zaloSending ? 'Đang gửi...' : isPaid || outstanding <= 0 ? 'Gửi biên lai Zalo' : 'Gửi Zalo'}
          variant={total > 0 && paid < total && outstanding > 0 ? 'soft-primary' : 'primary'}
          size="md"
          onPress={() => sendZalo(false)}
          loading={zaloSending}
          disabled={zaloSending || reminding}
          icon={
            <AppIcon              name="send-outline"
              size={16}
              color={total > 0 && paid < total && outstanding > 0 ? colors.primaryDark : colors.textWhite}
            />
          }
          style={{ flex: 1 }}
        />
        {mergedInto && payVia && pay.amount > 0 ? (
          <Button
            title={`Thu HĐ T${payVia.month}`}
            variant="primary"
            size="md"
            onPress={() => router.push(`/payment/new?invoice_id=${payVia.id}`)}
            icon={<AppIcon name="cash-outline" size={16} color={colors.textWhite} />}
            style={{ flex: 1.25 }}
          />
        ) : total > 0 && paid < total && outstanding > 0 && !isCarriedOrMerged ? (
          <Button
            title="Thu tiền"
            variant="primary"
            size="md"
            onPress={() => router.push(`/payment/new?invoice_id=${id}`)}
            icon={<AppIcon name="cash-outline" size={16} color={colors.textWhite} />}
            style={{ flex: 1.25 }}
          />
        ) : null}
      </View>
      </ScreenReveal>

      {/* Add Invoice Item Modal */}
      <Modal
        visible={addItemOpen}
        transparent
        animationType="fade"
        onRequestClose={() => !savingItem && setAddItemOpen(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: 20 }}
          onPress={() => !savingItem && setAddItemOpen(false)}
        >
          <Pressable
            style={{ backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 20 }}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={{ fontSize: 16, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, marginBottom: 12 }}>
              Thêm khoản phát sinh / giảm trừ
            </Text>
            <Input
              label="Tên khoản"
              required
              value={newItemName}
              onChangeText={setNewItemName}
              placeholder="Ví dụ: Sửa bóng đèn hoặc Giảm trừ"
            />
            <Input
              label="Số tiền (₫, nhập số âm nếu giảm trừ)"
              required
              keyboardType="numbers-and-punctuation"
              value={newItemAmount}
              onChangeText={setNewItemAmount}
              placeholder="Ví dụ: 150000 hoặc -100000"
            />
            <Input
              label="Ghi chú (tùy chọn)"
              value={newItemNote}
              onChangeText={setNewItemNote}
              placeholder="Chi tiết khoản thu/giảm..."
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <Button title="Hủy" variant="outline" size="sm" onPress={() => setAddItemOpen(false)} style={{ flex: 1 }} />
              <Button title="Lưu khoản" variant="primary" size="sm" loading={savingItem} onPress={handleAddItem} style={{ flex: 1 }} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function MergeProgress({ settled, amount }: { settled: number; amount: number }) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const pct = amount > 0 ? Math.min(100, Math.round((Number(settled || 0) / amount) * 100)) : 100;
  return (
    <View style={{ marginTop: 8 }}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${pct}%` }]} />
      </View>
      <Text style={styles.progressText}>Đã thu {formatMoney(settled)} / {formatMoney(amount)}</Text>
    </View>
  );
}

function PaymentLine({ label, value }: { label: string; value: string }) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.paymentLine}>
      <Text style={styles.paymentLineLabel}>- {label}</Text>
      <Text style={styles.paymentLineValue}>{value}</Text>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  mergeCard: { padding: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.primarySoftBorder, backgroundColor: colors.primarySoft },
  mergeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mergeTitle: { flex: 1, fontSize: 13, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  mergeText: { marginTop: 6, fontSize: 12, lineHeight: 17, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  mergeLinks: { marginTop: 10, flexDirection: 'row', justifyContent: 'space-between' },
  mergeLink: { fontSize: 13, fontFamily: Typography.fontFamily.bold, color: colors.primary },
  mergeUnlink: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textMuted },
  mergeRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  mergeAmount: { fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.primarySoftStrong, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.success },
  progressText: { marginTop: 4, fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  qrViaText: { marginTop: 4, maxWidth: 140, textAlign: 'center', fontSize: 10, fontFamily: Typography.fontFamily.semibold, color: LIGHT_COLORS.primary },
  screenRoot: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: 14, paddingBottom: 24, gap: 12 },
  headerTrashBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolsRow: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 8,
    justifyContent: 'space-around',
  },
  toolPill: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  toolIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolPillLabel: {
    fontSize: 11.5,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  stickyBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  // Printable paper invoice stays crisp white so Zalo PNG shares stay readable
  paperCard: { padding: 16, borderRadius: 18, backgroundColor: '#FFFFFF', borderColor: LIGHT_COLORS.primarySoftBorder },
  noticeTitle: {
    textAlign: 'center',
    fontSize: 15,
    lineHeight: 20,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.primaryDeep,
    textTransform: 'uppercase',
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1.5,
    borderBottomColor: LIGHT_COLORS.primarySoftStrong,
  },
  recipientGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  recipientCell: { width: '48%', minHeight: 36 },
  recipientLabel: { fontSize: 11, fontFamily: Typography.fontFamily.medium, color: LIGHT_COLORS.textMuted },
  recipientValue: { marginTop: 2, fontSize: 13, fontFamily: Typography.fontFamily.bold, color: LIGHT_COLORS.textPrimary },
  recipientMuted: { marginTop: 2, fontSize: 12.5, fontFamily: Typography.fontFamily.medium, color: LIGHT_COLORS.textSecondary },
  roomChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
    borderRadius: 8,
    backgroundColor: LIGHT_COLORS.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  roomChipText: { fontSize: 12, fontFamily: Typography.fontFamily.bold, color: LIGHT_COLORS.primaryDark },
  statusText: { marginTop: 3, fontSize: 12.5, fontFamily: Typography.fontFamily.bold, color: LIGHT_COLORS.warningDark },
  statusPaid: { color: LIGHT_COLORS.success },
  invoiceTable: {
    borderWidth: 1,
    borderColor: LIGHT_COLORS.primarySoftBorder,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
  },
  tableRow: {
    flexDirection: 'row',
    minHeight: 30,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LIGHT_COLORS.border,
  },
  tableHead: { backgroundColor: LIGHT_COLORS.primarySoft },
  totalTableRow: { borderBottomWidth: 0, backgroundColor: '#F8FBFF' },
  sttCell: { width: 36, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: LIGHT_COLORS.border },
  itemCell: { width: 66, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: LIGHT_COLORS.border },
  detailCell: { flex: 1, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: LIGHT_COLORS.border },
  detailCellText: { textAlign: 'left', fontVariant: ['tabular-nums'] },
  amountCell: { width: 92 },
  amountCellText: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  thText: {
    paddingHorizontal: 4,
    paddingVertical: 7,
    textAlign: 'center',
    fontSize: 10.5,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.primaryDeep,
  },
  tdText: {
    paddingHorizontal: 5,
    paddingVertical: 7,
    textAlign: 'center',
    fontSize: 10.5,
    lineHeight: 14,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.textPrimary,
  },
  totalText: {
    paddingHorizontal: 6,
    paddingVertical: 8,
    textAlign: 'right',
    fontSize: 11,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.primaryDeep,
    fontVariant: ['tabular-nums'],
  },
  paymentSection: { gap: 14 },
  paymentSummaryBox: { gap: 2 },
  paymentTitle: { fontSize: 13, fontFamily: Typography.fontFamily.bold, color: LIGHT_COLORS.primaryDeep, marginBottom: 4 },
  paymentLine: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 4 },
  paymentLineLabel: { flex: 1, fontSize: 12.5, lineHeight: 18, fontFamily: Typography.fontFamily.regular, color: LIGHT_COLORS.textSecondary },
  paymentLineValue: { minWidth: 88, textAlign: 'right', fontSize: 12.5, lineHeight: 18, fontFamily: Typography.fontFamily.semibold, color: LIGHT_COLORS.textPrimary, fontVariant: ['tabular-nums'] },
  payableLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 4, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LIGHT_COLORS.border },
  payableLabel: { flex: 1, fontSize: 13.5, lineHeight: 19, fontFamily: Typography.fontFamily.bold, color: LIGHT_COLORS.textPrimary },
  payableValue: { minWidth: 96, textAlign: 'right', fontSize: 16.5, lineHeight: 21, fontFamily: Typography.fontFamily.extrabold, color: LIGHT_COLORS.danger, fontVariant: ['tabular-nums'] },
  paidSummaryCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.successBorder,
    backgroundColor: LIGHT_COLORS.successLight,
    padding: 12,
    gap: 6,
  },
  paidSealRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  paidSealTitle: { fontSize: 13, fontFamily: Typography.fontFamily.extrabold, color: LIGHT_COLORS.successDark },
  paidSealSub: { fontSize: 11.5, fontFamily: Typography.fontFamily.medium, color: LIGHT_COLORS.successDark, marginTop: 1 },
  paidBankMeta: { fontSize: 11.5, fontFamily: Typography.fontFamily.medium, color: LIGHT_COLORS.textSecondary },
  actions: { gap: 10, marginTop: 4 },
});
