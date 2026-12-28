/**
 * TrọCare Mobile — Create VietQR Deposit Bill Screen
 * Supports:
 * - Deposit modes: Partial reservation ("Cọc giữ chỗ 1 phần") vs Full deposit ("Cọc đầy đủ")
 * - Collection modes: Create VietQR bill for tenant to scan (auto-reconciled via SePay) OR Record paid now
 * - Any odd VND amount via parseCurrencyVnd / formatCurrencyInput
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { CardSkeleton } from '@/components/ui/Skeleton';
import DataErrorState from '@/components/ui/DataErrorState';
import { useAppToast } from '@/components/ui/ToastProvider';
import { useFacilityStore } from '@/store/facilityStore';
import {
  BoardingHouse,
  DepositMode,
  RentalRoom,
  Wallet,
  createDeposit,
  formatMoney,
  loadBoardingHouses,
  loadRentalRooms,
  loadWallets,
} from '@/lib/rentalOps';
import { formatCurrencyInput, onlyDigits, parseCurrencyVnd } from '@/lib/numberInput';
import { isoToDisplayVN, parseFlexibleDateToIso } from '@/lib/dateInput';

const QUICK_PARTIAL_AMOUNTS = [
  { value: 500000, label: '500k' },
  { value: 1000000, label: '1tr' },
  { value: 1500000, label: '1,5tr' },
  { value: 2000000, label: '2tr' },
];
const QUICK_HOLD_DAYS = [
  { days: 3, label: '+3 ngày' },
  { days: 7, label: '+7 ngày' },
  { days: 14, label: '+14 ngày' },
];

function defaultHoldUntil(days = 7): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function NewDepositScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ room_id?: string }>();
  const { showSuccess, showError } = useAppToast();
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const scrollRef = useRef<ScrollView>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [rooms, setRooms] = useState<RentalRoom[]>([]);
  const [houses, setHouses] = useState<BoardingHouse[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);

  const [selectedRoomId, setSelectedRoomId] = useState(params.room_id ? String(params.room_id) : '');
  const [depositMode, setDepositMode] = useState<DepositMode>('partial');
  const [collectNow, setCollectNow] = useState(false); // default: create VietQR bill for tenant
  const [paymentMethod, setPaymentMethod] = useState<'bank_transfer' | 'cash'>('bank_transfer');
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [amountText, setAmountText] = useState('500.000');
  const [targetAmountText, setTargetAmountText] = useState('');
  const [holdUntil, setHoldUntil] = useState(isoToDisplayVN(defaultHoldUntil(7)));
  const [walletId, setWalletId] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [roomList, walletList, houseList] = await Promise.all([
        loadRentalRooms(),
        loadWallets(),
        loadBoardingHouses().catch(() => [] as BoardingHouse[]),
      ]);
      const vacant = roomList.filter((r) => {
        const s = String(r.status || '').toLowerCase();
        return s === 'vacant' || s === 'available' || s === '' || (params.room_id && String(r.id) === String(params.room_id));
      });
      setRooms(vacant);
      setHouses(houseList);
      setWallets(walletList);
      if (walletList.length > 0) {
        setWalletId((prev) => prev || walletList[0].id);
      }
      const matched = params.room_id
        ? vacant.find((r) => String(r.id) === String(params.room_id))
        : vacant[0];
      if (matched) {
        setSelectedRoomId(matched.id);
        const roomPrice = Math.round(Number(matched.price || 0));
        if (roomPrice > 0) {
          setTargetAmountText(formatCurrencyInput(roomPrice));
        }
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải danh sách phòng trống và ví.');
    } finally {
      setLoading(false);
    }
  }, [params.room_id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const houseNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of houses) {
      map.set(String(h.id), h.name);
    }
    return map;
  }, [houses]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => String(r.id) === String(selectedRoomId)) || null,
    [rooms, selectedRoomId],
  );

  const handleSelectRoom = (room: RentalRoom) => {
    setSelectedRoomId(room.id);
    setErrors((prev) => ({ ...prev, room: '' }));
    const roomPrice = Math.round(Number(room.price || 0));
    if (roomPrice > 0) {
      setTargetAmountText(formatCurrencyInput(roomPrice));
      if (depositMode === 'full') {
        setAmountText(formatCurrencyInput(roomPrice));
      }
    }
  };

  const handleModeChange = (mode: DepositMode) => {
    setDepositMode(mode);
    const roomPrice = Math.round(Number(selectedRoom?.price || 0));
    const currentTarget = parseCurrencyVnd(targetAmountText) || roomPrice;
    if (mode === 'full') {
      if (currentTarget > 0) {
        setAmountText(formatCurrencyInput(currentTarget));
        setTargetAmountText(formatCurrencyInput(currentTarget));
      }
    } else {
      if (currentTarget > 0) {
        setTargetAmountText(formatCurrencyInput(currentTarget));
      }
      const curAmt = parseCurrencyVnd(amountText);
      if (curAmt <= 0 || curAmt === currentTarget) {
        setAmountText(formatCurrencyInput(Math.min(500000, currentTarget || 500000)));
      }
    }
  };

  const parsedAmount = parseCurrencyVnd(amountText);
  const parsedTarget =
    depositMode === 'full'
      ? parsedAmount
      : Math.max(parsedAmount, parseCurrencyVnd(targetAmountText));
  const remainingAfterInitial = Math.max(0, parsedTarget - parsedAmount);

  const handleSubmit = async () => {
    const nextErrors: Record<string, string> = {};
    if (!selectedRoomId) nextErrors.room = 'Vui lòng chọn phòng trống cần giữ chỗ.';
    if (!tenantName.trim()) nextErrors.tenantName = 'Vui lòng nhập họ tên khách đặt cọc.';
    const cleanPhone = onlyDigits(tenantPhone).replace(/^84(?=\d{9}$)/, '0');
    if (cleanPhone && !/^0\d{9}$/.test(cleanPhone)) {
      nextErrors.tenantPhone = 'Số điện thoại Việt Nam gồm 10 chữ số bắt đầu bằng 0.';
    }
    if (parsedAmount <= 0) {
      nextErrors.amount = 'Số tiền cọc phải lớn hơn 0 ₫.';
    }
    if (depositMode === 'partial' && parsedTarget < parsedAmount) {
      nextErrors.targetAmount = 'Mục tiêu cọc đầy đủ phải lớn hơn hoặc bằng tiền giữ chỗ.';
    }
    if (collectNow && !walletId) {
      nextErrors.wallet = 'Vui lòng chọn ví ghi nhận tiền cọc.';
    }
    const rawHoldUntil = holdUntil.trim();
    const normalizedHoldUntil = rawHoldUntil ? parseFlexibleDateToIso(rawHoldUntil) : undefined;
    if (rawHoldUntil && !normalizedHoldUntil) {
      nextErrors.holdUntil = 'Ngày giữ phòng chưa hợp lệ (VD: 30/12/2026).';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstErr = Object.values(nextErrors).find(Boolean) || 'Vui lòng kiểm tra lại thông tin phiếu cọc.';
      showError(firstErr, 'Thiếu thông tin');
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    setSubmitting(true);
    try {
      const created = await createDeposit({
        roomId: selectedRoomId,
        tenantName: tenantName.trim(),
        tenantPhone: cleanPhone || undefined,
        depositMode,
        amount: parsedAmount,
        targetAmount: parsedTarget,
        holdUntil: normalizedHoldUntil || undefined,
        depositDate: new Date().toISOString().slice(0, 10),
        collectNow,
        createQr: !collectNow,
        paymentMethod: collectNow ? paymentMethod : 'bank_transfer',
        walletId: walletId || undefined,
        note: note.trim() || undefined,
      });

      useFacilityStore.getState().clearCache();
      showSuccess(
        collectNow
          ? 'Đã ghi nhận tiền cọc vào sổ quỹ.'
          : 'Đã tạo phiếu cọc VietQR — gửi ngay cho khách quét mã!',
      );
      if (created?.id) {
        router.replace(`/deposit/${created.id}` as any);
      } else {
        router.replace('/deposit' as any);
      }
    } catch (err: any) {
      showError(err?.message || 'Không tạo được phiếu cọc.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: 'Tạo phiếu cọc QR' }} />
        <View style={styles.loadingWrap}>
          <CardSkeleton />
          <CardSkeleton />
        </View>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: 'Tạo phiếu cọc QR' }} />
        <DataErrorState title="Chưa tải được dữ liệu" message={loadError} onRetry={loadData} />
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Tạo phiếu cọc QR' }} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={[styles.container, { backgroundColor: colors.background }]}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {/* 1. Room Selection */}
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>1. Chọn phòng trống</Text>
            {rooms.length === 0 ? (
              <View style={styles.emptyRoomsBox}>
                <AppIcon name="bed-outline" size={22} color={colors.textMuted} />
                <Text style={styles.emptyRoomsText}>
                  Hiện không có phòng trống nào để nhận cọc giữ chỗ.
                </Text>
              </View>
            ) : (
              <View style={styles.roomGrid}>
                {rooms.map((room) => {
                  const active = String(room.id) === String(selectedRoomId);
                  const houseLabel = room.boarding_house_id
                    ? houseNameById.get(String(room.boarding_house_id))
                    : undefined;
                  return (
                    <Pressable
                      key={room.id}
                      onPress={() => handleSelectRoom(room)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={[styles.roomTile, active && styles.roomTileActive]}
                    >
                      <Text style={[styles.roomName, active && styles.roomNameActive]} numberOfLines={1}>
                        {room.name}
                      </Text>
                      {houseLabel ? (
                        <Text style={[styles.modeHint, { marginTop: 1 }]} numberOfLines={1}>
                          {houseLabel}
                        </Text>
                      ) : null}
                      <Text style={[styles.roomPrice, active && styles.roomPriceActive]}>
                        {formatMoney(room.price)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {errors.room ? <Text style={styles.errorText}>{errors.room}</Text> : null}
          </Card>

          {/* 2. Deposit Mode: Partial vs Full */}
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>2. Hình thức cọc</Text>
            <View style={styles.modeRow}>
              <Pressable
                onPress={() => handleModeChange('partial')}
                style={[styles.modeTile, depositMode === 'partial' && styles.modeTileActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: depositMode === 'partial' }}
              >
                <View style={styles.modeHeader}>
                  <AppIcon                    name="bookmark-outline"
                    size={18}
                    color={depositMode === 'partial' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.modeTitle,
                      depositMode === 'partial' && styles.modeTitleActive,
                    ]}
                  >
                    Cọc giữ chỗ
                  </Text>
                </View>
                <Text style={styles.modeHint}>
                  Thu trước 500k–1tr giữ phòng, vào ở thu nốt phần còn thiếu.
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleModeChange('full')}
                style={[styles.modeTile, depositMode === 'full' && styles.modeTileActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: depositMode === 'full' }}
              >
                <View style={styles.modeHeader}>
                  <AppIcon                    name="shield-checkmark-outline"
                    size={18}
                    color={depositMode === 'full' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[styles.modeTitle, depositMode === 'full' && styles.modeTitleActive]}
                  >
                    Cọc đầy đủ
                  </Text>
                </View>
                <Text style={styles.modeHint}>
                  Thu trọn tiền cọc 1 lần theo mức cọc hợp đồng.
                </Text>
              </Pressable>
            </View>

            <Input
              label={depositMode === 'partial' ? 'Số tiền cọc giữ chỗ đợt này (₫)' : 'Số tiền cọc đầy đủ (₫)'}
              required
              keyboardType="numeric"
              value={amountText}
              onChangeText={(v) => {
                setAmountText(formatCurrencyInput(v));
                setErrors((prev) => ({ ...prev, amount: '' }));
              }}
              placeholder="Ví dụ: 500.000"
              error={errors.amount}
              inputStyle={styles.moneyInput}
            />

            {depositMode === 'partial' ? (
              <View style={styles.quickAmountsRow}>
                {QUICK_PARTIAL_AMOUNTS.map((item) => (
                  <Pressable
                    key={item.value}
                    onPress={() => setAmountText(formatCurrencyInput(item.value))}
                    accessibilityRole="button"
                    style={[
                      styles.quickChip,
                      parsedAmount === item.value && styles.quickChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickChipText,
                        parsedAmount === item.value && styles.quickChipTextActive,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {depositMode === 'partial' ? (
              <Input
                label="Mục tiêu tiền cọc đầy đủ khi vào ở (₫)"
                keyboardType="numeric"
                value={targetAmountText}
                onChangeText={(v) => {
                  setTargetAmountText(formatCurrencyInput(v));
                  setErrors((prev) => ({ ...prev, targetAmount: '' }));
                }}
                placeholder="Mặc định 1 tháng tiền phòng"
                hint={
                  remainingAfterInitial > 0
                    ? `Khi khách vào ở sẽ thu thêm ${formatMoney(remainingAfterInitial)} để đủ cọc hợp đồng.`
                    : 'Đủ mức cọc mục tiêu ngay từ đợt này.'
                }
                error={errors.targetAmount}
                inputStyle={styles.moneyInput}
              />
            ) : null}

            <Input
              label="Giữ phòng đến ngày"
              value={holdUntil}
              onChangeText={(v) => {
                setHoldUntil(v);
                setErrors((prev) => ({ ...prev, holdUntil: '' }));
              }}
              placeholder="DD/MM/YYYY (VD: 31/12/2026)"
              hint="Chọn nhanh bên dưới hoặc nhập DD/MM/YYYY."
              error={errors.holdUntil}
            />
            <View style={[styles.quickAmountsRow, { marginTop: -4 }]}>
              {QUICK_HOLD_DAYS.map((opt) => {
                const targetDate = isoToDisplayVN(defaultHoldUntil(opt.days));
                const active = holdUntil === targetDate;
                return (
                  <Pressable
                    key={opt.days}
                    onPress={() => {
                      setHoldUntil(targetDate);
                      setErrors((prev) => ({ ...prev, holdUntil: '' }));
                    }}
                    accessibilityRole="button"
                    style={[styles.quickChip, active && styles.quickChipActive]}
                  >
                    <Text style={[styles.quickChipText, active && styles.quickChipTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          {/* 3. Tenant Info */}
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>3. Thông tin khách đặt cọc</Text>
            <Input
              label="Họ và tên khách"
              required
              value={tenantName}
              onChangeText={(v) => {
                setTenantName(v);
                setErrors((prev) => ({ ...prev, tenantName: '' }));
              }}
              placeholder="Nguyễn Văn A"
              error={errors.tenantName}
            />
            <Input
              label="Số điện thoại Zalo (tùy chọn)"
              keyboardType="phone-pad"
              value={tenantPhone}
              onChangeText={(v) => {
                setTenantPhone(v);
                setErrors((prev) => ({ ...prev, tenantPhone: '' }));
              }}
              placeholder="0901234567"
              hint="Dùng để gửi phiếu cọc VietQR qua Zalo hoặc gọi nhanh."
              error={errors.tenantPhone}
            />
            <Input
              label="Ghi chú (tùy chọn)"
              value={note}
              onChangeText={setNote}
              placeholder="Ví dụ: Hẹn dọn vào ngày 1 tây, bỏ cọc không hoàn lại..."
              multiline
            />
          </Card>

          {/* 4. Collection Mode (VietQR vs Immediate) */}
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>4. Cách thu tiền cọc</Text>
            <View style={styles.modeRow}>
              <Pressable
                onPress={() => setCollectNow(false)}
                style={[styles.modeTile, !collectNow && styles.modeTileActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: !collectNow }}
              >
                <View style={styles.modeHeader}>
                  <AppIcon                    name="qr-code-outline"
                    size={18}
                    color={!collectNow ? colors.primary : colors.textSecondary}
                  />
                  <Text style={[styles.modeTitle, !collectNow && styles.modeTitleActive]}>
                    Gửi VietQR (chưa thu)
                  </Text>
                </View>
                <Text style={styles.modeHint}>
                  Tạo mã QR chuẩn có nội dung TCDEP... để SePay tự đối soát.
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setCollectNow(true)}
                style={[styles.modeTile, collectNow && styles.modeTileActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: collectNow }}
              >
                <View style={styles.modeHeader}>
                  <AppIcon                    name="cash-outline"
                    size={18}
                    color={collectNow ? colors.primary : colors.textSecondary}
                  />
                  <Text style={[styles.modeTitle, collectNow && styles.modeTitleActive]}>
                    Đã thu ngay
                  </Text>
                </View>
                <Text style={styles.modeHint}>
                  Khách đã đưa tiền mặt hoặc chuyển khoản trực tiếp.
                </Text>
              </Pressable>
            </View>

            {collectNow ? (
              <View style={styles.methodRow}>
                {(['bank_transfer', 'cash'] as const).map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setPaymentMethod(m)}
                    style={[styles.methodChip, paymentMethod === m && styles.methodChipActive]}
                  >
                    <Text
                      style={[
                        styles.methodChipText,
                        paymentMethod === m && styles.methodChipTextActive,
                      ]}
                    >
                      {m === 'bank_transfer' ? 'Chuyển khoản' : 'Tiền mặt'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {wallets.length > 0 ? (
              <View style={styles.walletSection}>
                <Text style={styles.fieldLabel}>
                  {collectNow ? 'Ví ghi nhận tiền cọc *' : 'Ví nhận khi tự đối soát SePay'}
                </Text>
                <View style={styles.walletRow}>
                  {wallets.map((w) => {
                    const active = String(w.id) === String(walletId);
                    return (
                      <Pressable
                        key={w.id}
                        onPress={() => {
                          setWalletId(w.id);
                          setErrors((prev) => ({ ...prev, wallet: '' }));
                        }}
                        style={[styles.walletChip, active && styles.walletChipActive]}
                      >
                        <Text
                          style={[styles.walletChipText, active && styles.walletChipTextActive]}
                          numberOfLines={1}
                        >
                          {w.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {errors.wallet ? <Text style={styles.errorText}>{errors.wallet}</Text> : null}
              </View>
            ) : null}
          </Card>

          {/* Summary & CTA */}
          <Card style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Thu đợt này</Text>
              <Text style={styles.summaryValue}>{formatMoney(parsedAmount)}</Text>
            </View>
            {depositMode === 'partial' && parsedTarget > parsedAmount ? (
              <View style={styles.summaryRow}>
                <Text style={styles.summarySubLabel}>Thu thêm khi vào ở</Text>
                <Text style={styles.summarySubValue}>{formatMoney(remainingAfterInitial)}</Text>
              </View>
            ) : null}
            <Button
              title={collectNow ? 'Ghi nhận cọc & Mở phiếu' : 'Tạo phiếu cọc VietQR'}
              variant="primary"
              size="lg"
              fullWidth
              loading={submitting}
              disabled={rooms.length === 0}
              onPress={handleSubmit}
              icon={
                <AppIcon                  name={collectNow ? 'checkmark-circle-outline' : 'qr-code-outline'}
                  size={20}
                  color={colors.textWhite}
                />
              }
              style={styles.submitBtn}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  loadingWrap: { flex: 1, backgroundColor: colors.background, padding: 16, gap: 12 },
  sectionCard: { gap: 12 },
  sectionTitle: {
    fontSize: 15,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
    letterSpacing: -0.2,
  },
  emptyRoomsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceMuted,
    padding: 14,
    borderRadius: 12,
  },
  emptyRoomsText: {
    flex: 1,
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textSecondary,
  },
  roomGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  roomTile: {
    minWidth: '30%',
    flexGrow: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  roomTileActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  roomName: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  roomNameActive: { color: colors.primaryDark },
  roomPrice: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  roomPriceActive: { color: colors.primary },
  modeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modeTile: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    gap: 6,
  },
  modeTileActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  modeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modeTitle: {
    flex: 1,
    fontSize: 13,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.textPrimary,
  },
  modeTitleActive: { color: colors.primaryDark },
  modeHint: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  moneyInput: {
    fontFamily: Typography.fontFamily.semibold,
    fontVariant: ['tabular-nums'],
    fontSize: 16,
  },
  quickAmountsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: -6,
    marginBottom: 4,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  quickChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  quickChipText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  quickChipTextActive: {
    fontFamily: Typography.fontFamily.semibold,
    color: colors.primaryDark,
  },
  methodRow: {
    flexDirection: 'row',
    gap: 8,
  },
  methodChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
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
  walletSection: { gap: 8 },
  fieldLabel: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  walletRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  walletChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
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
  summaryCard: {
    gap: 8,
    backgroundColor: colors.surface,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
  },
  summaryValue: {
    fontSize: 20,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  summarySubLabel: {
    fontSize: 13,
    fontFamily: Typography.fontFamily.regular,
    color: colors.textMuted,
  },
  summarySubValue: {
    fontSize: 14,
    fontFamily: Typography.fontFamily.semibold,
    color: colors.warningDark,
    fontVariant: ['tabular-nums'],
  },
  submitBtn: { marginTop: 8 },
  errorText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.danger,
  },
});
