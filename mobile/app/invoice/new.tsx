/**
 * TrọCare Mobile — Create Invoice Screen
 * Allows creating a new invoice for a contract, including meter readings (electricity, water),
 * contract services, custom fees, and due date.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Switch,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import StickyActionFooter from '@/components/ui/StickyActionFooter';
import { useAppToast } from '@/components/ui/ToastProvider';
import { CardSkeleton } from '@/components/ui/Skeleton';
import MeterOcrAction from '@/components/invoice/MeterOcrAction';
import {
  loadContract,
  loadContracts,
  loadLatestMeterReadings,
  loadPendingBilling,
  loadPreviousDebt,
  createInvoiceFromInputs,
  previewInvoice,
  type InvoiceDraft,
  type InvoiceInputs,
  currentPeriod,
  formatMoney,
  describeServiceType,
  getServiceUnitLabel,
  loadServiceConfigs,
} from '@/lib/rentalOps';
import { parseCurrencyVnd, parseDecimalNumber } from '@/lib/numberInput';
import { parseFlexibleDateToIso } from '@/lib/dateInput';

export default function NewInvoiceScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [period, setPeriod] = useState(() => currentPeriod());
  const router = useRouter();
  const { showToast, showError, showSuccess } = useAppToast();
  const { contract_id } = useLocalSearchParams<{ contract_id?: string }>();

  // State
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [contracts, setContracts] = useState<any[]>([]);
  const [pendingRoomIds, setPendingRoomIds] = useState<Set<string>>(new Set());
  const [pendingLoaded, setPendingLoaded] = useState(false);
  const [selectedContractId, setSelectedContractId] = useState<string | null>(contract_id || null);
  const [contract, setContract] = useState<any | null>(null);

  const [form, setForm] = useState({
    electricOld: '0',
    electricNew: '0',
    waterOld: '0',
    waterNew: '0',
    dueDate: '',
    note: '',
    previousDebt: '0',
  });

  const [fees, setFees] = useState<Array<{ name: string; amount: string }>>([]);
  const [applyPreviousDebt, setApplyPreviousDebt] = useState(true);
  const [prorateFirstMonthServices, setProrateFirstMonthServices] = useState(false);
  const [skipRent, setSkipRent] = useState(false);

  // 1. Fetch contracts if no contract_id is specified
  useEffect(() => {
    async function init() {
      try {
        setLoading(true);

        // The contract is loaded alongside the service check and the contract
        // list instead of after them.
        const detail = contract_id ? fetchContractDetail(contract_id) : null;
        const [services, data, pendingRooms] = await Promise.all([
          loadServiceConfigs(false),
          loadContracts(),
          loadPendingBilling(period.month, period.year).catch(() => []),
        ]);
        const pendingIds = new Set(pendingRooms.map((r: any) => String(r.id)));
        setPendingRoomIds(pendingIds);
        setPendingLoaded(true);
        if (services.length === 0) {
          Alert.alert(
            'Chưa cấu hình dịch vụ',
            'Bạn chưa cấu hình bảng giá dịch vụ. Vui lòng thiết lập bảng giá dịch vụ trước khi tạo hóa đơn.',
            [
              {
                text: 'Thiết lập ngay',
                onPress: () => router.replace('/services' as any),
              },
              {
                text: 'Quay lại',
                onPress: () => {
                  if (router.canGoBack()) {
                    router.back();
                  } else {
                    router.replace('/(tabs)/settings' as any);
                  }
                },
                style: 'cancel',
              },
            ]
          );
          setLoading(false);
          return;
        }

        const active = data
          .filter((c: any) => c.status === 'active' || c.status === 'expiring_soon')
          .sort((a: any, b: any) => {
            const aPending = pendingIds.has(String(a.room_id)) ? 0 : 1;
            const bPending = pendingIds.has(String(b.room_id)) ? 0 : 1;
            return aPending - bPending;
          });
        setContracts(active);

        if (detail) {
          await detail;
        } else if (active.length > 0) {
          // Pre-select first unbilled contract if none provided
          setSelectedContractId(active[0].id);
          await fetchContractDetail(active[0].id);
        } else {
          setLoading(false);
        }
      } catch (e: any) {
        showToast(e?.message || 'Không tải được danh sách hợp đồng.', 'error');
        setLoading(false);
      }
    }
    init();
  }, [contract_id]);

  // Keep unbilled-room badges & previous debt synced when user steps billing period
  useEffect(() => {
    let active = true;
    loadPendingBilling(period.month, period.year)
      .then((pendingRooms) => {
        if (!active) return;
        const pendingIds = new Set(pendingRooms.map((r: any) => String(r.id)));
        setPendingRoomIds(pendingIds);
        setPendingLoaded(true);
        setContracts((prev) =>
          [...prev].sort((a: any, b: any) => {
            const aPending = pendingIds.has(String(a.room_id)) ? 0 : 1;
            const bPending = pendingIds.has(String(b.room_id)) ? 0 : 1;
            return aPending - bPending;
          }),
        );
      })
      .catch(() => {});

    if (contract?.room_id) {
      loadPreviousDebt(contract.room_id, period.month, period.year)
        .then((prevDebt) => {
          if (!active) return;
          setForm((prev) => ({ ...prev, previousDebt: String(prevDebt || 0) }));
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [period.month, period.year, contract?.room_id]);

  // Fetch contract detail and latest meter readings
  const fetchContractDetail = async (id: string) => {
    try {
      setLoading(true);
      const c = await loadContract(id);
      if (!c) {
        throw new Error('Không tìm thấy hợp đồng.');
      }
      // Leave dueDate blank by default so backend applies owner's invoice_due_day setting (exact web parity)
      setForm((prev) => ({
        ...prev,
        dueDate: '',
      }));

      // Fetch meter readings
      const [readings, previousDebt] = await Promise.all([
        loadLatestMeterReadings(c.room_id),
        loadPreviousDebt(c.room_id, period.month, period.year),
      ]);
      const services = c.applied_services_snapshot || [];

      const elecMetered = services.some(
        (s: any) =>
          (s.category === 'electricity' || /điện|dien|electric/i.test(String(s.name || ''))) &&
          ['meter', 'metered'].includes(String(s.type || '').toLowerCase()),
      );
      const waterMetered = services.some(
        (s: any) =>
          (s.category === 'water' || /nước|nuoc|water/i.test(String(s.name || ''))) &&
          ['meter', 'metered'].includes(String(s.type || '').toLowerCase()),
      );

      setForm((prev) => ({
        ...prev,
        electricOld: elecMetered ? String(readings.elec_old || c.electric_start || 0) : '',
        electricNew: elecMetered ? String(readings.elec_old || c.electric_start || 0) : '',
        waterOld: waterMetered ? String(readings.water_old || c.water_start || 0) : '',
        waterNew: waterMetered ? String(readings.water_old || c.water_start || 0) : '',
        previousDebt: String(previousDebt || 0),
      }));
      // Set together with the readings so the first preview already uses
      // them, instead of pricing zero readings and then pricing again.
      setContract(c);
    } catch (e: any) {
      showToast(e?.message || 'Lỗi tải chi tiết hợp đồng.', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Select services config
  const appliedServices = contract?.applied_services_snapshot || [];

  // Pricing comes only from the contract's service snapshot. A "typical" rate
  // fallback here silently billed tenants at a price the owner never set, so an
  // unconfigured utility now bills 0 and the screen says so explicitly.
  const electricityFromContract = appliedServices.find((s: any) => s.category === 'electricity');
  const waterFromContract = appliedServices.find((s: any) => s.category === 'water');

  const electricityConfigured = Boolean(electricityFromContract);
  const waterConfigured = Boolean(waterFromContract);

  const electricityService = electricityFromContract || {
    service_id: '0',
    name: 'Tiền điện',
    category: 'electricity',
    type: 'metered',
    applied_unit_price: 0,
    amount: null,
  };

  const waterService = waterFromContract || {
    service_id: '0',
    name: 'Tiền nước',
    category: 'water',
    type: 'metered',
    applied_unit_price: 0,
    amount: null,
  };

  const otherServices = appliedServices.filter(
    (s: any) => s.category !== 'electricity' && s.category !== 'water'
  );

  const electricityIsMetered = ['meter', 'metered'].includes(String(electricityService.type).toLowerCase());
  const waterIsMetered = ['meter', 'metered'].includes(String(waterService.type).toLowerCase());

  // The server prices the invoice (POST /invoices/preview); this screen only
  // shows its draft, so the total here is exactly what gets billed.
  const inputs: InvoiceInputs | null = useMemo(() => {
    if (!contract) return null;
    return {
      contractId: String(contract.id),
      roomId: String(contract.room_id),
      month: period.month,
      year: period.year,
      ...(form.electricOld.trim() !== '' ? { elecOld: parseDecimalNumber(form.electricOld, 0) } : {}),
      ...(form.electricNew.trim() !== '' ? { elecNew: parseDecimalNumber(form.electricNew, 0) } : {}),
      ...(form.waterOld.trim() !== '' ? { waterOld: parseDecimalNumber(form.waterOld, 0) } : {}),
      ...(form.waterNew.trim() !== '' ? { waterNew: parseDecimalNumber(form.waterNew, 0) } : {}),
      applyPreviousDebt,
      prorateFirstMonthServices,
      skipRent,
      extraItems: fees
        .filter((f) => f.name.trim() && parseCurrencyVnd(f.amount, { allowNegative: true }) !== 0)
        // A leading minus makes the line a discount ("giảm trừ").
        .map((f) => ({
          name: f.name.trim(),
          amount: parseCurrencyVnd(f.amount, { allowNegative: true }),
        })),
    };
  }, [
    contract,
    period.month,
    period.year,
    form.electricOld,
    form.electricNew,
    form.waterOld,
    form.waterNew,
    applyPreviousDebt,
    prorateFirstMonthServices,
    skipRent,
    fees,
  ]);

  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [previewing, setPreviewing] = useState(false);
  useEffect(() => {
    if (!inputs) return;
    let cancelled = false;
    setPreviewing(true);
    // Debounce typing, but price the first draft at once.
    const timer = setTimeout(() => {
      previewInvoice(inputs)
        .then((result) => {
          if (cancelled) return;
          setDraft(result);
          setPreviewError('');
        })
        .catch((e: any) => {
          if (!cancelled) setPreviewError(e?.message || 'Không tính được hóa đơn.');
        })
        .finally(() => {
          if (!cancelled) setPreviewing(false);
        });
    }, draft ? 350 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputs]);

  const lineFor = (key: string) => draft?.lines.find((line) => line.key === key);
  const electricLine = draft?.lines.find((line) => line.kind === 'electricity');
  const waterLine = draft?.lines.find((line) => line.kind === 'water');
  const roomLines = (draft?.lines ?? []).filter((line) => line.kind === 'room_service' || line.kind === 'adjustment');
  const computed = {
    electricUsed: electricLine?.usageValue ?? 0,
    waterUsed: waterLine?.usageValue ?? 0,
    electricAmount: electricLine?.amount ?? 0,
    waterAmount: waterLine?.amount ?? 0,
    previousDebt: draft?.previousDebt ?? 0,
    previousCredit: draft?.previousCredit ?? 0,
    rent: draft?.rent.amount ?? 0,
    total: draft?.total ?? 0,
  };

  const handleSubmit = async () => {
    if (!contract) {
      showError('Vui lòng chọn một hợp đồng.', 'Thiếu thông tin');
      return;
    }

    // A meter reading below last period's is allowed; the server bills it at 0.

    let normalizedDueDate: string | undefined;
    if (form.dueDate.trim()) {
      const parsedDue = parseFlexibleDateToIso(form.dueDate);
      if (!parsedDue) {
        showError('Hạn thanh toán chưa hợp lệ (VD: 25/12/2026).', 'Ngày chưa hợp lệ');
        return;
      }
      normalizedDueDate = parsedDue;
    }

    try {
      setSubmitting(true);
      if (!inputs) return;
      // Priced by the server from the same inputs the preview used.
      const invoice = await createInvoiceFromInputs({
        ...inputs,
        dueDate: normalizedDueDate,
        invoiceNote: form.note.trim() || undefined,
      });

      showSuccess('Hóa đơn đã được tạo.', 'Đã tạo hóa đơn');
      router.replace(`/invoice/${invoice.id}`);
    } catch (e: any) {
      showError(e?.message || 'Không tạo được hóa đơn.', 'Tạo hóa đơn chưa thành công');
    } finally {
      setSubmitting(false);
    }
  };

  // From the server's draft, like every other amount on this screen.
  const roomFeeProration = draft?.rent.proration
    ? { billableDays: draft.rent.proration.stayedDays, daysInMonth: draft.rent.proration.daysInMonth }
    : null;

  const handleContractChange = (id: string) => {
    setSelectedContractId(id);
    fetchContractDetail(id);
  };

  const addFeeField = () => {
    setFees([...fees, { name: '', amount: '' }]);
  };

  const removeFeeField = (index: number) => {
    setFees(fees.filter((_, i) => i !== index));
  };

  const updateFee = (index: number, key: 'name' | 'amount', val: string) => {
    setFees(
      fees.map((f, i) => (i === index ? { ...f, [key]: val } : f))
    );
  };

  if (loading && !contract) {
    return (
      <View style={styles.loadingContainer} accessibilityLabel="Đang chuẩn bị hóa đơn">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </View>
    );
  }

  const stepPeriod = (delta: -1 | 1) => {
    setPeriod((prev) => {
      let m = prev.month + delta;
      let y = prev.year;
      if (m < 1) { m = 12; y -= 1; }
      if (m > 12) { m = 1; y += 1; }
      return { month: m, year: y };
    });
  };

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Tạo hóa đơn',
          headerBackTitle: 'Quay lại',
        }}
      />
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* Period Stepper */}
        <Card style={styles.periodCard} padding={10}>
          <TouchableOpacity
            style={styles.periodStepBtn}
            onPress={() => stepPeriod(-1)}
            accessibilityRole="button"
            accessibilityLabel="Tháng trước"
          >
            <AppIcon name="chevron-back" size={18} color={colors.primaryDark} />
          </TouchableOpacity>
          <View style={styles.periodCenter}>
            <AppIcon name="calendar-outline" size={15} color={colors.primary} />
            <Text style={styles.periodLabel}>Kỳ hóa đơn T{period.month}/{period.year}</Text>
          </View>
          <TouchableOpacity
            style={styles.periodStepBtn}
            onPress={() => stepPeriod(1)}
            accessibilityRole="button"
            accessibilityLabel="Tháng sau"
          >
            <AppIcon name="chevron-forward" size={18} color={colors.primaryDark} />
          </TouchableOpacity>
        </Card>

        {contract && pendingLoaded && !pendingRoomIds.has(String(contract.room_id)) ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              backgroundColor: colors.warningLight,
              borderWidth: 1,
              borderColor: colors.warningBorder,
              borderRadius: 14,
              padding: 12,
            }}
          >
            <AppIcon name="alert-circle-outline" size={20} color={colors.warningDark} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontFamily: Typography.fontFamily.bold, color: colors.warningDark }}>
                Phòng {contract.room_name} đã có hóa đơn T{period.month}/{period.year}
              </Text>
              <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.warningDark, marginTop: 2 }}>
                Chuyển sang kỳ tiếp theo hoặc chọn phòng khác để tránh lập trùng.
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => stepPeriod(1)}
              style={{
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.warningBorder,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 9,
              }}
            >
              <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.bold, color: colors.warningDark }}>
                Kỳ sau →
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {contract && (!electricityConfigured || !waterConfigured) && (
          <Card style={styles.warningCard}>
            <Text style={styles.warningTitle}>
              Hợp đồng chưa áp dụng dịch vụ{' '}
              {!electricityConfigured && !waterConfigured
                ? 'điện và nước'
                : !electricityConfigured
                  ? 'điện'
                  : 'nước'}
            </Text>
            <Text style={styles.warningBody}>
              Đơn giá đang để 0 đ vì chưa có cấu hình — hệ thống không tự đặt giá thay bạn. Hãy tạo
              dịch vụ rồi cập nhật hợp đồng để hóa đơn tính đúng.
            </Text>
          </Card>
        )}

        {/* Contract Picker if none specified */}
        {contracts.length > 1 && !contract_id && (
          <Card style={styles.card}>
            <Text style={styles.cardTitle}>Chọn hợp đồng</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerRow}>
              {contracts.map((c) => {
                const isSelected = selectedContractId === c.id;
                const alreadyBilled = pendingLoaded && !pendingRoomIds.has(String(c.room_id));
                return (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.pickerItem, isSelected && styles.pickerItemActive]}
                    onPress={() => handleContractChange(c.id)}
                  >
                    <Text style={[styles.pickerText, isSelected && styles.pickerTextActive]}>
                      Phòng {c.room_name} · {c.tenant_name}
                      {alreadyBilled ? ` (Đã lập T${period.month})` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Card>
        )}

        {contract && (
          <>
            {/* Header info */}
            <Card style={styles.headerCard}>
              <View style={styles.headerInfo}>
                <AppIcon name="receipt-outline" size={24} color={colors.primary} />
                <View>
                  <Text style={styles.roomTitle}>Phòng {contract.room_name}</Text>
                  <Text style={styles.tenantSubtitle}>
                    Khách thuê: {contract.tenant_name} · T{period.month}/{period.year}
                  </Text>
                </View>
              </View>
              <View style={styles.divider} />
              <View style={styles.infoRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.infoLabel}>
                    {roomFeeProration ? 'Tiền phòng tháng đầu' : 'Tiền phòng'}
                  </Text>
                  {roomFeeProration ? (
                    <Text style={styles.prorationHint}>
                      {roomFeeProration.billableDays}/{roomFeeProration.daysInMonth} ngày · từ {contract.start_date}
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.infoValue}>{formatMoney(computed.rent)}</Text>
              </View>
            </Card>

            {/* Electricity Section */}
            {electricityService && (
              <Card style={styles.card}>
                <View style={styles.meterHeaderRow}>
                  <Text style={[styles.sectionHeader, styles.meterHeaderTitle]}>Điện</Text>
                  {electricityIsMetered ? (
                    <MeterOcrAction
                      meter="electricity"
                      previousValue={Number(form.electricOld || 0)}
                      onValueSuggested={(value) => setForm((current) => ({ ...current, electricNew: value }))}
                    />
                  ) : null}
                </View>
                {electricityIsMetered ? (
                  <View style={styles.meterContainer}>
                    <View style={styles.inputRow}>
                      <View style={{ flex: 1 }}>
                        <Input
                          label="Chỉ số đầu"
                          keyboardType="numeric"
                          value={form.electricOld}
                          onChangeText={(v) => setForm({ ...form, electricOld: v })}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Input
                          label="Chỉ số cuối"
                          keyboardType="numeric"
                          value={form.electricNew}
                          onChangeText={(v) => setForm({ ...form, electricNew: v })}
                        />
                      </View>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcText}>
                        Số dùng: <Text style={styles.bold}>{computed.electricUsed} kWh</Text> ×{' '}
                        {formatMoney(electricityService.applied_unit_price)}/kWh
                      </Text>
                      <Text style={styles.calcAmount}>{formatMoney(computed.electricAmount)}</Text>
                    </View>
                  </View>
                ) : (
                  <View style={styles.flatRow}>
                    <View>
                      <Text style={styles.flatLabel}>{electricityService.name}</Text>
                      <Text style={styles.flatDesc}>
                        {describeServiceType(electricityService)} ·{' '}
                        {formatMoney(electricityService.applied_unit_price)}
                        {getServiceUnitLabel(electricityService)}
                      </Text>
                    </View>
                    <Text style={styles.flatAmount}>{formatMoney(computed.electricAmount)}</Text>
                  </View>
                )}
              </Card>
            )}

            {/* Water Section */}
            {waterService && (
              <Card style={styles.card}>
                <View style={styles.meterHeaderRow}>
                  <Text style={[styles.sectionHeader, styles.meterHeaderTitle]}>Nước</Text>
                  {waterIsMetered ? (
                    <MeterOcrAction
                      meter="water"
                      previousValue={Number(form.waterOld || 0)}
                      onValueSuggested={(value) => setForm((current) => ({ ...current, waterNew: value }))}
                    />
                  ) : null}
                </View>
                {waterIsMetered ? (
                  <View style={styles.meterContainer}>
                    <View style={styles.inputRow}>
                      <View style={{ flex: 1 }}>
                        <Input
                          label="Chỉ số đầu"
                          keyboardType="numeric"
                          value={form.waterOld}
                          onChangeText={(v) => setForm({ ...form, waterOld: v })}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Input
                          label="Chỉ số cuối"
                          keyboardType="numeric"
                          value={form.waterNew}
                          onChangeText={(v) => setForm({ ...form, waterNew: v })}
                        />
                      </View>
                    </View>
                    <View style={styles.calcRow}>
                      <Text style={styles.calcText}>
                        Số dùng: <Text style={styles.bold}>{computed.waterUsed} m³</Text> ×{' '}
                        {formatMoney(waterService.applied_unit_price)}/m³
                      </Text>
                      <Text style={styles.calcAmount}>{formatMoney(computed.waterAmount)}</Text>
                    </View>
                  </View>
                ) : (
                  <View style={styles.flatRow}>
                    <View>
                      <Text style={styles.flatLabel}>{waterService.name}</Text>
                      <Text style={styles.flatDesc}>
                        {describeServiceType(waterService)} ·{' '}
                        {formatMoney(waterService.applied_unit_price)}
                        {getServiceUnitLabel(waterService)}
                      </Text>
                    </View>
                    <Text style={styles.flatAmount}>{formatMoney(computed.waterAmount)}</Text>
                  </View>
                )}
              </Card>
            )}

            {/* Other Services Section */}
            {otherServices.length > 0 && (
              <Card style={styles.card}>
                <Text style={styles.sectionHeader}>Dịch vụ cố định</Text>
                <View style={styles.otherServicesList}>
                  {otherServices.map((s: any) => {
                    const isPerPerson = String(s.type).toLowerCase() === 'per_person';
                    const sPrice = Number(s.applied_unit_price || 0);
                    const line = lineFor(`svc-${String(s.service_id ?? s.id ?? s.name)}`);
                    const sAmount = line?.amount ?? 0;

                    return (
                      <View key={s.service_id} style={styles.serviceRow}>
                        <View>
                          <Text style={styles.serviceName}>{s.name}</Text>
                          <Text style={styles.serviceDesc}>
                            {isPerPerson
                              ? `${contract.occupant_count || 1} người × ${formatMoney(sPrice)}`
                              : `${formatMoney(sPrice)} / phòng`}
                          </Text>
                        </View>
                        <Text style={styles.serviceAmount}>{formatMoney(sAmount)}</Text>
                      </View>
                    );
                  })}
                </View>
              </Card>
            )}

            {/* Room-level services and fees already recorded for this period */}
            {roomLines.length > 0 && (
              <Card style={styles.card}>
                <Text style={styles.sectionHeader}>Dịch vụ theo phòng & phí đã ghi</Text>
                <View style={styles.otherServicesList}>
                  {roomLines.map((line) => (
                    <View key={line.key} style={styles.serviceRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.serviceName}>{line.name}</Text>
                        {line.detail ? <Text style={styles.serviceDesc}>{line.detail}</Text> : null}
                      </View>
                      <Text style={styles.serviceAmount}>{formatMoney(line.amount)}</Text>
                    </View>
                  ))}
                </View>
              </Card>
            )}

            {/* Server-priced invoice billing toggles (exact parity with web-admin) */}
            <Card style={styles.card}>
              <Text style={styles.sectionHeader}>Tùy chọn tính hóa đơn</Text>
              <View style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.serviceName}>Cộng nợ kỳ trước vào hóa đơn</Text>
                    <Text style={styles.serviceDesc}>Tự động gộp phần chưa thu kỳ trước (nếu có)</Text>
                  </View>
                  <Switch
                    value={applyPreviousDebt}
                    onValueChange={setApplyPreviousDebt}
                    trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    thumbColor="#FFFFFF"
                    {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                  />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.serviceName}>Chia tỷ lệ dịch vụ tháng đầu</Text>
                    <Text style={styles.serviceDesc}>Tính theo số ngày ở thực tế nếu khách vào giữa tháng</Text>
                  </View>
                  <Switch
                    value={prorateFirstMonthServices}
                    onValueChange={setProrateFirstMonthServices}
                    trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    thumbColor="#FFFFFF"
                    {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                  />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.serviceName}>Không tính tiền phòng kỳ này</Text>
                    <Text style={styles.serviceDesc}>Chỉ thu tiền điện, nước và dịch vụ phát sinh</Text>
                  </View>
                  <Switch
                    value={skipRent}
                    onValueChange={setSkipRent}
                    trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    thumbColor="#FFFFFF"
                    {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as any) : {})}
                  />
                </View>
              </View>
            </Card>

            {/* Additional Fees */}
            <Card style={styles.card}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeader}>Chi phí khác</Text>
                <TouchableOpacity onPress={addFeeField} style={styles.addFeeButton} activeOpacity={0.7}>
                  <AppIcon name="add-circle" size={18} color={colors.primary} />
                  <Text style={styles.addFeeText}>Thêm phí</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.emptyFeesText}>Nhập số âm (vd: -50000) cho khoản giảm trừ.</Text>
              {fees.length === 0 ? (
                <Text style={styles.emptyFeesText}>Không có chi phí phát sinh.</Text>
              ) : (
                <View style={styles.feesList}>
                  {fees.map((fee, index) => (
                    <View key={index} style={styles.feeFieldRow}>
                      <View style={{ flex: 1.5 }}>
                        <TextInput
                          placeholder="Tên chi phí"
                          placeholderTextColor={colors.textMuted}
                          value={fee.name}
                          onChangeText={(v) => updateFee(index, 'name', v)}
                          style={styles.feeInput}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <TextInput
                          placeholder="Số tiền"
                          placeholderTextColor={colors.textMuted}
                          value={fee.amount}
                          onChangeText={(v) => updateFee(index, 'amount', v)}
                          keyboardType="numbers-and-punctuation"
                          style={[styles.feeInput, styles.feeAmountInput]}
                        />
                      </View>
                      <TouchableOpacity
                        onPress={() => removeFeeField(index)}
                        style={styles.deleteFeeButton}
                        activeOpacity={0.7}
                      >
                        <AppIcon name="trash-outline" size={18} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </Card>

            {/* Bill Details & Settings */}
            <Card style={styles.card}>
              <Text style={styles.sectionHeader}>Thông tin hóa đơn</Text>
              {computed.previousDebt > 0 && (
                <View style={styles.previousDebtBox}>
                  <Text style={styles.previousDebtLabel}>
                    {draft?.mergeSources?.length
                      ? `Gộp nợ ${draft.mergeSources.map((m) => `T${m.month}/${m.year}`).join(', ')}`
                      : 'Nợ kỳ trước'}
                  </Text>
                  <Text style={styles.previousDebtValue}>{formatMoney(computed.previousDebt)}</Text>
                </View>
              )}
              {computed.previousCredit > 0 && (
                <View style={styles.previousDebtBox}>
                  <Text style={styles.previousDebtLabel}>Tiền dư kỳ trước (trừ vào bill)</Text>
                  <Text style={styles.previousDebtValue}>−{formatMoney(computed.previousCredit)}</Text>
                </View>
              )}
              <Input
                label="Hạn thanh toán (DD/MM/YYYY)"
                value={form.dueDate}
                onChangeText={(v) => setForm({ ...form, dueDate: v })}
                placeholder="VD: 25/12/2026 (để trống lấy mặc định)"
                clearable
              />
              <View style={{ height: 12 }} />
              <Input
                label="Ghi chú"
                value={form.note}
                onChangeText={(v) => setForm({ ...form, note: v })}
                placeholder="Ví dụ: Tiền điện nước tháng 5"
                multiline
                numberOfLines={3}
              />
            </Card>
          </>
        )}
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Sticky Bottom Summary */}
      {contract && (
        <StickyActionFooter style={styles.bottomBarRow}>
          <View style={styles.summaryContainer}>
            <Text style={styles.totalLabel}>Tổng thanh toán{previewing ? ' · đang tính…' : ''}</Text>
            <Text style={[styles.totalValue, Typography.tabularNums, previewing && { opacity: 0.6 }]}>{draft ? formatMoney(computed.total) : '—'}</Text>
            {previewError ? <Text style={{ color: colors.danger, fontSize: 12 }}>{previewError}</Text> : null}
          </View>
          <Button
            title={submitting ? 'Đang tạo...' : 'Tạo hóa đơn'}
            variant="primary"
            onPress={handleSubmit}
            disabled={submitting || previewing || !draft || Boolean(previewError)}
            style={styles.submitButton}
            icon={submitting ? <ActivityIndicator size="small" color="#fff" /> : undefined}
          />
        </StickyActionFooter>
      )}

    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 36, gap: 14 },
  loadingContainer: { flex: 1, padding: 16, gap: 14, backgroundColor: colors.background },
  periodCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  periodStepBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  periodCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  periodLabel: { fontSize: 14.5, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  bottomBarRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { padding: 16, backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.borderLight },
  cardTitle: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary, marginBottom: 12 },
  warningCard: { padding: 16, backgroundColor: colors.warningLight, borderRadius: 16, borderWidth: 1, borderColor: colors.warningBorder },
  warningTitle: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.warningDark },
  warningBody: { fontSize: 12, lineHeight: 18, fontFamily: Typography.fontFamily.regular, color: colors.warningDark, marginTop: 4 },
  headerCard: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoftBorder },
  headerInfo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roomTitle: { fontSize: 18, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, letterSpacing: -0.4 },
  tenantSubtitle: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.primarySoftBorder, marginVertical: 12 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  infoLabel: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  prorationHint: { marginTop: 3, fontSize: 11, fontFamily: Typography.fontFamily.regular, color: colors.textMuted },
  infoValue: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.primary },
  sectionHeader: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, marginBottom: 14, letterSpacing: -0.3 },
  meterHeaderRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 },
  meterHeaderTitle: { marginBottom: 0 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  pickerRow: { flexDirection: 'row', gap: 8 },
  pickerItem: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: 'transparent', marginRight: 8 },
  pickerItemActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pickerText: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  pickerTextActive: { color: colors.primary },
  inputRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  meterContainer: {},
  calcRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.background, padding: 12, borderRadius: 10 },
  calcText: { fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary },
  calcAmount: { fontSize: 14, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  bold: { fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  flatRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  flatLabel: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  flatDesc: { fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, marginTop: 2 },
  flatAmount: { fontSize: 14, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  otherServicesList: { gap: 12 },
  serviceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.borderLight, paddingBottom: 10 },
  serviceName: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  serviceDesc: { fontSize: 11, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, marginTop: 2 },
  serviceAmount: { fontSize: 13, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  addFeeButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addFeeText: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.primary },
  emptyFeesText: { fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, textAlign: 'center', paddingVertical: 8 },
  feesList: { gap: 10 },
  feeFieldRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  feeInput: {
    height: 40,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    backgroundColor: colors.background,
    color: colors.textPrimary,
  },
  feeAmountInput: {
    fontFamily: Typography.fontFamily.semibold,
  },
  deleteFeeButton: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.dangerLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previousDebtBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.status.maintenance.border,
    backgroundColor: colors.warningLight,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  previousDebtLabel: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  previousDebtValue: { fontSize: 14, fontFamily: Typography.fontFamily.bold, color: colors.warning },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  summaryContainer: { flex: 1 },
  totalLabel: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  totalValue: { fontSize: 18, fontFamily: Typography.fontFamily.bold, color: colors.primary, marginTop: 2, letterSpacing: -0.5 },
  submitButton: { minWidth: 140 },
});
