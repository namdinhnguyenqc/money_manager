/**
 * TrọCare Mobile — Full Web-Parity Contract Lifecycle Modals
 * 1. RenewContractModal  -> POST /rental/contracts/:id/renew
 * 2. EditContractModal   -> PATCH /rental/contracts/:id
 * 3. CheckoutSettlementModal -> GET /rental/contracts/:id/settlement-preview + POST /rental/contracts/:id/terminate (with settledInvoiceIds)
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import CoTenantsEditor from '@/components/ops/CoTenantsEditor';
import { useAppToast } from '@/components/ui/ToastProvider';
import {
  CheckoutPreview,
  CoTenant,
  ServiceConfig,
  Wallet,
  formatDateVN,
  formatMoney,
  loadCheckoutPreview,
  loadServiceConfigs,
  renewContract,
  terminateContract,
  updateContract,
} from '@/lib/rentalOps';
import { formatCurrencyInput, onlyDigits, parseCurrencyVnd, parseDecimalNumber } from '@/lib/numberInput';
import { addMonthsIso, endOfMonthIso, isoToDisplayVN, parseFlexibleDateToIso } from '@/lib/dateInput';

// ═══════════════════════════════════════════
// 1. Renew Contract Modal
// ═══════════════════════════════════════════

export function RenewContractModal({
  visible,
  contract,
  onClose,
  onRenewed,
}: {
  visible: boolean;
  contract: any;
  onClose: () => void;
  onRenewed: () => void;
}) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();
  const currentEnd = contract?.end_date ? String(contract.end_date).slice(0, 10) : '';

  const [endDate, setEndDate] = useState(() => isoToDisplayVN(addMonthsIso(currentEnd, 6)));
  const [rentText, setRentText] = useState(() => formatCurrencyInput(contract?.rent_amount || 0));
  const [reprice, setReprice] = useState(false);
  const [note, setNote] = useState('');
  const [services, setServices] = useState<ServiceConfig[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible || !contract) return;
    const ce = contract.end_date ? String(contract.end_date).slice(0, 10) : '';
    setEndDate(isoToDisplayVN(addMonthsIso(ce, 6)));
    setRentText(formatCurrencyInput(contract.rent_amount || 0));
    setReprice(false);
    setNote('');
    loadServiceConfigs(true)
      .then((list) => setServices(list.filter((s) => s.active !== false)))
      .catch(() => setServices([]));
  }, [visible, contract]);

  const handleSubmit = async () => {
    const endDateIso = parseFlexibleDateToIso(endDate);
    if (!endDateIso) {
      showError('Ngày kết thúc mới chưa hợp lệ (VD: 30/06/2027).');
      return;
    }
    if (currentEnd && endDateIso <= currentEnd) {
      showError(`Ngày kết thúc mới phải sau ${formatDateVN(currentEnd)}.`);
      return;
    }
    const newRent = parseCurrencyVnd(rentText);
    const rentChanged = newRent > 0 && newRent !== Math.round(Number(contract?.rent_amount || 0));

    setSaving(true);
    try {
      await renewContract(contract.id, {
        endDate: endDateIso,
        rentAmount: rentChanged ? newRent : undefined,
        serviceIds: reprice ? services.map((s) => String(s.id)) : undefined,
        note: note.trim() || undefined,
      });
      showSuccess('Đã gia hạn hợp đồng thành công.');
      onRenewed();
    } catch (err: any) {
      showError(err?.message || 'Không gia hạn được hợp đồng.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => !saving && onClose()}>
      <View style={styles.overlay}>
        <SafeAreaView style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Gia hạn hợp đồng</Text>
            <TouchableOpacity
              onPress={() => !saving && onClose()}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Đóng"
            >
              <AppIcon name="close" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.infoBox}>
              <Text style={styles.infoTitle}>
                Phòng {contract?.room_name} · {contract?.tenant_name}
              </Text>
              <Text style={styles.infoSub}>
                Hạn hiện tại: {currentEnd ? formatDateVN(currentEnd) : 'Chưa đặt'}. Gia hạn giữ nguyên ngày bắt đầu, tiền cọc và chỉ số công tơ.
              </Text>
            </View>

            <View style={styles.presetRow}>
              {[3, 6, 12].map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setEndDate(isoToDisplayVN(addMonthsIso(currentEnd, m)))}
                  style={styles.presetChip}
                >
                  <Text style={styles.presetText}>+{m} tháng</Text>
                </Pressable>
              ))}
            </View>

            <Input
              label="Ngày kết thúc mới (DD/MM/YYYY)"
              required
              value={endDate}
              onChangeText={setEndDate}
              placeholder="30/06/2027"
              clearable
            />
            <Input
              label="Tiền thuê mới / tháng (₫)"
              keyboardType="numeric"
              value={rentText}
              onChangeText={(v) => setRentText(formatCurrencyInput(v))}
              hint="Giữ nguyên nếu không thay đổi giá thuê."
            />

            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <Text style={styles.switchTitle}>Áp dụng lại bảng giá dịch vụ hiện tại</Text>
                <Text style={styles.switchDesc}>
                  Tắt: giữ nguyên giá đã chốt trong hợp đồng. Bật: cập nhật theo {services.length} dịch vụ đang bật.
                </Text>
              </View>
              <Switch
                value={reprice}
                onValueChange={setReprice}
                trackColor={{ false: colors.borderStrong, true: colors.primary }}
                thumbColor="#FFFFFF"
                {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
              />
            </View>

            <Input
              label="Ghi chú gia hạn (tùy chọn)"
              value={note}
              onChangeText={setNote}
              placeholder="Ví dụ: Khách đồng ý gia hạn thêm 1 năm..."
              multiline
            />

            <Button
              title="Xác nhận gia hạn"
              variant="primary"
              size="md"
              fullWidth
              loading={saving}
              onPress={handleSubmit}
            />
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

// ═══════════════════════════════════════════
// 2. Edit Contract Modal (Full PATCH parity)
// ═══════════════════════════════════════════

export function EditContractModal({
  visible,
  contract,
  onClose,
  onSaved,
}: {
  visible: boolean;
  contract: any;
  onClose: () => void;
  onSaved: () => void;
}) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();
  const [services, setServices] = useState<ServiceConfig[]>([]);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [tenantIdCard, setTenantIdCard] = useState('');
  const [tenantEmail, setTenantEmail] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [depositText, setDepositText] = useState('');
  const [occupantCount, setOccupantCount] = useState('1');
  const [note, setNote] = useState('');
  const [coTenants, setCoTenants] = useState<CoTenant[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible || !contract) return;
    setTenantName(contract.tenant_name || '');
    setTenantPhone(contract.tenant_phone || '');
    setTenantIdCard(contract.tenant_id_card || '');
    setTenantEmail(contract.tenant_email || '');
    setStartDate(contract.start_date ? isoToDisplayVN(String(contract.start_date).slice(0, 10)) : '');
    setEndDate(contract.end_date ? isoToDisplayVN(String(contract.end_date).slice(0, 10)) : '');
    setDepositText(formatCurrencyInput(contract.deposit_amount ?? contract.contract_deposit ?? 0));
    setOccupantCount(String(contract.occupant_count || 1));
    setNote(contract.note || '');
    setCoTenants(Array.isArray(contract.co_tenants) ? contract.co_tenants : []);
    setSelectedServiceIds(
      (contract.applied_services_snapshot || []).map((s: any) => String(s.service_id)),
    );
    loadServiceConfigs(true)
      .then((list) => setServices(list))
      .catch(() => setServices([]));
  }, [visible, contract]);

  const toggleService = (sid: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid],
    );
  };

  const handleSubmit = async () => {
    if (!tenantName.trim()) {
      showError('Vui lòng nhập họ tên khách đứng tên.');
      return;
    }
    const cleanPhone = onlyDigits(tenantPhone).replace(/^84(?=\d{9}$)/, '0');
    if (cleanPhone && !/^0\d{9}$/.test(cleanPhone)) {
      showError('Số điện thoại phải gồm 10 chữ số Việt Nam.');
      return;
    }
    const startIso = parseFlexibleDateToIso(startDate);
    if (!startIso) {
      showError('Ngày bắt đầu chưa hợp lệ (VD: 01/01/2026).');
      return;
    }
    let endIso: string | null = null;
    if (endDate.trim()) {
      const parsedEnd = parseFlexibleDateToIso(endDate);
      if (!parsedEnd) {
        showError('Ngày kết thúc chưa hợp lệ (VD: 31/12/2026).');
        return;
      }
      endIso = parsedEnd;
    }
    setSaving(true);
    try {
      await updateContract(contract.id, {
        tenantName: tenantName.trim(),
        tenantPhone: cleanPhone,
        tenantEmail: tenantEmail.trim(),
        tenantIdCard: tenantIdCard.trim(),
        startDate: startIso,
        endDate: endIso,
        deposit: parseCurrencyVnd(depositText),
        occupantCount: Math.max(1, Math.round(Number(occupantCount) || 1)),
        note: note.trim(),
        coTenants,
        serviceIds: selectedServiceIds,
      });
      showSuccess('Đã cập nhật hợp đồng thành công.');
      onSaved();
    } catch (err: any) {
      showError(err?.message || 'Không thể cập nhật hợp đồng.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => !saving && onClose()}>
      <View style={styles.overlay}>
        <SafeAreaView style={[styles.sheet, { height: '90%' }]}>
          <View style={styles.header}>
            <Text style={styles.title}>Sửa hợp đồng · Phòng {contract?.room_name}</Text>
            <TouchableOpacity
              onPress={() => !saving && onClose()}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Đóng"
            >
              <AppIcon name="close" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <Text style={styles.groupTitle}>Thông tin khách đứng tên</Text>
            <Input label="Họ tên khách" required value={tenantName} onChangeText={setTenantName} />
            <Input label="Số điện thoại Zalo" keyboardType="phone-pad" value={tenantPhone} onChangeText={setTenantPhone} />
            <Input label="CCCD / CMND" keyboardType="numeric" value={tenantIdCard} onChangeText={setTenantIdCard} />
            <Input label="Email (tùy chọn)" keyboardType="email-address" value={tenantEmail} onChangeText={setTenantEmail} />

            <Text style={styles.groupTitle}>Điều khoản & Tiền cọc</Text>
            <View style={styles.row2}>
              <View style={styles.flex}>
                <Input label="Ngày bắt đầu" value={startDate} onChangeText={setStartDate} placeholder="DD/MM/YYYY" clearable />
              </View>
              <View style={styles.flex}>
                <Input label="Ngày kết thúc" value={endDate} onChangeText={setEndDate} placeholder="DD/MM/YYYY" clearable />
              </View>
            </View>
            <View style={styles.row2}>
              <View style={styles.flex}>
                <Input
                  label="Tiền cọc (₫)"
                  keyboardType="numeric"
                  value={depositText}
                  onChangeText={(v) => setDepositText(formatCurrencyInput(v))}
                />
              </View>
              <View style={{ width: 110 }}>
                <Input label="Số người ở" keyboardType="numeric" value={occupantCount} onChangeText={setOccupantCount} />
              </View>
            </View>

            <CoTenantsEditor
              items={coTenants}
              onChange={setCoTenants}
              onSuggestedOccupantCount={(suggested) => setOccupantCount(String(suggested))}
            />

            {services.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Text style={styles.groupTitle}>Dịch vụ áp dụng</Text>
                <View style={styles.chipWrap}>
                  {services.map((s) => {
                    const active = selectedServiceIds.includes(String(s.id));
                    return (
                      <Pressable
                        key={s.id}
                        onPress={() => toggleService(String(s.id))}
                        style={[styles.serviceChip, active && styles.serviceChipActive]}
                      >
                        <AppIcon                          name={active ? 'checkbox' : 'square-outline'}
                          size={16}
                          color={active ? colors.primary : colors.textMuted}
                        />
                        <Text style={[styles.serviceChipText, active && styles.serviceChipTextActive]}>
                          {s.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <Input label="Ghi chú nội bộ" value={note} onChangeText={setNote} multiline />

            <Button
              title="Lưu thay đổi hợp đồng"
              variant="primary"
              size="md"
              fullWidth
              loading={saving}
              onPress={handleSubmit}
            />
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

// ═══════════════════════════════════════════
// 3. Full Move-Out Checkout Settlement Modal
// ═══════════════════════════════════════════

type ChargeMode = 'prorate' | 'full' | 'none';

export function CheckoutSettlementModal({
  visible,
  contract,
  wallets,
  onClose,
  onTerminated,
}: {
  visible: boolean;
  contract: any;
  wallets: Wallet[];
  onClose: () => void;
  onTerminated: () => void;
}) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useAppToast();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [moveOutDate, setMoveOutDate] = useState(isoToDisplayVN(todayIso));
  const [preview, setPreview] = useState<CheckoutPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [rentMode, setRentMode] = useState<ChargeMode>('prorate');
  const [elecNew, setElecNew] = useState('');
  const [waterNew, setWaterNew] = useState('');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [extraLabel, setExtraLabel] = useState('');
  const [extraAmountText, setExtraAmountText] = useState('');
  const [forfeitDeposit, setForfeitDeposit] = useState(false);
  const [roundToThousand, setRoundToThousand] = useState(true);
  const [refundMethod, setRefundMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Tiền mặt');
  const [walletId, setWalletId] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const moveOutIso = useMemo(() => parseFlexibleDateToIso(moveOutDate) || todayIso, [moveOutDate, todayIso]);

  useEffect(() => {
    if (!visible || !contract) return;
    setMoveOutDate(isoToDisplayVN(todayIso));
    setElecNew('');
    setWaterNew('');
    setExtraLabel('');
    setExtraAmountText('');
    setForfeitDeposit(false);
    setRoundToThousand(true);
    setNote('');
    if (wallets.length > 0) setWalletId((prev) => prev || wallets[0].id);
  }, [visible, contract, wallets, todayIso]);

  useEffect(() => {
    if (!visible || !contract?.id || !/^\d{4}-\d{2}-\d{2}$/.test(moveOutIso)) return;
    let cancelled = false;
    setLoadingPreview(true);
    setPreviewError('');
    loadCheckoutPreview(contract.id, moveOutIso)
      .then((res) => {
        if (cancelled) return;
        setPreview(res);
        setRentMode(res.rent.alreadyInvoiced ? 'full' : 'prorate');
        setSelectedInvoiceIds((res.unpaidInvoices || []).map((i) => String(i.id)));
      })
      .catch((err: any) => {
        if (cancelled) return;
        setPreviewError(err?.message || 'Không tính được quyết toán trả phòng.');
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, contract?.id, moveOutIso]);

  const calc = useMemo(() => {
    if (!preview) {
      const fallbackDep = Number(contract?.deposit_amount || 0);
      return {
        deposit: fallbackDep,
        rentCharge: 0,
        rentRefund: 0,
        elecCharge: 0,
        waterCharge: 0,
        unpaidCharge: 0,
        extraCharge: 0,
        totalCharges: 0,
        refundToTenant: fallbackDep,
        tenantMustPay: 0,
      };
    }

    const deposit = Number(preview.deposit || 0);
    const rentBase =
      rentMode === 'full'
        ? preview.rent.monthlyRent
        : rentMode === 'prorate'
        ? preview.rent.proratedAmount
        : 0;
    const invoicedRent = Number(preview.rent.invoicedAmount || 0);
    const rentDelta = Math.round(rentBase - invoicedRent);
    const rentCharge = Math.max(0, rentDelta);
    const rentRefund = Math.max(0, -rentDelta);

    let elecCharge = 0;
    if (preview.meters.electricity && elecNew.trim() !== '') {
      const reading = parseDecimalNumber(elecNew, preview.meters.electricity.lastReading);
      if (reading >= preview.meters.electricity.lastReading) {
        elecCharge = Math.round(
          (reading - preview.meters.electricity.lastReading) * preview.meters.electricity.unitPrice,
        );
      }
    }

    let waterCharge = 0;
    if (preview.meters.water && waterNew.trim() !== '') {
      const reading = parseDecimalNumber(waterNew, preview.meters.water.lastReading);
      if (reading >= preview.meters.water.lastReading) {
        waterCharge = Math.round(
          (reading - preview.meters.water.lastReading) * preview.meters.water.unitPrice,
        );
      }
    }

    const unpaidCharge = (preview.unpaidInvoices || [])
      .filter((inv) => selectedInvoiceIds.includes(String(inv.id)))
      .reduce((sum, inv) => sum + Number(inv.remaining || 0), 0);

    const extraCharge = parseCurrencyVnd(extraAmountText, { allowNegative: true });
    const extraAddition = Math.max(0, extraCharge);
    const extraDiscount = Math.max(0, -extraCharge);
    const totalCharges = rentCharge + elecCharge + waterCharge + unpaidCharge + extraAddition;
    const rawNet = forfeitDeposit
      ? -totalCharges
      : deposit + rentRefund + extraDiscount - totalCharges;
    const applyRound = (val: number) => (roundToThousand ? Math.round(val / 1000) * 1000 : Math.round(val));
    const rawRefund = Math.max(0, rawNet);
    const rawPay = Math.max(0, -rawNet);

    return {
      deposit,
      rentCharge,
      rentRefund,
      elecCharge,
      waterCharge,
      unpaidCharge,
      extraCharge,
      totalCharges,
      rawRefund,
      rawPay,
      refundToTenant: applyRound(rawRefund),
      tenantMustPay: applyRound(rawPay),
    };
  }, [
    preview,
    contract?.deposit_amount,
    rentMode,
    elecNew,
    waterNew,
    selectedInvoiceIds,
    extraAmountText,
    forfeitDeposit,
    roundToThousand,
  ]);

  const handleShareCheckoutPreview = async () => {
    const lines = [
      `BẢNG QUYẾT TOÁN TRẢ PHÒNG ${contract?.room_name || ''}`,
      `Khách thuê: ${contract?.tenant_name || '—'}`,
      `Ngày trả phòng: ${isoToDisplayVN(moveOutIso)}`,
      '--------------------',
      `• Tiền cọc đang giữ: ${formatMoney(calc.deposit)}${forfeitDeposit ? ' (Bỏ cọc · không hoàn)' : ''}`,
      ...(calc.rentRefund > 0 && !forfeitDeposit ? [`• Hoàn tiền phòng đã thu dư: +${formatMoney(calc.rentRefund)}`] : []),
      ...(calc.rentCharge > 0 ? [`• Tiền phòng phát sinh: −${formatMoney(calc.rentCharge)}`] : []),
      ...(calc.elecCharge > 0 ? [`• Tiền điện chốt sổ: −${formatMoney(calc.elecCharge)}`] : []),
      ...(calc.waterCharge > 0 ? [`• Tiền nước chốt sổ: −${formatMoney(calc.waterCharge)}`] : []),
      ...(calc.unpaidCharge > 0 ? [`• Hóa đơn cũ còn nợ: −${formatMoney(calc.unpaidCharge)}`] : []),
      ...(calc.extraCharge > 0 ? [`• ${extraLabel.trim() || 'Khấu trừ vệ sinh/hư hỏng'}: −${formatMoney(calc.extraCharge)}`] : []),
      '--------------------',
      calc.tenantMustPay > 0
        ? `=> KHÁCH CẦN ĐÓNG THÊM: ${formatMoney(calc.tenantMustPay)}`
        : `=> HOÀN TRẢ LẠI CHO KHÁCH: ${formatMoney(calc.refundToTenant)}`,
    ];
    try {
      await Share.share({
        title: `Quyết toán phòng ${contract?.room_name || ''}`,
        message: lines.join('\n'),
      });
    } catch {
      showError('Không mở được bảng chia sẻ trên thiết bị này.');
    }
  };

  const toggleInvoice = (invId: string) => {
    setSelectedInvoiceIds((prev) =>
      prev.includes(invId) ? prev.filter((x) => x !== invId) : [...prev, invId],
    );
  };

  const handleConfirmCheckout = async () => {
    if (!walletId && wallets.length > 0) {
      showError('Vui lòng chọn ví xử lý hoàn cọc / quyết toán.');
      return;
    }
    setSubmitting(true);
    try {
      const detailParts = [
        note.trim() || `Quyết toán trả phòng ${contract.room_name} (${isoToDisplayVN(moveOutIso)})`,
        forfeitDeposit ? 'Khách vi phạm / bỏ cọc (không hoàn cọc)' : '',
        extraLabel.trim() && calc.extraCharge !== 0
          ? `${extraLabel.trim()}: ${formatMoney(calc.extraCharge)}`
          : '',
      ].filter(Boolean);

      await terminateContract(contract, {
        refundAmount: calc.refundToTenant,
        refundDate: moveOutIso,
        refundMethod,
        note: detailParts.join(' · '),
        walletId: walletId || undefined,
        settlementAmount: calc.tenantMustPay,
        settlementWalletId: walletId || undefined,
        settlementStatus: calc.tenantMustPay > 0 ? 'collected' : undefined,
        settledInvoiceIds: selectedInvoiceIds,
      });
      showSuccess('Đã quyết toán trả phòng và hoàn tất hợp đồng.');
      onTerminated();
    } catch (err: any) {
      showError(err?.message || 'Quyết toán trả phòng thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => !submitting && onClose()}>
      <View style={styles.overlay}>
        <SafeAreaView style={[styles.sheet, { height: '90%' }]}>
          <View style={styles.header}>
            <Text style={styles.title}>Quyết toán trả phòng · {contract?.room_name}</Text>
            <TouchableOpacity
              onPress={() => !submitting && onClose()}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Đóng"
            >
              <AppIcon name="close" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={styles.groupTitle}>Ngày khách trả phòng</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Pressable
                  onPress={() => setMoveOutDate(isoToDisplayVN(todayIso))}
                  style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.primarySoft }}
                >
                  <Text style={{ fontSize: 11.5, fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark }}>
                    Hôm nay
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setMoveOutDate(isoToDisplayVN(endOfMonthIso()))}
                  style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.surfaceMuted }}
                >
                  <Text style={{ fontSize: 11.5, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary }}>
                    Cuối tháng
                  </Text>
                </Pressable>
              </View>
            </View>
            <Input
              value={moveOutDate}
              onChangeText={setMoveOutDate}
              placeholder="DD/MM/YYYY (VD: 24/12/2026)"
            />

            {loadingPreview ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadingText}>Đang tính quyết toán từ máy chủ...</Text>
              </View>
            ) : previewError ? (
              <View style={styles.warnBox}>
                <Text style={styles.warnText}>{previewError}</Text>
              </View>
            ) : preview ? (
              <>
                {preview.depositMismatch ? (
                  <View style={styles.warnBox}>
                    <AppIcon name="warning-outline" size={18} color={colors.warningDark} />
                    <Text style={styles.warnText}>
                      Tiền cọc thực giữ trên sổ ({formatMoney(preview.deposit)}) khác mức ghi trên hợp đồng ({formatMoney(preview.contractDeposit || 0)}). Hệ thống hoàn theo số thực giữ.
                    </Text>
                  </View>
                ) : null}

                {/* Rent charge mode */}
                <View style={styles.panelBox}>
                  <View style={styles.panelRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.panelTitle}>
                        {calc.rentRefund > 0
                          ? `Hoàn tiền phòng ở dư (${preview.rent.daysInMonth - preview.rent.stayedDays}/${preview.rent.daysInMonth} ngày)`
                          : `Tiền phòng tháng trả (${preview.rent.stayedDays}/${preview.rent.daysInMonth} ngày)`}
                      </Text>
                      {preview.rent.alreadyInvoiced && Number(preview.rent.invoicedAmount || 0) > 0 ? (
                        <Text style={styles.infoSub}>
                          Đã lập hóa đơn tháng này: {formatMoney(preview.rent.invoicedAmount)}
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      style={[
                        styles.panelMoney,
                        calc.rentRefund > 0 && { color: colors.successDark },
                      ]}
                    >
                      {calc.rentRefund > 0 ? `+${formatMoney(calc.rentRefund)}` : formatMoney(calc.rentCharge)}
                    </Text>
                  </View>
                  <View style={styles.presetRow}>
                    {([
                      ['prorate', preview.rent.alreadyInvoiced ? 'Hoàn ngày dư' : 'Theo ngày ở'],
                      ['full', preview.rent.alreadyInvoiced ? 'Giữ trọn tháng' : 'Trọn tháng'],
                      ['none', preview.rent.alreadyInvoiced ? 'Hoàn cả tháng' : 'Miễn'],
                    ] as Array<[ChargeMode, string]>).map(([m, label]) => (
                      <Pressable
                        key={m}
                        onPress={() => setRentMode(m)}
                        style={[styles.modeChip, rentMode === m && styles.modeChipActive]}
                      >
                        <Text style={[styles.modeChipText, rentMode === m && styles.modeChipTextActive]}>
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                {/* Final Meters */}
                {preview.meters.electricity ? (
                  <Input
                    label={`Chỉ số điện lúc trả (cũ ${preview.meters.electricity.lastReading} · ${formatMoney(preview.meters.electricity.unitPrice)}/${preview.meters.electricity.unit})`}
                    keyboardType="decimal-pad"
                    value={elecNew}
                    onChangeText={setElecNew}
                    placeholder="Bỏ trống nếu đã chốt"
                    hint={calc.elecCharge > 0 ? `Phát sinh thêm: ${formatMoney(calc.elecCharge)}` : undefined}
                  />
                ) : null}

                {preview.meters.water ? (
                  <Input
                    label={`Chỉ số nước lúc trả (cũ ${preview.meters.water.lastReading} · ${formatMoney(preview.meters.water.unitPrice)}/${preview.meters.water.unit})`}
                    keyboardType="decimal-pad"
                    value={waterNew}
                    onChangeText={setWaterNew}
                    placeholder="Bỏ trống nếu đã chốt"
                    hint={calc.waterCharge > 0 ? `Phát sinh thêm: ${formatMoney(calc.waterCharge)}` : undefined}
                  />
                ) : null}

                {/* Unpaid Invoices */}
                {preview.unpaidInvoices.length > 0 ? (
                  <View style={styles.panelBox}>
                    <Text style={styles.panelTitle}>Hóa đơn còn nợ (tick để tất toán luôn)</Text>
                    {preview.unpaidInvoices.map((inv) => {
                      const checked = selectedInvoiceIds.includes(String(inv.id));
                      return (
                        <Pressable
                          key={inv.id}
                          onPress={() => toggleInvoice(String(inv.id))}
                          style={styles.invoiceCheckRow}
                        >
                          <AppIcon                            name={checked ? 'checkbox' : 'square-outline'}
                            size={20}
                            color={checked ? colors.primary : colors.textMuted}
                          />
                          <Text style={styles.invoiceCheckLabel}>
                            Hóa đơn T{inv.month}/{inv.year}
                          </Text>
                          <Text style={styles.panelMoney}>{formatMoney(inv.remaining)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}

                {/* Extra charge / damage / cleaning */}
                <View style={[styles.row2, { alignItems: 'flex-end' }]}>
                  <View style={styles.flex}>
                    <Input
                      label="Khấu trừ cọc (vệ sinh, hư hỏng...)"
                      value={extraLabel}
                      onChangeText={setExtraLabel}
                      placeholder="Sửa cửa, dọn phòng..."
                    />
                  </View>
                  <View style={{ width: 130 }}>
                    <Input
                      label="Số tiền (₫)"
                      keyboardType="numeric"
                      clearable
                      value={extraAmountText}
                      onChangeText={(v) => setExtraAmountText(formatCurrencyInput(v))}
                      placeholder="0"
                    />
                  </View>
                </View>

                {/* Forfeit Deposit Toggle */}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    backgroundColor: forfeitDeposit ? colors.dangerLight : colors.surfaceMuted,
                    borderWidth: 1,
                    borderColor: forfeitDeposit ? colors.dangerBorder : colors.border,
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: forfeitDeposit ? colors.dangerDark : colors.textPrimary }}>
                      Khách bỏ cọc (không hoàn cọc)
                    </Text>
                    <Text style={{ fontSize: 11.5, color: colors.textSecondary, marginTop: 2 }}>
                      Bật nếu khách trả phòng trước hạn không báo trước theo thỏa thuận.
                    </Text>
                  </View>
                  <Switch
                    value={forfeitDeposit}
                    onValueChange={setForfeitDeposit}
                    trackColor={{ false: colors.borderStrong, true: colors.danger }}
                    thumbColor="#FFFFFF"
                    {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                  />
                </View>
              </>
            ) : null}

            {/* Payment Method & Wallet */}
            <Text style={styles.groupTitle}>Hình thức & Ví hoàn cọc / thu thêm</Text>
            <View style={styles.presetRow}>
              {(['Tiền mặt', 'Chuyển khoản'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setRefundMethod(m)}
                  style={[styles.modeChip, refundMethod === m && styles.modeChipActive]}
                >
                  <Text style={[styles.modeChipText, refundMethod === m && styles.modeChipTextActive]}>
                    {m}
                  </Text>
                </Pressable>
              ))}
            </View>

            {wallets.length > 0 ? (
              <View style={styles.chipWrap}>
                {wallets.map((w) => {
                  const active = String(w.id) === String(walletId);
                  return (
                    <Pressable
                      key={w.id}
                      onPress={() => setWalletId(w.id)}
                      style={[styles.serviceChip, active && styles.serviceChipActive]}
                    >
                      <Text style={[styles.serviceChipText, active && styles.serviceChipTextActive]}>
                        {w.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <Input
              label="Ghi chú quyết toán (tùy chọn)"
              value={note}
              onChangeText={setNote}
              placeholder="Ví dụ: Đã bàn giao chìa khóa & hiện trạng phòng..."
            />

            {/* Net Summary */}
            <View style={styles.summaryBox}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Tiền cọc đang giữ</Text>
                <Text style={styles.summaryVal}>
                  {forfeitDeposit ? '0\u00A0₫ (bỏ cọc)' : formatMoney(calc.deposit)}
                </Text>
              </View>
              {calc.rentRefund > 0 && !forfeitDeposit ? (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Hoàn tiền phòng đã thu dư</Text>
                  <Text style={[styles.summaryVal, { color: colors.successDark }]}>
                    +{formatMoney(calc.rentRefund)}
                  </Text>
                </View>
              ) : null}
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Tổng khấu trừ (nợ, điện nước, hư hỏng)</Text>
                <Text style={[styles.summaryVal, { color: colors.dangerDark }]}>
                  −{formatMoney(calc.totalCharges)}
                </Text>
              </View>
              <View style={[styles.summaryRow, { alignItems: 'center', marginTop: 2 }]}>
                <Text style={[styles.summaryLabel, { fontSize: 12 }]}>Làm tròn đến hàng nghìn</Text>
                <Switch
                  value={roundToThousand}
                  onValueChange={setRoundToThousand}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                  {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                />
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryRow}>
                <Text style={styles.summaryNetLabel}>
                  {calc.tenantMustPay > 0 ? 'Khách cần đóng thêm' : 'Hoàn trả lại cho khách'}
                </Text>
                <Text
                  style={[
                    styles.summaryNetVal,
                    { color: calc.tenantMustPay > 0 ? colors.dangerDark : colors.successDark },
                  ]}
                >
                  {formatMoney(calc.tenantMustPay > 0 ? calc.tenantMustPay : calc.refundToTenant)}
                </Text>
              </View>
            </View>

            <View style={{ gap: 10 }}>
              <Button
                title="Gửi Zalo cho khách xem trước"
                variant="soft-primary"
                size="md"
                fullWidth
                onPress={handleShareCheckoutPreview}
                icon={<AppIcon name="chatbubble-ellipses-outline" size={18} color={colors.primaryDark} />}
              />
              <Button
                title="Xác nhận quyết toán & Trả phòng"
                variant="success"
                size="md"
                fullWidth
                loading={submitting}
                onPress={handleConfirmCheckout}
                icon={<AppIcon name="checkmark-circle-outline" size={18} color={colors.textWhite} />}
              />
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: '82%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: 16, paddingBottom: 36, gap: 12 },
  infoBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 4,
  },
  infoTitle: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  infoSub: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  presetRow: { flexDirection: 'row', gap: 8 },
  presetChip: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primarySoftBorder,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetText: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark },
  modeChip: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  modeChipText: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  modeChipTextActive: { fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchTitle: { fontSize: 14, fontFamily: Typography.fontFamily.medium, color: colors.textPrimary },
  switchDesc: { marginTop: 2, fontSize: 12, lineHeight: 17, color: colors.textMuted },
  groupTitle: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, marginTop: 4 },
  row2: { flexDirection: 'row', gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  serviceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  serviceChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  serviceChipText: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  serviceChipTextActive: { fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
  loadingText: { fontSize: 13, color: colors.textMuted },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.warningLight,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: 12,
    padding: 12,
  },
  warnText: { flex: 1, fontSize: 12, lineHeight: 17, fontFamily: Typography.fontFamily.medium, color: colors.warningDark },
  panelBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 10,
  },
  panelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  panelTitle: { flex: 1, fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  panelMoney: { fontSize: 14, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  invoiceCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  invoiceCheckLabel: { flex: 1, fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textPrimary },
  summaryBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 8,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontSize: 13, color: colors.textSecondary },
  summaryVal: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  summaryDivider: { height: 1, backgroundColor: colors.border },
  summaryNetLabel: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  summaryNetVal: { fontSize: 18, fontFamily: Typography.fontFamily.bold, fontVariant: ['tabular-nums'] },
});
