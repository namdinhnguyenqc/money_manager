/**
 * TrọCare Mobile — VietQR Deposit Voucher & Lifecycle Detail Screen
 * Full parity with web-admin/src/app/(owner-ops)/deposits/[id]/page.tsx:
 * - Capturable VietQR deposit bill voucher (PNG Share + Zalo send with PNG base64)
 * - 8s automatic polling for SePay auto-reconciliation while qr_payable_amount > 0
 * - Manual payment confirmation modal (wallet + cash/bank + editable amount)
 * - Top-up QR generation for remaining deposit when entering room (partial -> full)
 * - Convert to contract (prefilled room/deposit/tenant), Forfeit (mất cọc), Cancel
 * - Deposit payment ledger
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import VietQrCard from '@/components/ui/VietQrCard';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { LIGHT_COLORS, useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import StatusBadge from '@/components/ui/StatusBadge';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import DataErrorState from '@/components/ui/DataErrorState';
import StickyActionFooter from '@/components/ui/StickyActionFooter';
import { DetailScreenSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { ScreenReveal, runAfterTransition } from '@/components/ui/Motion';
import { useAppToast } from '@/components/ui/ToastProvider';
import { peekApiCache } from '@/lib/api';
import { useAppResume, useIsAppActive } from '@/lib/appLifecycle';
import {
  Deposit,
  Wallet,
  cancelDeposit,
  confirmDepositPayment,
  depositPaidAmount,
  depositPaymentView,
  depositTargetAmount,
  forfeitReservationDeposit,
  formatDateVN,
  formatMoney,
  loadDeposit,
  loadWallets,
  requestDepositTopupQr,
  sendDepositBillZalo,
} from '@/lib/rentalOps';
import { formatCurrencyInput, onlyDigits, parseCurrencyVnd } from '@/lib/numberInput';

const BANK_NAMES: Record<string, string> = {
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
  CTG: 'VietinBank',
  '970423': 'TPBank',
  TPB: 'TPBank',
  '970432': 'VPBank',
  VPB: 'VPBank',
};

function bankLabel(bankId?: string): string {
  const key = String(bankId || '').trim();
  return BANK_NAMES[key] || BANK_NAMES[key.toUpperCase()] || key || 'Ngân hàng';
}

export default function DepositDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();
  const voucherRef = useRef<View>(null);

  const isAppActive = useIsAppActive();
  const initialDeposit = React.useMemo(() => {
    if (!id) return null;
    const cached = peekApiCache<any>(`/rental/deposits/${id}`);
    return (cached?.data ?? cached ?? null) as Deposit | null;
  }, [id]);
  const [deposit, setDeposit] = useState<Deposit | null>(initialDeposit);
  const [wallets, setWallets] = useState<Wallet[]>(() => (peekApiCache<any>('/wallets')?.data ?? []));
  const [loading, setLoading] = useState(!initialDeposit);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [sharingPng, setSharingPng] = useState(false);
  const [zaloModalOpen, setZaloModalOpen] = useState(false);
  const [zaloPhone, setZaloPhone] = useState('');
  const [sendingZalo, setSendingZalo] = useState(false);

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmountText, setPayAmountText] = useState('');
  const [payWalletId, setPayWalletId] = useState('');
  const [payMethod, setPayMethod] = useState<'bank_transfer' | 'cash'>('bank_transfer');
  const [paySubmitting, setPaySubmitting] = useState(false);

  const [topupLoading, setTopupLoading] = useState(false);
  const [confirmKind, setConfirmKind] = useState<'forfeit' | 'cancel' | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [loadedQrSrc, setLoadedQrSrc] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);
  const [qrRetryKey, setQrRetryKey] = useState(0);

  const hasDepositRef = useRef(Boolean(initialDeposit));
  const walletsRef = useRef<Wallet[]>(wallets);

  const fetchDetail = useCallback(
    async (opts?: { silent?: boolean; forceRefresh?: boolean }) => {
      if (!id) return;
      if (!opts?.silent) setLoadError('');
      if (hasDepositRef.current && !opts?.silent) setRevalidating(true);
      try {
        const [dep, wals] = await Promise.all([
          loadDeposit(id, { forceRefresh: opts?.forceRefresh, silentError: opts?.silent }),
          walletsRef.current.length === 0 ? loadWallets({ silentError: opts?.silent }) : Promise.resolve(walletsRef.current),
        ]);
        hasDepositRef.current = true;
        setDeposit(dep);
        if (wals.length > 0 && walletsRef.current.length === 0) {
          walletsRef.current = wals;
          setWallets(wals);
          setPayWalletId((prev) => prev || dep.wallet_id || wals[0].id);
        } else if (dep.wallet_id) {
          setPayWalletId((prev) => prev || dep.wallet_id || '');
        }
        if (dep.tenant_phone) {
          setZaloPhone((prev) => prev || dep.tenant_phone || '');
        }
      } catch (err: any) {
        if (!opts?.silent) {
          setLoadError(err?.message || 'Không tải được chi tiết phiếu cọc.');
        }
      } finally {
        setLoading(false);
        setRevalidating(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      return runAfterTransition(() => {
        void fetchDetail({ forceRefresh: true });
      });
    }, [fetchDetail]),
  );

  // Immediately sync when returning from Banking / Zalo app to check SePay match
  useAppResume(
    () => {
      void fetchDetail({ silent: true, forceRefresh: true });
    },
    { minAwayMs: 0 },
  );

  // 8-second live polling while waiting for SePay auto-reconciliation —
  // paused cleanly whenever app is in OS background to save battery & prevent socket errors.
  const payView = deposit ? depositPaymentView(deposit) : null;
  const activeQrSrc = payView?.qrUrl || payView?.staticQrUrl || '';
  const shouldPoll = Boolean(
    isAppActive &&
      deposit &&
      payView &&
      payView.amount > 0 &&
      !['cancelled', 'refunded', 'forfeited', 'transferred'].includes(String(deposit.status)),
  );

  // Failsafe clears loading placeholder for cached RN-Web images whose onLoadEnd may not fire
  useEffect(() => {
    if (!activeQrSrc || loadedQrSrc === activeQrSrc) return;
    const timer = setTimeout(() => {
      setLoadedQrSrc(activeQrSrc);
    }, 1200);
    return () => clearTimeout(timer);
  }, [activeQrSrc, qrRetryKey, loadedQrSrc]);

  useEffect(() => {
    if (!shouldPoll) return;
    const timer = setInterval(() => {
      void fetchDetail({ silent: true, forceRefresh: true });
    }, 8000);
    return () => clearInterval(timer);
  }, [shouldPoll, fetchDetail]);

  const copyValue = async (label: string, value: string) => {
    if (!value) return;
    await Clipboard.setStringAsync(value).catch(() => {});
    showSuccess(`Đã sao chép ${label}`);
  };

  const handleSharePng = async () => {
    if (!voucherRef.current || !deposit) return;
    setSharingPng(true);
    try {
      const uri = await captureRef(voucherRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      if (!(await Sharing.isAvailableAsync())) {
        showError('Thiết bị không hỗ trợ chia sẻ tệp ảnh.');
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: `Phiếu cọc phòng ${deposit.room_name || ''}`,
      });
    } catch {
      showError('Không thể xuất ảnh phiếu cọc, vui lòng thử lại.');
    } finally {
      setSharingPng(false);
    }
  };

  const handleSendZalo = async () => {
    if (!deposit) return;
    const phone = onlyDigits(zaloPhone).replace(/^84(?=\d{9}$)/, '0');
    if (!/^0\d{9}$/.test(phone)) {
      showError('Vui lòng nhập số điện thoại Zalo Việt Nam 10 chữ số.');
      return;
    }
    setSendingZalo(true);
    try {
      let imageBase64: string | undefined;
      if (voucherRef.current) {
        try {
          imageBase64 = await captureRef(voucherRef, {
            format: 'png',
            quality: 0.9,
            result: 'data-uri',
          });
        } catch {
          // Server can still send text voucher if capture fails
        }
      }
      const res = await sendDepositBillZalo(deposit.id, { phoneNumber: phone, imageBase64 });
      if (res?.success === false) {
        throw new Error(res?.error || 'Gửi Zalo thất bại.');
      }
      showSuccess(`Đã gửi phiếu cọc qua Zalo tới ${phone}.`);
      setZaloModalOpen(false);
    } catch (err: any) {
      showError(err?.message || 'Không gửi được Zalo. Kiểm tra cấu hình Zalo trong Cài đặt.');
    } finally {
      setSendingZalo(false);
    }
  };

  const openManualPayModal = () => {
    if (!deposit) return;
    const paidNow = depositPaidAmount(deposit);
    const targetNow = depositTargetAmount(deposit);
    const remainingNow = Math.max(0, targetNow - paidNow);
    const defaultAmt = payView?.amount || remainingNow || deposit.amount;
    setPayAmountText(formatCurrencyInput(defaultAmt));
    if (!payWalletId && wallets.length > 0) {
      setPayWalletId(deposit.wallet_id || wallets[0].id);
    }
    setPayModalOpen(true);
  };

  const handleConfirmManualPay = async () => {
    if (!deposit) return;
    const amount = parseCurrencyVnd(payAmountText);
    if (amount <= 0) {
      showError('Số tiền thu phải lớn hơn 0 ₫.');
      return;
    }
    if (!payWalletId) {
      showError('Vui lòng chọn ví ghi nhận.');
      return;
    }
    setPaySubmitting(true);
    try {
      const updated = await confirmDepositPayment(deposit.id, {
        walletId: payWalletId,
        amount,
        paymentMethod: payMethod,
        date: new Date().toISOString().slice(0, 10),
      });
      setDeposit(updated);
      setPayModalOpen(false);
      showSuccess('Đã xác nhận thu tiền cọc và cập nhật sổ quỹ.');
    } catch (err: any) {
      showError(err?.message || 'Không xác nhận được thanh toán cọc.');
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleRequestTopupQr = async () => {
    if (!deposit) return;
    setTopupLoading(true);
    try {
      const targetNow = depositTargetAmount(deposit);
      const updated = await requestDepositTopupQr(deposit.id, targetNow > 0 ? targetNow : undefined);
      setDeposit(updated);
      showSuccess('Đã tạo mã VietQR thu thêm phần cọc còn thiếu.');
    } catch (err: any) {
      showError(err?.message || 'Không tạo được mã QR thu thêm.');
    } finally {
      setTopupLoading(false);
    }
  };

  const handleConfirmDestructive = async () => {
    if (!deposit || !confirmKind) return;
    setActionLoading(true);
    try {
      if (confirmKind === 'forfeit') {
        await forfeitReservationDeposit(deposit.id);
        showSuccess('Đã chốt mất cọc và mở lại phòng trống.');
      } else {
        await cancelDeposit(deposit.id);
        showSuccess('Đã hủy phiếu cọc và trả phòng về trạng thái trống.');
      }
      setConfirmKind(null);
      await fetchDetail({ forceRefresh: true });
    } catch (err: any) {
      showError(err?.message || 'Không thể cập nhật phiếu cọc.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConvertToContract = () => {
    if (!deposit) return;
    const qs = [
      `room_id=${encodeURIComponent(deposit.room_id)}`,
      `deposit_id=${encodeURIComponent(deposit.id)}`,
      `tenant_name=${encodeURIComponent(deposit.tenant_name || '')}`,
      deposit.tenant_phone ? `tenant_phone=${encodeURIComponent(deposit.tenant_phone)}` : '',
    ]
      .filter(Boolean)
      .join('&');
    router.push(`/contract/new?${qs}` as any);
  };

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: 'Phiếu cọc QR' }} />
        <View style={styles.container}>
          <DetailScreenSkeleton />
        </View>
      </>
    );
  }

  if (!deposit) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: 'Phiếu cọc QR' }} />
        <DataErrorState
          title={loadError ? 'Chưa tải được phiếu cọc' : 'Không tìm thấy phiếu cọc'}
          message={loadError || 'Phiếu cọc có thể đã bị xóa hoặc bạn không có quyền truy cập.'}
          onRetry={() => fetchDetail({ forceRefresh: true })}
        />
      </>
    );
  }

  const paid = depositPaidAmount(deposit);
  const target = depositTargetAmount(deposit);
  const remaining = Math.max(0, target - paid);
  const pct = target > 0 ? Math.min(100, Math.round((paid / target) * 100)) : paid > 0 ? 100 : 0;
  const st = String(deposit.status || '').toLowerCase();
  const isClosed = ['transferred', 'forfeited', 'refunded', 'cancelled'].includes(st);
  const isHolding = st === 'holding' || st === 'held';
  const payableNow = payView?.amount || 0;
  const qrSrc = payView?.qrUrl || payView?.staticQrUrl || '';

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: `Phiếu cọc ${deposit.room_name || ''}`.trim(),
        }}
      />
      <TopLoadingBar visible={revalidating && !refreshing} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void fetchDetail({ forceRefresh: true });
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Capturable VietQR Voucher (always crisp printable white for Zalo PNG share) */}
        <View ref={voucherRef} collapsable={false} style={styles.voucherCard}>
          <View style={styles.voucherHeader}>
            <View style={styles.voucherHeaderLeft}>
              <Text style={styles.voucherBrand}>TRỌCARE · PHIẾU ĐẶT CỌC</Text>
              <Text style={styles.voucherRoom}>
                Phòng {deposit.room_name || '—'}
                {deposit.facility_name ? ` · ${deposit.facility_name}` : ''}
              </Text>
            </View>
            <StatusBadge status={deposit.status} type="deposit" />
          </View>

          <View style={styles.divider} />

          {/* Tenant + Progress */}
          <View style={styles.infoGrid}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Khách đặt cọc</Text>
              <Text style={styles.infoValue}>{deposit.tenant_name}</Text>
            </View>
            {deposit.tenant_phone ? (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Số điện thoại</Text>
                <Text style={[styles.infoValue, Typography.tabularNums]}>{deposit.tenant_phone}</Text>
              </View>
            ) : null}
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Hình thức</Text>
              <Text style={styles.infoValue}>
                {deposit.deposit_mode === 'partial' ? 'Cọc giữ chỗ 1 phần' : 'Cọc đầy đủ'}
              </Text>
            </View>
            {deposit.hold_until ? (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Giữ phòng đến</Text>
                <Text style={[styles.infoValue, Typography.tabularNums]}>{formatDateVN(deposit.hold_until)}</Text>
              </View>
            ) : null}
          </View>

          {/* Financial Progress */}
          <View style={styles.progressBox}>
            <View style={styles.progressHeader}>
              <Text style={styles.progressLabel}>Tiến độ tiền cọc</Text>
              <Text style={styles.progressPct}>{pct}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${pct}%`,
                    backgroundColor: pct >= 100 ? LIGHT_COLORS.success : LIGHT_COLORS.primary,
                  },
                ]}
              />
            </View>
            <View style={styles.progressAmounts}>
              <View>
                <Text style={styles.miniLabel}>Đã thu</Text>
                <Text style={[styles.miniMoney, { color: LIGHT_COLORS.successDark }]}>
                  {formatMoney(paid)}
                </Text>
              </View>
              <View style={styles.alignRight}>
                <Text style={styles.miniLabel}>Mục tiêu đủ cọc</Text>
                <Text style={styles.miniMoney}>{formatMoney(target)}</Text>
              </View>
            </View>
            {remaining > 0 && !isClosed ? (
              <Text style={styles.remainingHint}>
                Còn thiếu {formatMoney(remaining)} để đủ cọc hợp đồng.
              </Text>
            ) : null}
          </View>

          {/* Active VietQR Block */}
          {!isClosed && payableNow > 0 ? (
            <VietQrCard
              title="Chuyển cọc"
              amount={payableNow}
              qrUrl={qrSrc}
              bankLabel={payView?.hasAccount ? bankLabel(payView.bankId) : undefined}
              accountNo={payView?.hasAccount ? payView.accountNo : undefined}
              accountName={payView?.hasAccount ? payView.accountName : undefined}
              transferContent={payView?.hasAccount ? payView.content : undefined}
              liveStatusText={shouldPoll ? 'Tự động cập nhật khi khách chuyển khoản' : undefined}
              onCopy={copyValue}
            />
          ) : null}

          {deposit.note ? (
            <View style={styles.noteBox}>
              <Text style={styles.noteLabel}>Ghi chú</Text>
              <Text style={styles.noteText}>{deposit.note}</Text>
            </View>
          ) : null}
        </View>

        {/* Primary Lifecycle Actions */}
        {!isClosed ? (
          <Card style={styles.actionsCard}>
            <Text style={styles.sectionTitle}>Thao tác phiếu cọc</Text>

            {payableNow > 0 || remaining > 0 ? (
              <Button
                title={`Xác nhận đã thu ${formatMoney(payableNow > 0 ? payableNow : remaining)}`}
                variant="success"
                size="md"
                fullWidth
                onPress={openManualPayModal}
                icon={<AppIcon name="checkmark-circle-outline" size={19} color={colors.textWhite} />}
              />
            ) : null}

            {isHolding && remaining > 0 && payableNow === 0 ? (
              <Button
                title={`Tạo QR thu thêm ${formatMoney(remaining)}`}
                variant="soft-primary"
                size="md"
                fullWidth
                loading={topupLoading}
                onPress={handleRequestTopupQr}
                icon={<AppIcon name="qr-code-outline" size={19} color={colors.primaryDark} />}
              />
            ) : null}

            {isHolding ? (
              <Button
                title="Lập hợp đồng vào ở ngay"
                variant={payableNow > 0 || remaining > 0 ? 'soft-primary' : 'primary'}
                size="md"
                fullWidth
                onPress={handleConvertToContract}
                icon={
                  <AppIcon                    name="document-text-outline"
                    size={19}
                    color={payableNow > 0 || remaining > 0 ? colors.primaryDark : colors.textWhite}
                  />
                }
              />
            ) : null}

            <View style={styles.destructiveRow}>
              {paid > 0 && isHolding ? (
                <Button
                  title="Khách bỏ cọc (Mất cọc)"
                  variant="danger-outline"
                  size="sm"
                  fullWidth
                  onPress={() => setConfirmKind('forfeit')}
                  icon={<AppIcon name="close-circle-outline" size={17} color={colors.dangerDark} />}
                />
              ) : null}
              {paid === 0 && st === 'pending' ? (
                <Button
                  title="Hủy phiếu cọc"
                  variant="danger-outline"
                  size="sm"
                  fullWidth
                  onPress={() => setConfirmKind('cancel')}
                  icon={<AppIcon name="trash-outline" size={17} color={colors.dangerDark} />}
                />
              ) : null}
            </View>
          </Card>
        ) : null}

        {deposit.contract_id ? (
          <Button
            title="Xem hợp đồng đã lập"
            variant="soft-primary"
            size="md"
            fullWidth
            onPress={() => router.push(`/contract/${deposit.contract_id}` as any)}
            icon={<AppIcon name="document-text-outline" size={18} color={colors.primaryDark} />}
          />
        ) : null}

        {/* Deposit Transactions Ledger */}
        {Array.isArray(deposit.transactions) && deposit.transactions.length > 0 ? (
          <Card style={styles.ledgerCard}>
            <Text style={styles.sectionTitle}>Lịch sử thu cọc ({deposit.transactions.length})</Text>
            {deposit.transactions.map((tx, idx) => (
              <View
                key={tx.id || idx}
                style={[styles.txRow, idx > 0 && styles.txRowBorder]}
              >
                <View style={styles.txInfo}>
                  <Text style={styles.txDesc} numberOfLines={2}>
                    {tx.description || 'Thu tiền cọc'}
                  </Text>
                  <Text style={styles.txMeta}>
                    {formatDateVN(tx.date)}
                    {tx.wallet_name ? ` · ${tx.wallet_name}` : ''}
                    {tx.source === 'sepay' ? ' · SePay tự động' : ''}
                  </Text>
                </View>
                <Text style={styles.txAmount}>+{formatMoney(tx.amount)}</Text>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>

      {/* Sticky 0-Scroll Share & Zalo Action Bar */}
      {!isClosed ? (
        <StickyActionFooter style={styles.stickyShareRow}>
          <Button
            title="Chia sẻ ảnh"
            variant="outline"
            size="sm"
            loading={sharingPng}
            onPress={handleSharePng}
            style={styles.flex}
            icon={<AppIcon name="share-outline" size={17} color={colors.textPrimary} />}
          />
          <Button
            title="Gửi Zalo"
            variant="primary"
            size="sm"
            onPress={() => {
              setZaloPhone(deposit.tenant_phone || '');
              setZaloModalOpen(true);
            }}
            style={styles.flex}
            icon={<AppIcon name="paper-plane-outline" size={17} color={colors.textWhite} />}
          />
        </StickyActionFooter>
      ) : null}

      {/* Manual Payment Confirmation Modal */}
      <Modal
        visible={payModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => !paySubmitting && setPayModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => !paySubmitting && setPayModalOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Xác nhận thu tiền cọc</Text>
            <Input
              label="Số tiền thực nhận (₫)"
              required
              keyboardType="numeric"
              value={payAmountText}
              onChangeText={(v) => setPayAmountText(formatCurrencyInput(v))}
              inputStyle={styles.moneyInput}
            />
            <Text style={styles.modalFieldLabel}>Hình thức</Text>
            <View style={styles.methodRow}>
              {(['bank_transfer', 'cash'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setPayMethod(m)}
                  style={[styles.methodChip, payMethod === m && styles.methodChipActive]}
                >
                  <Text
                    style={[
                      styles.methodChipText,
                      payMethod === m && styles.methodChipTextActive,
                    ]}
                  >
                    {m === 'bank_transfer' ? 'Chuyển khoản' : 'Tiền mặt'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.modalFieldLabel, { marginTop: 12 }]}>Ví ghi nhận</Text>
            <View style={styles.walletWrap}>
              {wallets.map((w) => {
                const active = String(w.id) === String(payWalletId);
                return (
                  <Pressable
                    key={w.id}
                    onPress={() => setPayWalletId(w.id)}
                    style={[styles.walletChip, active && styles.walletChipActive]}
                  >
                    <Text
                      style={[styles.walletChipText, active && styles.walletChipTextActive]}
                    >
                      {w.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.modalActions}>
              <Button
                title="Hủy"
                variant="outline"
                size="sm"
                onPress={() => setPayModalOpen(false)}
                disabled={paySubmitting}
                style={styles.flex}
              />
              <Button
                title="Xác nhận thu"
                variant="success"
                size="sm"
                loading={paySubmitting}
                onPress={handleConfirmManualPay}
                style={styles.flex}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Send Zalo Modal */}
      <Modal
        visible={zaloModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => !sendingZalo && setZaloModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => !sendingZalo && setZaloModalOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Gửi phiếu cọc VietQR qua Zalo</Text>
            <Input
              label="Số điện thoại Zalo của khách"
              required
              keyboardType="phone-pad"
              value={zaloPhone}
              onChangeText={setZaloPhone}
              placeholder="0901234567"
              hint="Hệ thống sẽ đính kèm ảnh phiếu cọc & mã VietQR."
            />
            <View style={styles.modalActions}>
              <Button
                title="Hủy"
                variant="outline"
                size="sm"
                onPress={() => setZaloModalOpen(false)}
                disabled={sendingZalo}
                style={styles.flex}
              />
              <Button
                title="Gửi Zalo"
                variant="primary"
                size="sm"
                loading={sendingZalo}
                onPress={handleSendZalo}
                style={styles.flex}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog
        visible={confirmKind !== null}
        title={confirmKind === 'forfeit' ? 'Xác nhận khách bỏ cọc?' : 'Hủy phiếu cọc này?'}
        message={
          confirmKind === 'forfeit'
            ? `Phòng ${deposit.room_name || ''} sẽ được mở trống lại. Khoản ${formatMoney(paid)} đã thu được giữ nguyên trong sổ quỹ (không hoàn cọc).`
            : `Phiếu cọc chưa thu cho phòng ${deposit.room_name || ''} sẽ bị hủy và phòng quay về trạng thái trống.`
        }
        confirmLabel={confirmKind === 'forfeit' ? 'Chốt mất cọc' : 'Hủy phiếu'}
        variant="danger"
        loading={actionLoading}
        onCancel={() => setConfirmKind(null)}
        onConfirm={handleConfirmDestructive}
      />
    </>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  loadingWrap: { flex: 1, backgroundColor: colors.background, padding: 16, gap: 12 },
  // Capturable printable voucher stays crisp white so Zalo/PNG share always scans cleanly
  voucherCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.border,
    padding: 18,
    gap: 14,
  },
  voucherHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  voucherHeaderLeft: { flex: 1, minWidth: 0 },
  voucherBrand: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: LIGHT_COLORS.primary,
    letterSpacing: 0.4,
  },
  voucherRoom: {
    marginTop: 4,
    fontSize: 18,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  divider: {
    height: 1,
    backgroundColor: LIGHT_COLORS.border,
  },
  infoGrid: { gap: 8 },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  infoLabel: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: LIGHT_COLORS.textMuted,
  },
  infoValue: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.semibold,
    color: LIGHT_COLORS.textPrimary,
    textAlign: 'right',
  },
  progressBox: {
    backgroundColor: LIGHT_COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.border,
    padding: 14,
    gap: 8,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.textSecondary,
  },
  progressPct: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.semibold,
    color: LIGHT_COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    borderRadius: 9999,
    backgroundColor: LIGHT_COLORS.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 9999,
  },
  progressAmounts: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  alignRight: { alignItems: 'flex-end' },
  miniLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.regular,
    color: LIGHT_COLORS.textMuted,
  },
  miniMoney: {
    marginTop: 2,
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  remainingHint: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.warningDark,
  },
  qrBlock: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LIGHT_COLORS.primarySoftBorder,
    backgroundColor: LIGHT_COLORS.primarySoft,
    padding: 14,
    gap: 12,
  },
  qrHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  qrTitle: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.semibold,
    color: LIGHT_COLORS.primaryDark,
  },
  qrAmount: {
    fontSize: 17,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  qrImageWrap: {
    position: 'relative',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 260,
  },
  qrLoadingOverlay: {
    position: 'absolute',
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  qrLoadingText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.textMuted,
  },
  qrImage: {
    width: 240,
    height: 240,
  },
  qrMissingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: LIGHT_COLORS.warningLight,
    borderRadius: 10,
    padding: 12,
  },
  qrMissingText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.warningDark,
  },
  bankDetails: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  bankRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  bankLabel: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: LIGHT_COLORS.textMuted,
  },
  bankVal: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.semibold,
    color: LIGHT_COLORS.textPrimary,
  },
  copyInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codeInline: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.bold,
    color: LIGHT_COLORS.primaryDark,
  },
  livePollNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: LIGHT_COLORS.success,
  },
  livePollText: {
    flex: 1,
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: LIGHT_COLORS.textSecondary,
  },
  noteBox: {
    backgroundColor: LIGHT_COLORS.background,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  noteLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semibold,
    color: LIGHT_COLORS.textMuted,
  },
  noteText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: LIGHT_COLORS.textSecondary,
    lineHeight: 18,
  },
  shareRow: {
    flexDirection: 'row',
    gap: 10,
  },
  stickyShareRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionsCard: { gap: 10 },
  sectionTitle: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  destructiveRow: { marginTop: 2 },
  ledgerCard: { gap: 10 },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
  },
  txRowBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  txInfo: { flex: 1, minWidth: 0 },
  txDesc: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textPrimary,
  },
  txMeta: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  txAmount: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.successDark,
    fontVariant: ['tabular-nums'],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  modalTitle: {
    fontSize: 17,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
    marginBottom: 14,
  },
  modalFieldLabel: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
    marginBottom: 8,
  },
  moneyInput: {
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
    fontSize: 16,
  },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  methodChipText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  methodChipTextActive: {
    fontFamily: Typography.fontFamily.semibold,
    color: colors.primaryDark,
  },
  walletWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  walletChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  walletChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  walletChipText: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  walletChipTextActive: {
    fontFamily: Typography.fontFamily.semibold,
    color: colors.primaryDark,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
});
