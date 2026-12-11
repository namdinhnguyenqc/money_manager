/**
 * TrọCare Mobile — Invoice Detail Screen
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, Image, TouchableOpacity, Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Colors from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import { CardSkeleton } from '@/components/ui/Skeleton';
import DataErrorState from '@/components/ui/DataErrorState';
import { apiGet, apiDelete, apiPost } from '@/lib/api';
import { buildInvoiceQrUrl, invoicePaymentView } from '@/lib/rentalOps';
import { useAppToast } from '@/components/ui/ToastProvider';

const formatMoney = (v?: number | null) => `${new Intl.NumberFormat('vi-VN').format(Math.round(Number(v || 0)))} ₫`;
const BANK_LABELS: Record<string, string> = {
  '970416': 'ACB',
  'ACB': 'ACB',
  '970436': 'Vietcombank',
  '970418': 'BIDV',
  '970422': 'MB Bank',
  '970407': 'Techcombank',
  '970415': 'VietinBank',
  '970423': 'TPBank',
};

const getBankLabel = (bankId?: string) => BANK_LABELS[String(bankId || '').trim()] || bankId || '';

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();
  const invoiceCardRef = useRef<View>(null);
  const [invoice, setInvoice] = useState<any>(null);
  const [bankConfig, setBankConfig] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sharingInvoice, setSharingInvoice] = useState(false);
  const [zaloSending, setZaloSending] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [merging, setMerging] = useState(false);

  const reloadInvoice = async () => {
    const res = await apiGet<any>(`/invoices/${id}`);
    setInvoice(res?.data ?? res);
  };

  const loadInvoiceDetail = React.useCallback(() => {
    if (!id) return;
    setLoading(true);
    setLoadError('');
    Promise.all([
      apiGet<any>(`/invoices/${id}`),
      apiGet<any>('/bank-config').catch(() => null),
    ])
      .then(([invoiceRes, bankRes]) => {
        setInvoice(invoiceRes?.data ?? invoiceRes);
        setBankConfig(bankRes?.data ?? null);
      })
      .catch((error: any) => setLoadError(error?.message || 'Không thể tải chi tiết hóa đơn.'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    loadInvoiceDetail();
  }, [loadInvoiceDetail]);

  const handleDelete = () => {
    Alert.alert('Xóa hóa đơn', 'Bạn có chắc chắn muốn xóa?', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa', style: 'destructive', onPress: async () => {
        try { await apiDelete(`/invoices/${id}`); showSuccess('Hóa đơn đã được xoá.'); router.back(); }
        catch (e: any) { showError(e?.message || 'Không thể xoá hóa đơn.'); }
      }},
    ]);
  };

  if (loading) return (<><Stack.Screen options={{ headerShown: true, title: 'Hóa đơn' }} /><View style={styles.container}><CardSkeleton /><CardSkeleton /></View></>);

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
  const status = mergedInto
    ? (mergedInto.state === 'paid' ? 'paid' : 'carried_forward')
    : carriedAmount > 0
    ? 'carried_forward'
    : paid >= total && (total > 0 || String(invoice.status || '').toLowerCase() === 'paid') ? 'paid' : paid > 0 ? 'partial' : 'sent';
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
  const invoiceRows = [
    {
      name: 'Phòng',
      detail: '',
      amount: Number(invoice.room_fee || invoice.roomFee || 0),
    },
    ...items.map((item: any) => ({
      name: item.name || 'Khoản phí',
      detail: item.detail || '',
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
      <Stack.Screen options={{ headerShown: true, title: `Hóa đơn T${invoice.month}/${invoice.year}`, headerBackTitle: 'Quay lại' }} />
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
                  <Ionicons name="chevron-down" size={12} color="#166534" />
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
                <Text style={[styles.thText, styles.sttCell]}>STT</Text>
                <Text style={[styles.thText, styles.itemCell]}>Khoản</Text>
                <Text style={[styles.thText, styles.detailCell]}>Chi tiết</Text>
                <Text style={[styles.thText, styles.amountCell]}>Thành Tiền</Text>
              </View>
              {invoiceRows.map((row, index) => (
                <View key={`${row.name}-${index}`} style={styles.tableRow}>
                  <Text style={[styles.tdText, styles.sttCell]}>{index + 1}</Text>
                  <Text style={[styles.tdText, styles.itemCell]}>{row.name}</Text>
                  <Text style={[styles.tdText, styles.detailCell]} numberOfLines={2}>{row.detail || ''}</Text>
                  <Text style={[styles.tdText, styles.amountCell]}>{formatMoney(row.amount)}</Text>
                </View>
              ))}
              <View style={[styles.tableRow, styles.totalTableRow]}>
                <Text style={[styles.tdText, styles.sttCell]}>{invoiceRows.length + 1}</Text>
                <Text style={[styles.tdText, styles.itemCell]} />
                <Text style={[styles.totalText, styles.detailCell]}>Cộng:</Text>
                <Text style={[styles.totalText, styles.amountCell]}>{formatMoney(total)}</Text>
              </View>
            </View>

            <View style={styles.paymentSection}>
              <View style={styles.paymentLeft}>
                <Text style={styles.paymentTitle}>Phần Thanh toán:</Text>
                <PaymentLine label="Số tiền còn nợ tháng trước:" value={formatMoney(previousDebt)} />
                <PaymentLine label="Phải trả tháng này:" value={formatMoney(currentPayable)} />
                {carriedAmount > 0 && <PaymentLine label="Đã chuyển sang kỳ sau:" value={formatMoney(carriedAmount)} />}
                <PaymentLine label="Trả cọc:" value={formatMoney(depositReturn)} />
                <View style={styles.payableLine}>
                  <Text style={styles.payableLabel}>Thành tiền phải trả:</Text>
                  <Text style={styles.payableValue}>{formatMoney(outstanding)}</Text>
                </View>

                <View style={styles.bankLines}>
                  <TouchableOpacity onPress={() => sharePaymentValue('Nội dung chuyển khoản', paymentCode)}>
                    <Text style={styles.bankText}>Mã QR Code: <Text style={styles.bankStrong}>{paymentCode || '-'}</Text></Text>
                  </TouchableOpacity>
                  <Text style={styles.bankText}>Ngân hàng: <Text style={styles.bankStrong}>{bankLabel || '-'}</Text></Text>
                  <TouchableOpacity onPress={() => sharePaymentValue('Số tài khoản', accountNo)}>
                    <Text style={styles.bankText}>Số tài khoản: <Text style={styles.bankStrong}>{accountNo || '-'}</Text></Text>
                  </TouchableOpacity>
                  <Text style={styles.bankText}>Người thụ hưởng: <Text style={styles.bankStrong}>{accountName || '-'}</Text></Text>
                </View>
              </View>

              <View style={styles.qrReceiptBox}>
                {qrUrl ? (
                  <Image source={{ uri: qrUrl }} style={styles.receiptQr} resizeMode="contain" />
                ) : (
                  <View style={styles.receiptQrPlaceholder}>
                    <Ionicons name="qr-code-outline" size={30} color={Colors.textMuted} />
                    <Text style={styles.qrPlaceholderText}>{mergedInto?.state === 'paid' ? 'Đã thanh toán' : 'Chưa có QR'}</Text>
                  </View>
                )}
                {payVia && pay.qrUrl ? (
                  <Text style={styles.qrViaText}>QR của HĐ T{payVia.month}/{payVia.year} (đã gộp)</Text>
                ) : null}
              </View>
            </View>
          </Card>
        </View>

        {mergedInto && (
          <Card style={styles.mergeCard}>
            <View style={styles.mergeHeader}>
              <Ionicons name="layers-outline" size={18} color={Colors.primary} />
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
              <Ionicons name="layers-outline" size={18} color={Colors.primary} />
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

        {/* Actions */}
        <View style={styles.actions}>
          {mergedInto && payVia && pay.amount > 0 && (
            <Button
              title={`Thu tiền trên HĐ T${payVia.month}/${payVia.year}`}
              variant="success"
              size="lg"
              fullWidth
              onPress={() => router.push(`/payment/new?invoice_id=${payVia.id}`)}
              icon={<Ionicons name="cash-outline" size={18} color={Colors.textWhite} />}
            />
          )}
          {!mergedInto && invoice.mergeCandidate && outstanding > 0 && (
            <Button
              title={`Gộp vào HĐ T${invoice.mergeCandidate.month}/${invoice.mergeCandidate.year}`}
              variant="outline"
              size="lg"
              fullWidth
              onPress={handleMerge}
              loading={merging}
              disabled={merging}
              icon={<Ionicons name="layers-outline" size={18} color={Colors.textPrimary} />}
            />
          )}
          <Button
            title="Chia sẻ Zalo / Messenger"
            variant="outline"
            size="lg"
            fullWidth
            onPress={shareInvoiceImage}
            loading={sharingInvoice}
            disabled={sharingInvoice}
            icon={<Ionicons name="share-social-outline" size={18} color={Colors.textPrimary} />}
          />
          <Button
            title={zaloSending ? "Đang gửi Zalo..." : "Gửi hóa đơn qua Zalo"}
            variant="primary"
            size="lg"
            fullWidth
            onPress={() => sendZalo(false)}
            loading={zaloSending}
            disabled={zaloSending || reminding}
            icon={<Ionicons name="send-outline" size={18} color={Colors.textWhite} />}
          />
          {total > 0 && paid < total && outstanding > 0 && (
            <Button
              title={reminding ? "Đang nhắc..." : "Nhắc nợ qua Zalo"}
              variant="outline"
              size="lg"
              fullWidth
              onPress={() => sendZalo(true)}
              loading={reminding}
              disabled={zaloSending || reminding}
              icon={<Ionicons name="notifications-outline" size={18} color={Colors.textPrimary} />}
            />
          )}
          {total > 0 && paid < total && outstanding > 0 && (
            <Button
              title="Thu tiền"
              variant="success"
              size="lg"
              fullWidth
              onPress={() => router.push(`/payment/new?invoice_id=${id}`)}
              icon={<Ionicons name="cash-outline" size={18} color={Colors.textWhite} />}
            />
          )}
          {paid <= 0 && carriedAmount <= 0 && (
            <Button title="Xóa hóa đơn" variant="danger" size="md" fullWidth onPress={handleDelete} />
          )}
        </View>
      </ScrollView>
    </>
  );
}

function MergeProgress({ settled, amount }: { settled: number; amount: number }) {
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
  return (
    <View style={styles.paymentLine}>
      <Text style={styles.paymentLineLabel}>- {label}</Text>
      <Text style={styles.paymentLineValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mergeCard: { padding: 14, borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE', backgroundColor: '#F5F9FF' },
  mergeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mergeTitle: { flex: 1, fontSize: 13, fontFamily: Typography.fontFamily.bold, color: '#111827' },
  mergeText: { marginTop: 6, fontSize: 12, lineHeight: 17, fontFamily: Typography.fontFamily.medium, color: '#475569' },
  mergeLinks: { marginTop: 10, flexDirection: 'row', justifyContent: 'space-between' },
  mergeLink: { fontSize: 13, fontFamily: Typography.fontFamily.bold, color: Colors.primary },
  mergeUnlink: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: '#94A3B8' },
  mergeRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E8F0' },
  mergeAmount: { fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: '#334155' },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: '#DBEAFE', overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: '#10B981' },
  progressText: { marginTop: 4, fontSize: 11, fontFamily: Typography.fontFamily.medium, color: '#64748B' },
  qrViaText: { marginTop: 4, maxWidth: 140, textAlign: 'center', fontSize: 10, fontFamily: Typography.fontFamily.semibold, color: Colors.primary },
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: 12, paddingBottom: 40, gap: 12 },
  paperCard: { padding: 14, borderRadius: 8, backgroundColor: '#FFFEFB' },
  noticeTitle: {
    textAlign: 'center',
    fontSize: 15,
    lineHeight: 20,
    fontFamily: Typography.fontFamily.extrabold,
    color: '#111827',
    textTransform: 'uppercase',
    marginBottom: 14,
  },
  recipientGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  recipientCell: { width: '48%', minHeight: 38 },
  recipientLabel: { fontSize: 11, fontFamily: Typography.fontFamily.semibold, color: '#111827' },
  recipientValue: { marginTop: 3, fontSize: 12, fontFamily: Typography.fontFamily.bold, color: '#111827' },
  recipientMuted: { marginTop: 3, fontSize: 12, fontFamily: Typography.fontFamily.medium, color: '#374151' },
  roomChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
    borderRadius: 2,
    backgroundColor: '#BBF7D0',
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  roomChipText: { fontSize: 12, fontFamily: Typography.fontFamily.bold, color: '#166534' },
  statusText: { marginTop: 3, fontSize: 12, fontFamily: Typography.fontFamily.bold, color: '#B45309' },
  statusPaid: { color: Colors.success },
  invoiceTable: { borderWidth: 1, borderColor: '#111827', marginBottom: 18 },
  tableRow: { flexDirection: 'row', minHeight: 28, borderBottomWidth: 1, borderBottomColor: '#111827' },
  tableHead: { backgroundColor: '#F8FAFC' },
  totalTableRow: { borderBottomWidth: 0, backgroundColor: '#FFFEFB' },
  sttCell: { width: 34, borderRightWidth: 1, borderRightColor: '#111827' },
  itemCell: { width: 64, borderRightWidth: 1, borderRightColor: '#111827' },
  detailCell: { flex: 1, borderRightWidth: 1, borderRightColor: '#111827' },
  amountCell: { width: 86 },
  thText: {
    paddingHorizontal: 4,
    paddingVertical: 6,
    textAlign: 'center',
    fontSize: 10,
    fontFamily: Typography.fontFamily.extrabold,
    color: '#111827',
  },
  tdText: {
    paddingHorizontal: 4,
    paddingVertical: 6,
    textAlign: 'center',
    fontSize: 10,
    lineHeight: 14,
    fontFamily: Typography.fontFamily.medium,
    color: '#111827',
  },
  totalText: {
    paddingHorizontal: 4,
    paddingVertical: 6,
    textAlign: 'right',
    fontSize: 10,
    fontFamily: Typography.fontFamily.extrabold,
    color: '#111827',
  },
  paymentSection: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  paymentLeft: { flex: 1, minWidth: 0 },
  paymentTitle: { fontSize: 12, fontFamily: Typography.fontFamily.extrabold, color: '#111827', textDecorationLine: 'underline', marginBottom: 5 },
  paymentLine: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 2 },
  paymentLineLabel: { flex: 1, fontSize: 10, lineHeight: 14, fontFamily: Typography.fontFamily.medium, color: '#111827' },
  paymentLineValue: { minWidth: 70, textAlign: 'right', fontSize: 10, lineHeight: 14, fontFamily: Typography.fontFamily.medium, color: '#111827' },
  payableLine: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginTop: 3, marginBottom: 12 },
  payableLabel: { flex: 1, fontSize: 10, lineHeight: 14, fontFamily: Typography.fontFamily.extrabold, color: '#111827' },
  payableValue: { minWidth: 78, textAlign: 'right', fontSize: 11, lineHeight: 14, fontFamily: Typography.fontFamily.extrabold, color: '#111827' },
  bankLines: { gap: 6, marginTop: 4 },
  bankText: { fontSize: 10, lineHeight: 14, fontFamily: Typography.fontFamily.medium, color: '#111827' },
  bankStrong: { fontFamily: Typography.fontFamily.bold },
  qrReceiptBox: { width: 132, alignItems: 'center', justifyContent: 'center' },
  receiptQr: { width: 126, height: 126, backgroundColor: '#fff' },
  receiptQrPlaceholder: {
    width: 126,
    height: 126,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  qrPlaceholderText: { textAlign: 'center', fontSize: 11, fontFamily: Typography.fontFamily.medium, color: Colors.textMuted },
  actions: { gap: 10, marginTop: 4 },
});
