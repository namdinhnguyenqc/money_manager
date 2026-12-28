/**
 * TrọCare Mobile — Bulk Invoice Creation Screen
 * A state-of-the-art interface designed for Senior UI/UX.
 * Allows owner to batch generate invoices for multiple rooms in a cycle.
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  TextInput,
  RefreshControl,
  Modal,
  AppState,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Button from '@/components/ui/Button';
import DropdownPicker from '@/components/ui/DropdownPicker';
import { HeaderIconAction } from '@/components/ui/HeaderActions';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { useAppToast } from '@/components/ui/ToastProvider';
import MeterOcrAction from '@/components/invoice/MeterOcrAction';
import {
  loadBoardingHouses,
  loadContracts,
  loadPendingBilling,
  loadContract,
  loadLatestMeterReadings,
  bulkCreateInvoices,
  formatMoney,
  AppliedServiceSnapshot,
  BoardingHouse,
  RentalRoom,
  ContractView,
  loadServiceConfigs,
  previewInvoicesBulk,
  type BulkDraftResult,
  type InvoiceInputs,
} from '@/lib/rentalOps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

type MeterReview = {
  confidence?: number;
  imageUri?: string;
  needsReview: boolean;
};

const parseMeterDraft = (value: string | null) => {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

interface RoomBillingState {
  room: RentalRoom;
  contract?: ContractView;
  elecOld: number;
  elecNew: string;
  waterOld: number;
  waterNew: string;
  roomFee: number;
  loading: boolean;
  error?: string;
  elecReview?: MeterReview;
  waterReview?: MeterReview;
}

export default function BulkInvoiceScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const { showToast, showSuccess } = useAppToast();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ month?: string; year?: string }>();

  // Period State (Defaults to params or current date)
  const [period, setPeriod] = useState(() => {
    const today = new Date();
    const month = params.month ? Number(params.month) : today.getMonth() + 1;
    const year = params.year ? Number(params.year) : today.getFullYear();
    return { month, year };
  });

  // Data Loading States
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');

  // UI Selection States
  const [boardingHouses, setBoardingHouses] = useState<BoardingHouse[]>([]);
  const [selectedBhId, setSelectedBhId] = useState<string>('all');
  const [billingStates, setBillingStates] = useState<Record<string, RoomBillingState>>({});
  const [selectedRoomIds, setSelectedRoomIds] = useState<Set<string>>(new Set());
  const [activeContracts, setActiveContracts] = useState<ContractView[]>([]);
  const [captureVisible, setCaptureVisible] = useState(false);
  const [captureIndex, setCaptureIndex] = useState(0);
  const hasLoadedRef = useRef(false);
  const loadedPeriodRef = useRef<string>('');

  const draftKey = `trocare-meter-draft:${period.year}-${period.month}`;

  // Initialize data
  const initData = useCallback(async (forceRefresh = false) => {
    try {
      if (hasLoadedRef.current) setRefreshing(true);
      else setLoading(true);

      const requestOptions = forceRefresh ? { forceRefresh: true } : undefined;
      const [services, bhs, pending, savedDraft, allContracts] = await Promise.all([
        loadServiceConfigs(false, requestOptions),
        loadBoardingHouses(requestOptions),
        loadPendingBilling(period.month, period.year, undefined, requestOptions),
        AsyncStorage.getItem(draftKey).catch(() => null),
        loadContracts(requestOptions).catch(() => []),
      ]);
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
              onPress: () => handleBack(),
              style: 'cancel',
            },
          ]
        );
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setBoardingHouses(bhs);
      setActiveContracts(
        (allContracts || []).filter((c: any) => c.status === 'active' || c.status === 'expiring_soon'),
      );

      const draft = parseMeterDraft(savedDraft) as Record<string, Pick<RoomBillingState, 'elecNew' | 'waterNew' | 'elecReview' | 'waterReview'>>;
      
      const initialState: Record<string, RoomBillingState> = {};
      const newSelectedRoomIds = new Set<string>();

      pending.forEach((room) => {
        initialState[room.id] = {
          room,
          elecOld: 0,
          elecNew: draft[room.id]?.elecNew || '',
          waterOld: 0,
          waterNew: draft[room.id]?.waterNew || '',
          roomFee: Number(room.price || 0),
          loading: true,
          elecReview: draft[room.id]?.elecReview,
          waterReview: draft[room.id]?.waterReview,
        };
        newSelectedRoomIds.add(room.id); // Check all by default
      });

      setBillingStates(initialState);
      setSelectedRoomIds(newSelectedRoomIds);

      // Load contract details and previous readings in bounded batches (4 rooms at a time)
      // and commit one merged state update per batch to avoid a 2xN request & re-render storm.
      const BATCH_SIZE = 4;
      for (let i = 0; i < pending.length; i += BATCH_SIZE) {
        const slice = pending.slice(i, i + BATCH_SIZE);
        const batchUpdates = await Promise.all(
          slice.map(async (room) => {
            try {
              const [contractData, readings] = await Promise.all([
                loadContract(room.contract_id!, requestOptions),
                loadLatestMeterReadings(room.id, requestOptions),
              ]);
              return {
                roomId: room.id,
                patch: {
                  contract: contractData || undefined,
                  elecOld: Number(readings.elec_old || 0),
                  waterOld: Number(readings.water_old || 0),
                  roomFee: Number(contractData?.rent_amount ?? room.price),
                  loading: false,
                },
              };
            } catch {
              return {
                roomId: room.id,
                patch: { error: 'Không tải được dịch vụ', loading: false },
              };
            }
          }),
        );
        setBillingStates((prev) => {
          const next = { ...prev };
          for (const item of batchUpdates) {
            if (next[item.roomId]) next[item.roomId] = { ...next[item.roomId], ...item.patch };
          }
          return next;
        });
      }
    } catch (e: any) {
      showToast(e?.message || 'Lỗi tải danh sách lập hóa đơn.', 'error', 'Không tải được dữ liệu');
    } finally {
      hasLoadedRef.current = true;
      loadedPeriodRef.current = `${period.year}-${period.month}`;
      setLoading(false);
      setRefreshing(false);
    }
  }, [period.month, period.year, draftKey, router, showToast]);

  // Reload whenever period changes (fixes stuck 0 rooms when stepping to T1/2027 or T11/2026)
  useEffect(() => {
    const key = `${period.year}-${period.month}`;
    if (loadedPeriodRef.current !== key) {
      void initData(true);
    }
  }, [period.month, period.year, initData]);

  useFocusEffect(useCallback(() => {
    if (!hasLoadedRef.current) {
      void initData(true);
    }
  }, [initData]));

  const onRefresh = () => {
    setRefreshing(true);
    void initData(true);
  };

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)/settings' as any);
  }, [router]);

  // Handle billing inputs
  const handleInputChange = (roomId: string, field: 'elecNew' | 'waterNew', value: string) => {
    setBillingStates((prev) => {
      if (!prev[roomId]) return prev;
      return {
        ...prev,
        [roomId]: {
          ...prev[roomId],
          [field]: value,
        },
      };
    });
  };

  const acceptOcrResult = (
    roomId: string,
    meter: 'electricity' | 'water',
    result: { confidence: number; imageUri: string; needsReview: boolean },
  ) => {
    setBillingStates((prev) => prev[roomId] ? {
      ...prev,
      [roomId]: {
        ...prev[roomId],
        [meter === 'electricity' ? 'elecReview' : 'waterReview']: result,
      },
    } : prev);
  };

  useEffect(() => {
    if (loading || Object.keys(billingStates).length === 0) return;
    const timer = setTimeout(() => {
      const draft = Object.fromEntries(Object.entries(billingStates).map(([id, state]) => [id, {
        elecNew: state.elecNew,
        waterNew: state.waterNew,
        elecReview: state.elecReview,
        waterReview: state.waterReview,
      }]));
      AsyncStorage.setItem(draftKey, JSON.stringify(draft)).catch(() => undefined);
    }, 250);
    return () => clearTimeout(timer);
  }, [billingStates, draftKey, loading]);

  // Toggle selection checkbox
  const toggleRoomSelection = (roomId: string) => {
    setSelectedRoomIds((prev) => {
      const next = new Set(prev);
      if (next.has(roomId)) {
        next.delete(roomId);
      } else {
        next.add(roomId);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    const visibleRoomIds = Object.values(billingStates)
      .filter((state) => selectedBhId === 'all' || state.room.boarding_house_id === selectedBhId)
      .map((state) => state.room.id);

    const allSelected = visibleRoomIds.every((id) => selectedRoomIds.has(id));

    setSelectedRoomIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        // Deselect all visible
        visibleRoomIds.forEach((id) => next.delete(id));
      } else {
        // Select all visible
        visibleRoomIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const parseDecimalReading = (raw: string): number | null => {
    const cleaned = raw.trim().replace(',', '.');
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  };

  // Every room's invoice is priced by the server (/invoices/preview-bulk) and
  // bulk create bills exactly that draft; this screen only collects readings.
  const inputsFor = useCallback((state: RoomBillingState): InvoiceInputs | null => {
    if (!state.contract) return null;
    return {
      roomId: String(state.room.id),
      contractId: String(state.contract.id),
      month: period.month,
      year: period.year,
      elecNew: parseDecimalReading(state.elecNew),
      waterNew: parseDecimalReading(state.waterNew),
    };
  }, [period.month, period.year]);

  const [drafts, setDrafts] = useState<Record<string, BulkDraftResult>>({});
  const [pricing, setPricing] = useState(false);
  useEffect(() => {
    const ready = Object.values(billingStates).filter((state) => !state.loading && state.contract);
    if (ready.length === 0) return;
    let cancelled = false;
    setPricing(true);
    const timer = setTimeout(() => {
      previewInvoicesBulk(ready.map((state) => inputsFor(state)!))
        .then((results) => {
          if (cancelled) return;
          setDrafts(Object.fromEntries(ready.map((state, index) => [state.room.id, results[index]])));
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setPricing(false);
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [billingStates, inputsFor]);

  const calculateTotal = (state: RoomBillingState) => drafts[state.room.id]?.draft?.total ?? 0;
  const rentFor = (state: RoomBillingState) => drafts[state.room.id]?.draft?.rent.amount ?? state.roomFee;
  const servicesFor = (state: RoomBillingState) => drafts[state.room.id]?.draft?.serviceTotal ?? 0;

  // Submit batch payload
  const handleBulkSubmit = async (reviewWarningsConfirmed = false) => {
    const selectedList = Object.values(billingStates)
      .filter((state) => selectedRoomIds.has(state.room.id))
      .filter((state) => selectedBhId === 'all' || state.room.boarding_house_id === selectedBhId);

    if (selectedList.length === 0) {
      Alert.alert('Chưa chọn phòng', 'Vui lòng chọn ít nhất một phòng cần lập hóa đơn.');
      return;
    }

    // Meter readings below last period's are allowed; the server bills them at 0.

    const warningRooms = selectedList.filter((state) =>
      state.elecReview?.needsReview || state.waterReview?.needsReview
    );
    if (!reviewWarningsConfirmed && warningRooms.length > 0) {
      Alert.alert(
        'Có chỉ số cần kiểm tra',
        `${warningRooms.length} phòng có kết quả OCR độ tin cậy thấp hoặc bất thường. Bạn nên kiểm tra ảnh và chỉ số trước khi lập hóa đơn.`,
        [
          { text: 'Quay lại kiểm tra', style: 'cancel' },
          { text: 'Tôi đã kiểm tra', onPress: () => handleBulkSubmit(true) },
        ],
      );
      return;
    }

    try {
      setSubmitting(true);
      setProgressMsg(`Đang khởi tạo lập ${selectedList.length} hóa đơn...`);

      const readyList = selectedList.filter((state) => {
        const res = drafts[state.room.id];
        return !res?.error && Boolean(res?.draft);
      });
      if (readyList.length === 0) {
        Alert.alert('Chưa có hóa đơn hợp lệ', 'Vui lòng kiểm tra lại lỗi tính giá ở các phòng đã chọn.');
        return;
      }

      const payloads = readyList
        .map((state) => inputsFor(state))
        .filter((input): input is InvoiceInputs => Boolean(input))
        .map((input) => ({ ...input, invoiceNote: 'Lập hàng loạt' }));

      setProgressMsg(`Đang lập hóa đơn trên máy chủ...`);
      const results: Array<{ roomId?: string; error?: string }> = await bulkCreateInvoices(payloads);
      const failed = (results || []).filter((r) => r?.error);
      if (failed.length > 0) {
        const names = failed
          .map((r) => `${billingStates[String(r.roomId)]?.room.name ?? r.roomId}: ${r.error}`)
          .join('\n');
        Alert.alert(`${failed.length} hóa đơn chưa tạo được`, names);
        void initData(true);
        return;
      }

      await AsyncStorage.removeItem(draftKey).catch(() => undefined);
      const createdRoomIds = new Set(readyList.map((s) => s.room.id));
      setBillingStates((prev) => {
        const next: Record<string, RoomBillingState> = {};
        for (const [key, val] of Object.entries(prev)) {
          if (!createdRoomIds.has(key)) next[key] = val;
        }
        return next;
      });
      setSelectedRoomIds((prev) => {
        const next = new Set(prev);
        createdRoomIds.forEach((rid) => next.delete(rid));
        return next;
      });

      showSuccess(`Đã tạo ${payloads.length} hóa đơn cho kỳ T${period.month}/${period.year}.`, 'Lập hóa đơn thành công');
      setTimeout(() => {
        handleBack();
      }, 1500);
    } catch (e: any) {
      Alert.alert('Lỗi lập hàng loạt', e?.message || 'Có lỗi xảy ra trong quá trình lập hóa đơn.');
    } finally {
      setSubmitting(false);
      setProgressMsg('');
    }
  };

  // Period changers
  const handlePrevMonth = () => {
    setPeriod((prev) => {
      let m = prev.month - 1;
      let y = prev.year;
      if (m < 1) {
        m = 12;
        y -= 1;
      }
      return { month: m, year: y };
    });
  };

  const handleNextMonth = () => {
    setPeriod((prev) => {
      let m = prev.month + 1;
      let y = prev.year;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      return { month: m, year: y };
    });
  };

  // Filtered pending states
  const filteredStates = useMemo(() => {
    return Object.values(billingStates).filter(
      (state) => selectedBhId === 'all' || state.room.boarding_house_id === selectedBhId
    );
  }, [billingStates, selectedBhId]);

  const occupiedTotalCount = useMemo(() => {
    if (selectedBhId === 'all') return activeContracts.length;
    return activeContracts.filter(
      (c: any) => String(c.boarding_house_id ?? c.facility_id ?? '') === String(selectedBhId),
    ).length;
  }, [activeContracts, selectedBhId]);

  const visibleSelectedCount = useMemo(() => {
    return filteredStates.filter((s) => selectedRoomIds.has(s.room.id)).length;
  }, [filteredStates, selectedRoomIds]);

  const allVisibleSelected = useMemo(() => {
    return filteredStates.length > 0 && visibleSelectedCount === filteredStates.length;
  }, [filteredStates, visibleSelectedCount]);

  const captureStates = useMemo(() => filteredStates.filter((state) => {
    const services = state.contract?.applied_services_snapshot || [];
    return services.some((service) => {
      const name = service.name.toLowerCase();
      return name.includes('điện') || name.includes('nước');
    });
  }), [filteredStates]);
  const currentCapture = captureStates[captureIndex];
  const reviewCount = useMemo(() => captureStates.filter((state) =>
    state.elecReview?.needsReview || state.waterReview?.needsReview
  ).length, [captureStates]);

  if (loading && Object.keys(billingStates).length === 0) {
    return (
      <View style={styles.stateContainer} accessibilityLabel="Đang chuẩn bị lập hóa đơn hàng loạt">
        <Stack.Screen options={{ headerShown: true, title: 'Lập hóa đơn hàng loạt' }} />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </View>
    );
  }

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Lập hóa đơn hàng loạt',
          headerRight: () => (
            <HeaderIconAction
              icon="camera-outline"
              tone="soft"
              onPress={() => { setCaptureIndex(0); setCaptureVisible(true); }}
              disabled={captureStates.length === 0}
              accessibilityLabel="Bắt đầu ghi chỉ số nhanh"
            />
          ),
        }}
      />

      <View style={styles.commandPanel}>
        <View style={styles.periodPicker}>
          <TouchableOpacity
            style={styles.periodArrow}
            onPress={handlePrevMonth}
            accessibilityRole="button"
            accessibilityLabel="Tháng trước"
          >
            <AppIcon name="chevron-back" size={18} color={colors.primary} />
          </TouchableOpacity>
          <View style={styles.periodTextContainer}>
            <Text style={styles.selectLabel}>Kỳ hóa đơn</Text>
            <Text style={styles.periodText}>Tháng {period.month}/{period.year}</Text>
          </View>
          <TouchableOpacity
            style={styles.periodArrow}
            onPress={handleNextMonth}
            accessibilityRole="button"
            accessibilityLabel="Tháng sau"
          >
            <AppIcon name="chevron-forward" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {boardingHouses.length > 0 ? (
          <View style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
            <DropdownPicker<string>
              title="Lọc theo dãy trọ"
              icon="business-outline"
              value={selectedBhId}
              defaultValue="all"
              onChange={(v) => setSelectedBhId(v)}
              options={[
                { value: 'all', label: 'Tất cả dãy trọ', count: Object.keys(billingStates).length },
                ...boardingHouses.map((bh) => ({
                  value: bh.id,
                  label: bh.name,
                  count: Object.values(billingStates).filter((s) => s.room.boarding_house_id === bh.id).length,
                })),
              ]}
            />
          </View>
        ) : null}
      </View>

      {/* Batch selection summary — keeps the working scope visible without a second toolbar. */}
      {filteredStates.length > 0 && (
        <View style={styles.batchSummary}>
          <View style={styles.batchSummaryIcon}>
            <AppIcon name="receipt-outline" size={19} color={colors.primary} />
          </View>
          <View style={styles.batchSummaryCopy}>
            <Text style={styles.batchSummaryTitle}>{visibleSelectedCount}/{filteredStates.length} phòng đã chọn</Text>
            <Text style={styles.batchSummaryText}>Chỉ các phòng được chọn mới được lập hóa đơn</Text>
          </View>
          <TouchableOpacity style={styles.selectAllCompact} onPress={toggleSelectAll} activeOpacity={0.74} accessibilityRole="checkbox" accessibilityState={{ checked: allVisibleSelected }}>
            <View style={[styles.checkbox, allVisibleSelected && styles.checkboxChecked]}>
              {allVisibleSelected && <AppIcon name="checkmark" size={13} color="#fff" />}
            </View>
            <Text style={styles.selectAllCompactText}>{allVisibleSelected ? 'Bỏ chọn' : 'Chọn tất cả'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {captureStates.length > 0 && (
        <TouchableOpacity
          style={styles.captureBanner}
          onPress={() => { setCaptureIndex(0); setCaptureVisible(true); }}
          activeOpacity={0.76}
        >
          <View style={styles.captureBannerIcon}>
            <AppIcon name="scan-outline" size={20} color={colors.primary} />
          </View>
          <View style={styles.captureBannerCopy}>
            <Text style={styles.captureBannerTitle}>Ghi chỉ số nhanh</Text>
            <Text style={styles.captureBannerText}>Đi tuần tự {captureStates.length} phòng · tự lưu nháp</Text>
          </View>
          {reviewCount > 0 ? <Text style={styles.reviewCount}>{reviewCount} cần xem</Text> : null}
          <AppIcon name="chevron-forward" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      )}

      {/* Main Billing Rooms Form */}
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.scroll, { paddingBottom: 112 + insets.bottom }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {filteredStates.length === 0 ? (
          occupiedTotalCount > 0 ? (
            <View style={styles.emptyBox}>
              <AppIcon name="checkmark-circle" size={50} color={colors.success} />
              <Text style={styles.emptyTitle}>
                Đã lập đủ {occupiedTotalCount}/{occupiedTotalCount} phòng kỳ T{period.month}/{period.year}!
              </Text>
              <Text style={styles.emptyDesc}>
                Tất cả phòng đang thuê đã có hóa đơn tháng {period.month}/{period.year}. Bạn có thể xem lại danh sách hóa đơn hoặc chuyển sang lập trước cho kỳ sau.
              </Text>
              <View style={styles.emptyActions}>
                <TouchableOpacity
                  style={styles.emptyPrimaryBtn}
                  onPress={() => router.push('/(tabs)/invoices' as any)}
                  activeOpacity={0.78}
                >
                  <Text style={styles.emptyPrimaryText}>Xem hóa đơn T{period.month}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.emptySecondaryBtn}
                  onPress={handleNextMonth}
                  activeOpacity={0.78}
                >
                  <Text style={styles.emptySecondaryText}>
                    Lập kỳ T{period.month === 12 ? 1 : period.month + 1}/{period.month === 12 ? period.year + 1 : period.year} →
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <AppIcon name="receipt-outline" size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>Chưa có phòng đủ điều kiện</Text>
              <Text style={styles.emptyDesc}>
                Hệ thống chỉ lập hàng loạt cho phòng đang thuê, có hợp đồng hoạt động và chưa có hóa đơn tháng {period.month}/{period.year}.
              </Text>
              <View style={styles.emptyChecklist}>
                <Text style={styles.emptyCheckItem}>1. Phòng phải ở trạng thái Đang thuê.</Text>
                <Text style={styles.emptyCheckItem}>2. Hợp đồng phải còn hoạt động.</Text>
                <Text style={styles.emptyCheckItem}>3. Kỳ này chưa được lập hóa đơn.</Text>
              </View>
              <View style={styles.emptyActions}>
                <TouchableOpacity style={styles.emptyPrimaryBtn} onPress={() => router.push('/(tabs)/facilities' as any)} activeOpacity={0.78}>
                  <Text style={styles.emptyPrimaryText}>Kiểm tra phòng</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.emptySecondaryBtn} onPress={() => router.push('/services' as any)} activeOpacity={0.78}>
                  <Text style={styles.emptySecondaryText}>Bảng giá dịch vụ</Text>
                </TouchableOpacity>
              </View>
            </View>
          )
        ) : (
          filteredStates.map((state) => {
            const isChecked = selectedRoomIds.has(state.room.id);
            const services = state.contract?.applied_services_snapshot || [];
            const isMeteredService = (s: any) => {
              const t = String(s.type || '').toLowerCase();
              return t === 'meter' || t === 'metered';
            };
            const hasElec = services.some((s: any) => {
              const cat = String(s.category || '').toLowerCase();
              const name = String(s.name || '').toLowerCase();
              return (cat === 'electricity' || name.includes('điện') || name.includes('dien') || name.includes('electric')) && (!s.type || isMeteredService(s));
            });
            const hasWater = services.some((s: any) => {
              const cat = String(s.category || '').toLowerCase();
              const name = String(s.name || '').toLowerCase();
              return (cat === 'water' || name.includes('nước') || name.includes('nuoc') || name.includes('water')) && (!s.type || isMeteredService(s));
            });

            return (
              <View
                key={state.room.id}
                style={[
                  styles.roomCard,
                  isChecked && styles.roomCardActive,
                ]}
              >
                {/* Header detail */}
                <View style={styles.cardHeader}>
                  <TouchableOpacity
                    style={styles.checkboxRow}
                    onPress={() => toggleRoomSelection(state.room.id)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.checkbox, isChecked && styles.checkboxChecked]}>
                      {isChecked && <AppIcon name="checkmark" size={14} color="#fff" />}
                    </View>
                    <View style={styles.roomIdentity}>
                      <Text style={styles.roomName}>{state.room.name}</Text>
                      <Text style={styles.tenantName}>
                        {state.room.tenant_name || 'Không rõ khách'}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <View style={styles.totalBlock}>
                    <Text style={styles.totalLabel}>Dự tính tổng:</Text>
                    <Text style={styles.totalValue}>
                      {state.loading || !drafts[state.room.id]?.draft ? 'Đang tính...' : formatMoney(calculateTotal(state))}
                    </Text>
                  </View>
                </View>

                {state.loading ? (
                  <View style={styles.cardLoading}>
                    <ActivityIndicator size="small" color={colors.primary} />
                  </View>
                ) : (
                  <>
                    <View style={styles.divider} />

                    {/* Quick Info */}
                    <View style={styles.baseDetails}>
                      <View style={styles.detailPill}>
                        <AppIcon name="home-outline" size={13} color={colors.textSecondary} />
                        <Text style={styles.detailItemText}>
                          Tiền phòng <Text style={styles.boldText}>{formatMoney(rentFor(state))}</Text>
                        </Text>
                      </View>
                      <View style={styles.detailPill}>
                        <AppIcon name="construct-outline" size={13} color={colors.textSecondary} />
                        <Text style={styles.detailItemText}>
                          Dịch vụ <Text style={styles.boldText}>{formatMoney(servicesFor(state))}</Text>
                        </Text>
                      </View>
                    </View>
                    {drafts[state.room.id]?.error ? (
                      <Text style={{ color: colors.danger, fontSize: 12, marginTop: 6 }}>{drafts[state.room.id]?.error}</Text>
                    ) : null}
                    {(drafts[state.room.id]?.draft?.previousDebt ?? 0) > 0 ? (
                      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>
                        Gộp nợ {drafts[state.room.id]?.draft?.mergeSources?.map((m) => `T${m.month}`).join(', ') || 'kỳ trước'}: {formatMoney(drafts[state.room.id]?.draft?.previousDebt)}
                      </Text>
                    ) : null}

                    {/* Inputs Row for Electric and Water */}
                    {(hasElec || hasWater) && (
                      <View style={styles.inputsContainer}>
                        {hasElec && (
                          <View style={styles.inputCol}>
                            <View style={styles.inputLabelRow}>
                              <AppIcon name="flash-outline" size={12} color={colors.primary} />
                              <Text style={styles.inputFieldLabel}>Điện (Cũ: {state.elecOld})</Text>
                            </View>
                            <View style={styles.meterInputRow}>
                              <TextInput
                                placeholder="Số mới"
                                placeholderTextColor={colors.textMuted}
                                keyboardType="numeric"
                                value={state.elecNew}
                                onChangeText={(v) => handleInputChange(state.room.id, 'elecNew', v)}
                                style={[styles.textInput, styles.meterTextInput]}
                              />
                              <MeterOcrAction
                                compact
                                meter="electricity"
                                previousValue={state.elecOld}
                                onValueSuggested={(value) => handleInputChange(state.room.id, 'elecNew', value)}
                                onResultAccepted={(result) => acceptOcrResult(state.room.id, 'electricity', result)}
                              />
                            </View>
                            {state.elecReview ? (
                              <Text style={[styles.reviewLabel, state.elecReview.needsReview && styles.reviewLabelWarning]}>
                                {state.elecReview.needsReview ? 'Cần kiểm tra' : `Đã đọc · ${state.elecReview.confidence}%`}
                              </Text>
                            ) : null}
                          </View>
                        )}

                        {hasWater && (
                          <View style={styles.inputCol}>
                            <View style={styles.inputLabelRow}>
                              <AppIcon name="water-outline" size={12} color={colors.primary} />
                              <Text style={styles.inputFieldLabel}>Nước (Cũ: {state.waterOld})</Text>
                            </View>
                            <View style={styles.meterInputRow}>
                              <TextInput
                                placeholder="Số mới"
                                placeholderTextColor={colors.textMuted}
                                keyboardType="numeric"
                                value={state.waterNew}
                                onChangeText={(v) => handleInputChange(state.room.id, 'waterNew', v)}
                                style={[styles.textInput, styles.meterTextInput]}
                              />
                              <MeterOcrAction
                                compact
                                meter="water"
                                previousValue={state.waterOld}
                                onValueSuggested={(value) => handleInputChange(state.room.id, 'waterNew', value)}
                                onResultAccepted={(result) => acceptOcrResult(state.room.id, 'water', result)}
                              />
                            </View>
                            {state.waterReview ? (
                              <Text style={[styles.reviewLabel, state.waterReview.needsReview && styles.reviewLabelWarning]}>
                                {state.waterReview.needsReview ? 'Cần kiểm tra' : `Đã đọc · ${state.waterReview.confidence}%`}
                              </Text>
                            ) : null}
                          </View>
                        )}
                      </View>
                    )}
                  </>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Sticky Bottom Generator Action Bar */}
      {filteredStates.length > 0 && (
        <View style={[styles.bottomBar, { paddingBottom: 14 + insets.bottom }]}>
          <View style={styles.bottomBarSummary}>
            <Text style={styles.bottomSummaryLabel}>Đang lập</Text>
            <Text style={styles.bottomSummaryValue}>{visibleSelectedCount} phòng</Text>
          </View>
          <Button
            title="Tạo hóa đơn"
            variant="primary"
            onPress={() => handleBulkSubmit()}
            disabled={submitting || pricing || visibleSelectedCount === 0}
            style={styles.submitButton}
            textStyle={styles.submitButtonText}
            icon={submitting ? <ActivityIndicator size="small" color="#fff" /> : undefined}
          />
        </View>
      )}

      {/* Progress Loading Overlay */}
      <Modal visible={submitting} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.progressCard}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.progressTitle}>Đang tạo hóa đơn...</Text>
            <Text style={styles.progressSub}>{progressMsg}</Text>
          </View>
        </View>
      </Modal>

      <Modal visible={captureVisible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setCaptureVisible(false)}>
        <View style={[styles.captureSheet, { paddingTop: insets.top }]}>
          <View style={styles.captureSheetHeader}>
            <TouchableOpacity style={styles.sheetClose} onPress={() => setCaptureVisible(false)} accessibilityLabel="Đóng ghi chỉ số">
              <AppIcon name="close" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
            <View style={styles.sheetHeading}>
              <Text style={styles.sheetTitle}>Ghi chỉ số</Text>
              <Text style={styles.sheetProgress}>{captureIndex + 1}/{captureStates.length}</Text>
            </View>
            <View style={styles.sheetClose} />
          </View>

          {currentCapture ? (() => {
            const services = currentCapture.contract?.applied_services_snapshot || [];
            const hasElec = services.some((service) => service.name.toLowerCase().includes('điện'));
            const hasWater = services.some((service) => service.name.toLowerCase().includes('nước'));
            return (
              <ScrollView contentContainerStyle={styles.captureSheetContent}>
                <View style={styles.captureRoomHeader}>
                  <Text style={styles.captureRoomName}>{currentCapture.room.name}</Text>
                  <Text style={styles.captureTenant}>{currentCapture.room.tenant_name || 'Chưa có tên khách thuê'}</Text>
                </View>
                {hasElec ? (
                  <View style={styles.captureMeterRow}>
                    <View style={styles.captureMeterCopy}>
                      <Text style={styles.captureMeterTitle}>Điện</Text>
                      <Text style={styles.captureMeterOld}>Chỉ số trước: {currentCapture.elecOld}</Text>
                      <Text style={styles.captureMeterValue}>{currentCapture.elecNew || 'Chưa ghi'}</Text>
                    </View>
                    <MeterOcrAction
                      meter="electricity"
                      previousValue={currentCapture.elecOld}
                      onValueSuggested={(value) => handleInputChange(currentCapture.room.id, 'elecNew', value)}
                      onResultAccepted={(result) => acceptOcrResult(currentCapture.room.id, 'electricity', result)}
                    />
                  </View>
                ) : null}
                {hasWater ? (
                  <View style={styles.captureMeterRow}>
                    <View style={styles.captureMeterCopy}>
                      <Text style={styles.captureMeterTitle}>Nước</Text>
                      <Text style={styles.captureMeterOld}>Chỉ số trước: {currentCapture.waterOld}</Text>
                      <Text style={styles.captureMeterValue}>{currentCapture.waterNew || 'Chưa ghi'}</Text>
                    </View>
                    <MeterOcrAction
                      meter="water"
                      previousValue={currentCapture.waterOld}
                      onValueSuggested={(value) => handleInputChange(currentCapture.room.id, 'waterNew', value)}
                      onResultAccepted={(result) => acceptOcrResult(currentCapture.room.id, 'water', result)}
                    />
                  </View>
                ) : null}
                <Text style={styles.captureHint}>Kết quả có độ tin cậy thấp sẽ được đánh dấu để kiểm tra. Ảnh không bao giờ tự ghi đè chỉ số nếu bạn chưa xác nhận.</Text>
              </ScrollView>
            );
          })() : null}

          <View style={[styles.captureNav, { paddingBottom: 12 + insets.bottom }]}>
            <Button
              title="Phòng trước"
              variant="outline"
              onPress={() => setCaptureIndex((index) => Math.max(0, index - 1))}
              disabled={captureIndex === 0}
              style={styles.captureNavButton}
            />
            <Button
              title={captureIndex === captureStates.length - 1 ? 'Xong' : 'Phòng tiếp'}
              onPress={() => captureIndex === captureStates.length - 1
                ? setCaptureVisible(false)
                : setCaptureIndex((index) => index + 1)}
              style={styles.captureNavButton}
            />
          </View>
        </View>
      </Modal>

    </View>
  );
}

const createStyles = (colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  customHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: colors.background,
  },
  customBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  captureHeaderButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customHeaderTitle: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  container: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  stateContainer: { flex: 1, padding: 16, backgroundColor: colors.background, gap: 14 },
  headerBackButton: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
    height: 36,
    marginLeft: 2,
    borderRadius: 10,
  },

  commandPanel: {
    margin: 16,
    marginBottom: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  periodPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  periodArrow: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodTextContainer: { alignItems: 'center' },
  periodText: { marginTop: 2, fontSize: 18, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  selectLabel: { fontSize: 11, fontFamily: Typography.fontFamily.semibold, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  pickerRow: { gap: 8 },
  pickerItem: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pickerItemActive: { backgroundColor: colors.primaryLight, borderColor: colors.primaryAlpha50 },
  pickerText: { fontSize: 12, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  pickerTextActive: { color: colors.primary, fontFamily: Typography.fontFamily.bold },

  batchSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 2,
    padding: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  batchSummaryIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
  },
  batchSummaryCopy: { flex: 1, minWidth: 0 },
  batchSummaryTitle: { fontSize: 14, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  batchSummaryText: { marginTop: 2, fontSize: 11, lineHeight: 16, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  selectAllCompact: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingLeft: 4 },
  selectAllCompactText: { fontSize: 11, fontFamily: Typography.fontFamily.bold, color: colors.primary },
  captureBanner: {
    minHeight: 64,
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  captureBannerIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureBannerCopy: { flex: 1, minWidth: 0 },
  captureBannerTitle: { fontSize: 14, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  captureBannerText: { marginTop: 2, fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  reviewCount: { fontSize: 11, fontFamily: Typography.fontFamily.bold, color: colors.warning },

  roomCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  roomCardActive: {
    borderColor: colors.primaryAlpha50,
    backgroundColor: colors.surface,
  },
  cardHeader: {
    gap: 12,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  roomIdentity: { flex: 1, minWidth: 0 },
  roomName: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  tenantName: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary, marginTop: 2 },

  totalBlock: {
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryAlpha20,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  totalLabel: { fontSize: 11, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  totalValue: { fontSize: 17, fontFamily: Typography.fontFamily.bold, color: colors.primary, marginTop: 3 },

  divider: { height: 1, backgroundColor: colors.borderLight, marginVertical: 12 },
  cardLoading: { paddingVertical: 16, alignItems: 'center' },

  baseDetails: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  detailPill: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    backgroundColor: colors.background,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  detailItemText: { flex: 1, fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  boldText: { fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },

  inputsContainer: { flexDirection: 'row', gap: 10 },
  inputCol: { flex: 1, gap: 6 },
  inputLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  inputFieldLabel: { fontSize: 10, fontFamily: Typography.fontFamily.bold, color: colors.textSecondary },
  reviewLabel: { fontSize: 10, fontFamily: Typography.fontFamily.semibold, color: colors.success },
  reviewLabelWarning: { color: colors.warning },
  meterInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meterTextInput: { flex: 1, minWidth: 0 },
  textInput: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    fontFamily: Typography.fontFamily.bold,
    backgroundColor: colors.background,
    color: colors.textPrimary,
  },
  captureSheet: { flex: 1, backgroundColor: colors.background },
  captureSheetHeader: {
    minHeight: 60,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  sheetClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sheetHeading: { alignItems: 'center' },
  sheetTitle: { fontSize: 17, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  sheetProgress: { marginTop: 2, fontSize: 11, fontFamily: Typography.fontFamily.semibold, color: colors.textSecondary },
  captureSheetContent: { padding: 20, gap: 12, paddingBottom: 120 },
  captureRoomHeader: { paddingVertical: 8 },
  captureRoomName: { fontSize: 24, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  captureTenant: { marginTop: 4, fontSize: 14, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  captureMeterRow: {
    minHeight: 132,
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  captureMeterCopy: { flex: 1, minWidth: 0 },
  captureMeterTitle: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  captureMeterOld: { marginTop: 5, fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  captureMeterValue: { marginTop: 12, fontSize: 24, fontFamily: Typography.fontFamily.bold, color: colors.primary },
  captureHint: { fontSize: 12, lineHeight: 18, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary },
  captureNav: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    paddingHorizontal: 16, paddingTop: 12,
    flexDirection: 'row', gap: 10,
    borderTopWidth: 1, borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  captureNavButton: { flex: 1 },

  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 8,
    shadowColor: colors.textPrimary,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  bottomBarSummary: { flexShrink: 0, minWidth: 82 },
  bottomSummaryLabel: { fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  bottomSummaryValue: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.primary, marginTop: 2 },
  submitButton: { flex: 1, minWidth: 0, paddingHorizontal: 14 },
  submitButtonText: { fontSize: 14 },

  emptyBox: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptyTitle: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  emptyDesc: { fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary, textAlign: 'center', lineHeight: 18 },
  emptyChecklist: {
    width: '100%',
    gap: 6,
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  emptyCheckItem: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.medium,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  emptyActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    width: '100%',
  },
  emptyPrimaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.primary,
    paddingVertical: 11,
  },
  emptyPrimaryText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textWhite,
  },
  emptySecondaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingVertical: 11,
  },
  emptySecondaryText: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textSecondary,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressCard: {
    width: 280,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    shadowColor: colors.textPrimary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 10,
  },
  progressTitle: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  progressSub: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary, textAlign: 'center' },
});
