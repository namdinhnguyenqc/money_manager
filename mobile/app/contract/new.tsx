/**
 * TrọCare Mobile — Create Contract Screen
 * Form fields:
 * - Room Selection (loads vacant rooms)
 * - Tenant Info (Name, Phone, CCCD, Email, Address)
 * - Contract details (Start date, duration, rent, deposit, billing day, occupant count)
 * - Service checklist (loads services from API)
 * - Initial meter readings (electricity, water)
 * - Wallet selector for deposit
 * Two-stage creation: Create Tenant → Create Contract.
 */

import React, { useState, useEffect, useMemo } from 'react';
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
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import BottomSheetModal from '@/components/ui/BottomSheetModal';
import StickyActionFooter from '@/components/ui/StickyActionFooter';
import { useAppToast } from '@/components/ui/ToastProvider';
import { CardSkeleton } from '@/components/ui/Skeleton';
import {
  loadBoardingHouses,
  loadLatestMeterReadings,
  loadRentalRooms,
  loadServiceConfigs,
  loadWallets,
  loadDeposits,
  createTenant,
  createContract,
  depositPaidAmount,
  depositTargetAmount,
  formatMoney,
  loadTenants,
  RentalValidationError,
  type BoardingHouse,
  type CoTenant,
  type Deposit,
} from '@/lib/rentalOps';
import CoTenantsEditor from '@/components/ops/CoTenantsEditor';
import { formatCurrencyInput, parseCurrencyVnd, parseDecimalNumber } from '@/lib/numberInput';
import { addMonthsIso, isoToDisplayVN, parseFlexibleDateToIso, todayIso } from '@/lib/dateInput';

export default function NewContractScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { showToast, showError } = useAppToast();
  const { room_id, facility_id, deposit_id, tenant_name, tenant_phone } = useLocalSearchParams<{
    room_id?: string;
    facility_id?: string;
    deposit_id?: string;
    tenant_name?: string;
    tenant_phone?: string;
  }>();

  // State
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [rooms, setRooms] = useState<any[]>([]);
  const [allRoomsList, setAllRoomsList] = useState<any[]>([]);
  const [houses, setHouses] = useState<BoardingHouse[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [wallets, setWallets] = useState<any[]>([]);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [existingTenants, setExistingTenants] = useState<any[]>([]);
  const [selectedExistingTenantId, setSelectedExistingTenantId] = useState<string | null>(null);
  const [tenantPickerVisible, setTenantPickerVisible] = useState(false);
  const [tenantSearch, setTenantSearch] = useState('');
  const [showOptionalTenantFields, setShowOptionalTenantFields] = useState(false);
  const [selectedDuration, setSelectedDuration] = useState<number | null>(6);
  const [meterAutofilled, setMeterAutofilled] = useState(false);
  const [coTenants, setCoTenants] = useState<CoTenant[]>([]);
  
  // Selection States
  const [selectedRoom, setSelectedRoom] = useState<any | null>(null);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [selectedWalletId, setSelectedWalletId] = useState<string>('');

  // Form inputs
  const [tenantForm, setTenantForm] = useState({
    name: '',
    phone: '',
    idCard: '',
    email: '',
    address: '',
  });

  const [contractForm, setContractForm] = useState({
    startDate: '',
    endDate: '',
    deposit: '',
    rentAmount: '',
    billingDay: '5',
    electricStart: '',
    waterStart: '',
    occupantCount: '1',
    note: '',
  });


  // Initialize
  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const [roomsList, servicesList, walletsList, depositsList, tenantsList, housesList] = await Promise.all([
          loadRentalRooms(facility_id),
          loadServiceConfigs(true, { forceRefresh: true }),
          loadWallets(),
          loadDeposits().catch(() => [] as Deposit[]),
          loadTenants().catch(() => [] as any[]),
          loadBoardingHouses().catch(() => [] as BoardingHouse[]),
        ]);

        // 1. Set services, wallets, deposits, houses & existing tenants
        setServices(servicesList);
        setWallets(walletsList);
        setDeposits(depositsList);
        setExistingTenants(tenantsList);
        setHouses(housesList);
        setAllRoomsList(roomsList);
        if (walletsList.length > 0) {
          setSelectedWalletId(walletsList[0].id);
        }

        // 2. Set rooms (vacant + reserved) and pre-select room if provided
        const selectableRooms = roomsList.filter(
          (r) =>
            r.status === 'vacant' ||
            r.status === 'reserved' ||
            String(r.id) === String(room_id),
        );
        setRooms(selectableRooms);

        let activeRoom = null;
        if (room_id) {
          activeRoom = selectableRooms.find((r) => String(r.id) === String(room_id));
        } else if (selectableRooms.length > 0) {
          activeRoom = selectableRooms[0];
        }

        const matchedDeposit = activeRoom
          ? depositsList.find(
              (d) =>
                (deposit_id && String(d.id) === String(deposit_id)) ||
                (String(d.room_id) === String(activeRoom.id) &&
                  ['holding', 'held', 'pending'].includes(String(d.status || '').toLowerCase())),
            )
          : null;

        if (activeRoom) {
          setSelectedRoom(activeRoom);
          const roomPrice = Number(activeRoom.price || 0);
          const targetDep = matchedDeposit
            ? depositTargetAmount(matchedDeposit) || roomPrice
            : roomPrice;
          setContractForm((prev) => ({
            ...prev,
            rentAmount: roomPrice > 0 ? formatCurrencyInput(roomPrice) : '',
            deposit: targetDep > 0 ? formatCurrencyInput(targetDep) : prev.deposit,
          }));
          if (matchedDeposit) {
            setTenantForm((prev) => ({
              ...prev,
              name: prev.name || matchedDeposit.tenant_name || '',
              phone:
                prev.phone ||
                String(matchedDeposit.tenant_phone || '').replace(/\D/g, '').slice(0, 10),
            }));
          }
        }

        // 3. Set default dates (DD/MM/YYYY for natural Vietnamese landlord input)
        const startIso = todayIso();
        const endIso = addMonthsIso(startIso, 6);

        setContractForm((prev) => ({
          ...prev,
          startDate: isoToDisplayVN(startIso),
          endDate: isoToDisplayVN(endIso),
        }));

        if (activeRoom?.id) {
          loadLatestMeterReadings(activeRoom.id)
            .then((r) => {
              const eVal = Number(r?.elec_old || 0);
              const wVal = Number(r?.water_old || 0);
              if (eVal > 0 || wVal > 0) {
                setMeterAutofilled(true);
                setContractForm((prev) => ({
                  ...prev,
                  electricStart: eVal > 0 ? String(eVal) : prev.electricStart,
                  waterStart: wVal > 0 ? String(wVal) : prev.waterStart,
                }));
              }
            })
            .catch(() => {});
        }

        // Select all services by default
        setSelectedServiceIds(servicesList.map((s) => s.id));

      } catch (e: any) {
        showToast(e?.message || 'Không tải được danh mục khởi tạo.', 'error');
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [room_id, facility_id]);

  useEffect(() => {
    setTenantForm((prev) => ({
      ...prev,
      name: tenant_name ? String(tenant_name) : prev.name,
      phone: tenant_phone ? String(tenant_phone).replace(/\D/g, '').slice(0, 10) : prev.phone,
    }));
  }, [tenant_name, tenant_phone]);

  const formatDate = (date: Date): string => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  // Quick duration selection helper
  const setDuration = (months: number) => {
    const startIso = parseFlexibleDateToIso(contractForm.startDate) || todayIso();
    const endIso = addMonthsIso(startIso, months);
    setSelectedDuration(months);
    setContractForm({ ...contractForm, endDate: isoToDisplayVN(endIso) });
  };

  const handleRoomChange = (room: any) => {
    setSelectedRoom(room);
    setMeterAutofilled(false);
    const matchedDeposit = deposits.find(
      (d) =>
        String(d.room_id) === String(room.id) &&
        ['holding', 'held', 'pending'].includes(String(d.status || '').toLowerCase()),
    );
    const roomPrice = Number(room.price || 0);
    const targetDep = matchedDeposit
      ? depositTargetAmount(matchedDeposit) || roomPrice
      : roomPrice;
    setContractForm((prev) => ({
      ...prev,
      rentAmount: roomPrice > 0 ? formatCurrencyInput(roomPrice) : '',
      deposit: targetDep > 0 ? formatCurrencyInput(targetDep) : prev.deposit,
      electricStart: '',
      waterStart: '',
    }));
    loadLatestMeterReadings(room.id)
      .then((r) => {
        const eVal = Number(r?.elec_old || 0);
        const wVal = Number(r?.water_old || 0);
        if (eVal > 0 || wVal > 0) {
          setMeterAutofilled(true);
          setContractForm((prev) => ({
            ...prev,
            electricStart: eVal > 0 ? String(eVal) : '',
            waterStart: wVal > 0 ? String(wVal) : '',
          }));
        }
      })
      .catch(() => {});
    if (matchedDeposit) {
      setTenantForm((prev) => ({
        ...prev,
        name: prev.name || matchedDeposit.tenant_name || '',
        phone:
          prev.phone ||
          String(matchedDeposit.tenant_phone || '').replace(/\D/g, '').slice(0, 10),
      }));
    }
  };

  const activeRoomDeposit = selectedRoom
    ? deposits.find(
        (d) =>
          (deposit_id && String(d.id) === String(deposit_id)) ||
          (String(d.room_id) === String(selectedRoom.id) &&
            ['holding', 'held', 'pending'].includes(String(d.status || '').toLowerCase())),
      ) || null
    : null;

  const toggleService = (id: string) => {
    if (selectedServiceIds.includes(id)) {
      setSelectedServiceIds(selectedServiceIds.filter((sId) => sId !== id));
    } else {
      setSelectedServiceIds([...selectedServiceIds, id]);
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
    if (!selectedRoom) {
      showError('Vui lòng chọn phòng cần cho thuê.', 'Thiếu thông tin');
      return;
    }

    if (!tenantForm.name.trim()) {
      showError('Họ tên khách thuê không được để trống.', 'Thiếu thông tin');
      return;
    }

    if (tenantForm.phone.replace(/\D/g, '').length !== 10) {
      showError('Số điện thoại khách thuê phải có đúng 10 chữ số.', 'Thông tin không hợp lệ');
      return;
    }

    let resolvedTenantId = selectedExistingTenantId;
    if (!resolvedTenantId) {
      try {
        const tenants = existingTenants.length > 0 ? existingTenants : await loadTenants();
        const inputPhone = tenantForm.phone.replace(/\D/g, '');
        const duplicate = (tenants || []).find((t) => (t.phone || '').replace(/\D/g, '') === inputPhone);
        if (duplicate) {
          showError(
            `SĐT này đã thuộc khách "${duplicate.name}". Hãy bấm "Chọn khách có sẵn" để dùng lại hồ sơ này.`,
            'Trùng số điện thoại',
          );
          return;
        }
      } catch {
        // Continue silently if DB call fails, backend will check it anyway
      }
    }

    const cleanIdCard = tenantForm.idCard.replace(/\D/g, '');
    if (cleanIdCard && cleanIdCard.length !== 12) {
      showError('CCCD phải có đúng 12 chữ số.', 'Thông tin không hợp lệ');
      return;
    }

    if (!contractForm.startDate || !contractForm.endDate) {
      showError('Vui lòng nhập ngày bắt đầu và kết thúc hợp đồng.', 'Thiếu thông tin');
      return;
    }
    const startIso = parseFlexibleDateToIso(contractForm.startDate);
    const endIso = parseFlexibleDateToIso(contractForm.endDate);
    if (!startIso || !endIso) {
      showError('Ngày bắt đầu và ngày kết thúc cần theo định dạng DD/MM/YYYY (VD: 24/12/2026).', 'Ngày hợp đồng không hợp lệ');
      return;
    }
    const startDate = parseIsoDate(startIso);
    const endDate = parseIsoDate(endIso);
    if (!startDate || !endDate || endDate.getTime() <= startDate.getTime()) {
      showError('Ngày kết thúc phải sau ngày bắt đầu.', 'Ngày hợp đồng không hợp lệ');
      return;
    }

    const rentAmount = parseCurrencyVnd(contractForm.rentAmount) || Number(selectedRoom.price || 0);
    const depositAmount = parseCurrencyVnd(contractForm.deposit);
    const billingDay = Math.round(parseDecimalNumber(contractForm.billingDay, 5));
    const electricStart = parseDecimalNumber(contractForm.electricStart, 0);
    const waterStart = parseDecimalNumber(contractForm.waterStart, 0);
    const occupantCount = Math.round(parseDecimalNumber(contractForm.occupantCount, 1));

    if (!Number.isFinite(rentAmount) || rentAmount <= 0) {
      showError('Tiền thuê phòng phải lớn hơn 0.', 'Giá thuê không hợp lệ');
      return;
    }
    if (!Number.isFinite(depositAmount) || depositAmount < 0) {
      showError('Tiền cọc không được âm.', 'Tiền cọc không hợp lệ');
      return;
    }
    if (!Number.isInteger(billingDay) || billingDay < 1 || billingDay > 28) {
      showError('Ngày chốt tiền phải nằm trong khoảng 1 đến 28.', 'Ngày chốt tiền không hợp lệ');
      return;
    }
    if (!Number.isFinite(electricStart) || electricStart < 0 || !Number.isFinite(waterStart) || waterStart < 0) {
      showError('Chỉ số điện/nước ban đầu không được âm.', 'Chỉ số công tơ không hợp lệ');
      return;
    }
    if (!Number.isInteger(occupantCount) || occupantCount <= 0) {
      showError('Số người ở phải lớn hơn 0.', 'Số người không hợp lệ');
      return;
    }

    try {
      setSubmitting(true);

      // Step 1: Reuse existing tenant or create new tenant
      let tenantIdToUse = resolvedTenantId;
      if (!tenantIdToUse) {
        showToast('Đang tạo hồ sơ khách thuê…', 'info', 'Đang xử lý');
        const tenant = await createTenant({
          name: tenantForm.name,
          phone: tenantForm.phone,
          idCard: tenantForm.idCard,
          email: tenantForm.email || undefined,
          address: tenantForm.address || undefined,
        });

        if (!tenant?.id) {
          throw new Error('Tạo hồ sơ khách thuê thất bại.');
        }
        tenantIdToUse = tenant.id;
      }

      if (!tenantIdToUse) {
        throw new Error('Không xác định được hồ sơ khách thuê.');
      }

      // Step 2: Create Contract
      showToast('Đang thiết lập hợp đồng thuê…', 'info', 'Đang xử lý');
      const contract = await createContract({
        roomId: selectedRoom.id,
        tenantId: tenantIdToUse,
        startDate: startIso,
        endDate: endIso,
        deposit: depositAmount,
        rentAmount,
        billingDay,
        electricStart,
        waterStart,
        occupantCount,
        note: contractForm.note || undefined,
        coTenants,
        serviceIds: selectedServiceIds,
        walletId: selectedWalletId || undefined,
      });

      showToast('Tạo hợp đồng thành công!', 'success');
      router.replace(`/contract/${contract.id}`);

    } catch (e: any) {
      if (e instanceof RentalValidationError) {
        const msg = Object.values(e.fieldErrors).join('\n');
        showError(msg, 'Lỗi nhập liệu');
      } else {
        showError(e?.message || 'Không tạo được hợp đồng.', 'Tạo hợp đồng chưa thành công');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Tạo hợp đồng' }} />
        <View style={styles.loadingContainer} accessibilityLabel="Đang chuẩn bị hợp đồng">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </View>
      </View>
    );
  }

  const filteredExistingTenants = existingTenants.filter((t) => {
    const q = tenantSearch.trim().toLowerCase();
    if (!q) return true;
    return `${t.name || ''} ${t.phone || ''} ${t.id_card || t.idCard || ''}`.toLowerCase().includes(q);
  });

  return (
    <View style={styles.safe}>
      <Stack.Screen options={{ headerShown: true, title: 'Tạo hợp đồng' }} />
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        
        {/* Room Picker — Wrapped with Facility Name & Reserved Badge */}
        <Card style={styles.card}>
          <Text style={styles.sectionHeader}>1. Chọn phòng cho thuê</Text>
          {rooms.length === 0 ? (
            <Text style={styles.emptyText}>Không còn phòng trống nào khả dụng.</Text>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {rooms.map((r) => {
                const isSelected = selectedRoom?.id === r.id;
                const houseName = houses.find((h) => String(h.id) === String(r.boarding_house_id))?.name;
                const isReserved = String(r.status || '').toLowerCase() === 'reserved';
                return (
                  <TouchableOpacity
                    key={r.id}
                    style={[
                      styles.pickerItem,
                      {
                        marginRight: 0,
                        minWidth: '47%',
                        flexGrow: 1,
                        alignItems: 'flex-start',
                        paddingVertical: 10,
                        paddingHorizontal: 12,
                      },
                      isSelected && styles.pickerItemActive,
                    ]}
                    onPress={() => handleRoomChange(r)}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[styles.pickerText, isSelected && styles.pickerTextActive]}>
                        {r.name}
                      </Text>
                      {isReserved ? (
                        <View style={{ backgroundColor: colors.warningLight, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 6 }}>
                          <Text style={{ fontSize: 10, fontFamily: Typography.fontFamily.bold, color: colors.warningDark }}>
                            Đã cọc
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text
                      style={{
                        fontSize: 11.5,
                        color: isSelected ? colors.primaryDark : colors.textMuted,
                        marginTop: 2,
                      }}
                      numberOfLines={1}
                    >
                      {houseName ? `${houseName} · ` : ''}{formatMoney(r.price)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </Card>

        {/* Tenant Information Form */}
        <Card style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, gap: 8 }}>
            <Text style={[styles.sectionHeader, { marginBottom: 0 }]}>2. Thông tin khách thuê</Text>
            {existingTenants.length > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  setTenantSearch('');
                  setTenantPickerVisible(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Chọn khách thuê có sẵn"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: colors.primarySoft,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 999,
                }}
              >
                <AppIcon name="people-outline" size={14} color={colors.primaryDark} />
                <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.primaryDark }}>
                  Chọn khách có sẵn
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {selectedExistingTenantId ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: colors.primarySoft,
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 8,
                marginBottom: 10,
              }}
            >
              <Text style={{ flex: 1, fontSize: 12.5, fontFamily: Typography.fontFamily.medium, color: colors.primaryDark }}>
                Đang dùng hồ sơ khách có sẵn: {tenantForm.name}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setSelectedExistingTenantId(null);
                  setTenantForm({ name: '', phone: '', idCard: '', email: '', address: '' });
                }}
                accessibilityRole="button"
                accessibilityLabel="Nhập khách mới"
              >
                <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.bold, color: colors.danger }}>
                  Nhập mới
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
          
          <Input
            label="Họ và tên khách thuê *"
            placeholder="Ví dụ: Nguyễn Văn A"
            value={tenantForm.name}
            onChangeText={(v) => {
              setSelectedExistingTenantId(null);
              setTenantForm({ ...tenantForm, name: v });
            }}
          />
          <View style={{ height: 10 }} />
          
          <Input
            label="Số điện thoại Zalo *"
            placeholder="Nhập đúng 10 số"
            keyboardType="phone-pad"
            maxLength={10}
            value={tenantForm.phone}
            onChangeText={(v) => {
              setSelectedExistingTenantId(null);
              setTenantForm({ ...tenantForm, phone: v });
            }}
          />

          <TouchableOpacity
            onPress={() => setShowOptionalTenantFields((v) => !v)}
            activeOpacity={0.76}
            accessibilityRole="button"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: 44,
              paddingHorizontal: 12,
              borderRadius: 12,
              backgroundColor: colors.inputBg,
              borderWidth: 1,
              borderColor: colors.border,
              marginTop: 4,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <AppIcon name="person-add-outline" size={16} color={colors.primary} />
              <Text style={{ fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary }}>
                Thông tin giấy tờ (CCCD, Email, Quê quán)
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textMuted }}>
                Tùy chọn
              </Text>
              <AppIcon                name={showOptionalTenantFields ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={colors.textMuted}
              />
            </View>
          </TouchableOpacity>

          {showOptionalTenantFields ? (
            <View style={{ marginTop: 12, gap: 4 }}>
              <Input
                label="Số CCCD / Hộ chiếu"
                placeholder="Nhập đúng 12 số"
                keyboardType="number-pad"
                maxLength={12}
                value={tenantForm.idCard}
                onChangeText={(v) => setTenantForm({ ...tenantForm, idCard: v })}
              />
              <Input
                label="Địa chỉ email"
                placeholder="khachthue@gmail.com"
                keyboardType="email-address"
                autoCapitalize="none"
                value={tenantForm.email}
                onChangeText={(v) => setTenantForm({ ...tenantForm, email: v })}
              />
              <Input
                label="Quê quán / Hộ khẩu"
                placeholder="Quận 1, TP. Hồ Chí Minh"
                value={tenantForm.address}
                onChangeText={(v) => setTenantForm({ ...tenantForm, address: v })}
              />
            </View>
          ) : null}
        </Card>

        {/* Contract Specifics */}
        <Card style={styles.card}>
          <Text style={styles.sectionHeader}>3. Thiết lập hợp đồng</Text>

          <View style={[styles.inputRow, { alignItems: 'flex-end' }]}>
            <View style={{ flex: 1 }}>
              <Input
                label="Ngày bắt đầu *"
                placeholder="DD/MM/YYYY"
                value={contractForm.startDate}
                onChangeText={(v) => {
                  setSelectedDuration(null);
                  setContractForm({ ...contractForm, startDate: v });
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Ngày hết hạn *"
                placeholder="DD/MM/YYYY"
                value={contractForm.endDate}
                onChangeText={(v) => {
                  setSelectedDuration(null);
                  setContractForm({ ...contractForm, endDate: v });
                }}
              />
            </View>
          </View>

          {/* Quick duration selection with active state highlight */}
          <View style={styles.durationRow}>
            {[
              { months: 3, label: '3 tháng' },
              { months: 6, label: '6 tháng' },
              { months: 12, label: '1 năm' },
              { months: 24, label: '2 năm' },
            ].map((d) => {
              const active = selectedDuration === d.months;
              return (
                <TouchableOpacity
                  key={d.months}
                  style={[
                    styles.durationChip,
                    active && {
                      backgroundColor: colors.primarySoft,
                      borderColor: colors.primary,
                      borderWidth: 1.5,
                    },
                  ]}
                  onPress={() => setDuration(d.months)}
                >
                  <Text
                    style={[
                      styles.durationChipText,
                      active && { color: colors.primaryDark, fontFamily: Typography.fontFamily.bold },
                    ]}
                  >
                    {d.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={{ height: 10 }} />

          <Input
            label="Giá thuê hàng tháng (₫) *"
            keyboardType="numeric"
            value={contractForm.rentAmount}
            onChangeText={(v) => setContractForm({ ...contractForm, rentAmount: formatCurrencyInput(v) })}
          />
          <View style={{ height: 10 }} />

          {activeRoomDeposit ? (
            <View style={styles.depositNoticeBox}>
              <AppIcon name="bookmark-outline" size={18} color={colors.primaryDark} />
              <View style={{ flex: 1 }}>
                <Text style={styles.depositNoticeTitle}>
                  Phòng đang có cọc giữ chỗ ({formatMoney(depositPaidAmount(activeRoomDeposit))})
                </Text>
                <Text style={styles.depositNoticeDesc}>
                  Đã tự điền mức cọc mục tiêu {formatMoney(depositTargetAmount(activeRoomDeposit))}. Phần chênh lệch còn thiếu sẽ được ghi nhận bổ sung vào ví chọn bên dưới.
                </Text>
              </View>
            </View>
          ) : null}

          <Input
            label="Tiền đặt cọc hợp đồng (₫)"
            placeholder="Mặc định là 0"
            keyboardType="numeric"
            value={contractForm.deposit}
            onChangeText={(v) => setContractForm({ ...contractForm, deposit: formatCurrencyInput(v) })}
          />
          <View style={{ height: 10 }} />

          <View style={[styles.inputRow, { alignItems: 'flex-end' }]}>
            <View style={{ flex: 1 }}>
              <Input
                label="Ngày chốt tiền"
                placeholder="Từ 1 đến 28"
                keyboardType="numeric"
                value={contractForm.billingDay}
                onChangeText={(v) => setContractForm({ ...contractForm, billingDay: v })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Số người ở"
                placeholder="VD: 2"
                keyboardType="numeric"
                value={contractForm.occupantCount}
                onChangeText={(v) => setContractForm({ ...contractForm, occupantCount: v })}
              />
            </View>
          </View>
        </Card>

        {/* Optional Co-Tenants / Roommates */}
        <Card style={styles.card}>
          <CoTenantsEditor
            items={coTenants}
            onChange={setCoTenants}
            onSuggestedOccupantCount={(suggested) =>
              setContractForm((prev) => ({ ...prev, occupantCount: String(suggested) }))
            }
          />
        </Card>

        {/* Initial Meter Readings — Safe non-zero default with autofill helper */}
        <Card style={styles.card}>
          <Text style={styles.sectionHeader}>4. Chỉ số công tơ bàn giao</Text>
          <Text style={{ fontSize: 12, color: meterAutofilled ? colors.successDark : colors.textMuted, marginTop: -4, marginBottom: 10 }}>
            {meterAutofilled
              ? 'Đã tự điền theo kỳ chốt gần nhất — kiểm tra lại trực tiếp trên đồng hồ phòng.'
              : 'Nhập số thực tế đang hiển thị trên đồng hồ điện/nước khi bàn giao phòng.'}
          </Text>
          <View style={[styles.inputRow, { alignItems: 'flex-end' }]}>
            <View style={{ flex: 1 }}>
              <Input
                label="Điện bàn giao (kWh)"
                placeholder="VD: 1250"
                keyboardType="numeric"
                clearable
                value={contractForm.electricStart}
                onChangeText={(v) => setContractForm({ ...contractForm, electricStart: v })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Nước bàn giao (m³)"
                placeholder="VD: 45"
                keyboardType="numeric"
                clearable
                value={contractForm.waterStart}
                onChangeText={(v) => setContractForm({ ...contractForm, waterStart: v })}
              />
            </View>
          </View>
        </Card>

        {/* Services Checklist */}
        {services.length > 0 ? (
          <Card style={styles.card}>
            <Text style={styles.sectionHeader}>5. Áp dụng dịch vụ tiện ích</Text>
            <View style={styles.servicesGrid}>
              {services.map((s) => {
                const isSelected = selectedServiceIds.includes(s.id);
                const effectivePrice =
                  selectedRoom?.has_ac && Number(s.unit_price_ac || 0) > 0
                    ? Number(s.unit_price_ac)
                    : Number(s.unit_price || 0);
                const unitLabel =
                  s.type === 'per_person'
                    ? '/người'
                    : s.type === 'per_room'
                    ? '/phòng'
                    : s.type === 'metered' || s.type === 'meter'
                    ? '/số'
                    : '/tháng';
                return (
                  <TouchableOpacity
                    key={s.id}
                    style={[styles.serviceChip, isSelected && styles.serviceChipActive]}
                    onPress={() => toggleService(s.id)}
                    activeOpacity={0.7}
                  >
                    <AppIcon                      name={isSelected ? 'checkbox' : 'square-outline'}
                      size={18}
                      color={isSelected ? colors.primary : colors.textMuted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.serviceChipText, isSelected && styles.serviceChipTextActive]}>
                        {s.name}
                      </Text>
                      <Text style={styles.servicePriceText}>
                        {effectivePrice <= 0 ? 'Miễn phí' : `${formatMoney(effectivePrice)}${unitLabel}`}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>
        ) : (
          <Card style={styles.card}>
            <Text style={styles.sectionHeader}>5. Dịch vụ tiện ích</Text>
            <Text style={{ fontSize: 12.5, color: colors.textMuted, marginBottom: 10 }}>
              Chưa có bảng giá dịch vụ (Điện, Nước, WiFi, Rác). Thiết lập để tự động tính hóa đơn hàng tháng.
            </Text>
            <Button
              title="Thiết lập bảng giá dịch vụ"
              variant="soft-primary"
              size="sm"
              onPress={() => router.push('/services' as any)}
            />
          </Card>
        )}

        {/* Deposit Wallet Selector if deposit is specified */}
        {parseCurrencyVnd(contractForm.deposit) > 0 && wallets.length > 0 && (
          <Card style={styles.card}>
            <Text style={styles.sectionHeader}>6. Ví nhận tiền đặt cọc</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerRow}>
              {wallets.map((w) => {
                const isSelected = selectedWalletId === w.id;
                return (
                  <TouchableOpacity
                    key={w.id}
                    style={[styles.pickerItem, isSelected && styles.pickerItemActive]}
                    onPress={() => setSelectedWalletId(w.id)}
                  >
                    <Text style={[styles.pickerText, isSelected && styles.pickerTextActive]}>
                      {w.name} ({formatMoney(w.balance)})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Card>
        )}

        {/* Notes */}
        <Card style={styles.card}>
          <Text style={styles.sectionHeader}>Ghi chú nội bộ</Text>
          <Input
            value={contractForm.note}
            onChangeText={(v) => setContractForm({ ...contractForm, note: v })}
            placeholder="Ví dụ: Đóng cọc đủ ngày dọn vào, không nuôi chó mèo..."
            multiline
            numberOfLines={3}
          />
        </Card>

      </ScrollView>
      <StickyActionFooter style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 11.5, fontFamily: Typography.fontFamily.medium, color: colors.textMuted }} numberOfLines={1}>
            {selectedRoom ? `Phòng ${selectedRoom.name}` : 'Chưa chọn phòng'}
            {selectedDuration ? ` · ${selectedDuration === 12 ? '1 năm' : selectedDuration === 24 ? '2 năm' : `${selectedDuration} tháng`}` : ''}
          </Text>
          <Text style={{ fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.primaryDark, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
            {formatMoney(parseCurrencyVnd(contractForm.rentAmount) || Number(selectedRoom?.price || 0))}/th
          </Text>
        </View>
        <Button
          title={submitting ? 'Đang tạo...' : 'Tạo hợp đồng'}
          variant="primary"
          size="md"
          onPress={handleSubmit}
          disabled={submitting}
          loading={submitting}
        />
      </StickyActionFooter>
      </KeyboardAvoidingView>

      <BottomSheetModal
        visible={tenantPickerVisible}
        onClose={() => setTenantPickerVisible(false)}
        title="Chọn khách thuê có sẵn"
        subtitle="Chọn lại khách quen để điền nhanh thông tin"
      >
        <View style={{ padding: 16, gap: 10 }}>
          <Input
            placeholder="Tìm theo tên, SĐT, CCCD..."
            value={tenantSearch}
            onChangeText={setTenantSearch}
            icon={<AppIcon name="search-outline" size={16} color={colors.textMuted} />}
          />
          <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 8 }}>
            {filteredExistingTenants.length === 0 ? (
              <Text style={styles.emptyText}>Không tìm thấy khách thuê phù hợp.</Text>
            ) : (
              filteredExistingTenants.map((t) => {
                const currentRoom = allRoomsList.find(
                  (r) =>
                    ['occupied', 'occupied_soon'].includes(String(r.status || '').toLowerCase()) &&
                    (String(r.tenant_id) === String(t.id) ||
                      (t.phone && String(r.tenant_phone || '').replace(/\D/g, '') === String(t.phone).replace(/\D/g, ''))),
                );
                return (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => {
                    setSelectedExistingTenantId(String(t.id));
                    setTenantForm({
                      name: t.name || '',
                      phone: String(t.phone || '').replace(/\D/g, '').slice(0, 10),
                      idCard: String(t.id_card || t.idCard || '').replace(/\D/g, '').slice(0, 12),
                      email: t.email || '',
                      address: t.address || '',
                    });
                    setTenantPickerVisible(false);
                  }}
                  accessibilityRole="button"
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: selectedExistingTenantId === String(t.id) ? colors.primary : colors.border,
                    backgroundColor: selectedExistingTenantId === String(t.id) ? colors.primarySoft : colors.surface,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary }}>
                        {t.name}
                      </Text>
                      {currentRoom ? (
                        <View style={{ backgroundColor: colors.warningLight, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 6 }}>
                          <Text style={{ fontSize: 10.5, fontFamily: Typography.fontFamily.bold, color: colors.warningDark }}>
                            Đang ở {currentRoom.name}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={{ fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary, marginTop: 2 }}>
                      {t.phone || 'Chưa có SĐT'}{t.id_card || t.idCard ? ` · CCCD ${t.id_card || t.idCard}` : ''}
                    </Text>
                  </View>
                  <AppIcon name="chevron-forward" size={16} color={colors.textMuted} />
                </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </View>
      </BottomSheetModal>
    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: colors.background,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  depositNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primarySoftBorder,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  depositNoticeTitle: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.primaryDark,
  },
  depositNoticeDesc: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  loadingContainer: { flex: 1, padding: 16, gap: 14, backgroundColor: colors.background },
  card: { padding: 16, backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.borderLight },
  sectionHeader: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, marginBottom: 12, letterSpacing: -0.3 },
  emptyText: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, textAlign: 'center', paddingVertical: 10 },
  pickerRow: { flexDirection: 'row', gap: 8 },
  pickerItem: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: 'transparent', marginRight: 8 },
  pickerItemActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pickerText: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  pickerTextActive: { color: colors.primary },
  durationRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  durationChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
  durationChipText: { fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  inputRow: { flexDirection: 'row', gap: 12 },
  servicesGrid: { gap: 10 },
  serviceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderLight,
    gap: 10,
  },
  serviceChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryAlpha50,
  },
  serviceChipText: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  serviceChipTextActive: { color: colors.primary },
  servicePriceText: { fontSize: 11, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, marginTop: 2 },
  submitBtn: { marginVertical: 10, paddingVertical: 14 },
});
