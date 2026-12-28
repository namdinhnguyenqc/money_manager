/**
 * TrọCare Mobile — Contract Detail Screen
 * Shows:
 * - Lease Summary (dates, rent, deposit)
 * - Tenant Dossier (phone, CCCD, address)
 * - Applied utility services
 * - Invoice history
 * - Terminate contract modal (settlement refund / collections)
 * - Delete contract action
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import AppIcon from '@/components/ui/AppIcon';
import { useThemeColors, type ThemePalette } from '@/constants/Colors';
import Typography from '@/constants/Typography';
import Card from '@/components/ui/Card';
import StatusBadge from '@/components/ui/StatusBadge';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import DataErrorState from '@/components/ui/DataErrorState';
import { DetailScreenSkeleton, TopLoadingBar } from '@/components/ui/Skeleton';
import { runAfterTransition } from '@/components/ui/Motion';
import { useAppToast } from '@/components/ui/ToastProvider';
import { peekApiCache } from '@/lib/api';
import { useAppResume } from '@/lib/appLifecycle';
import CoTenantsEditor from '@/components/ops/CoTenantsEditor';
import {
  CheckoutSettlementModal,
  EditContractModal,
  RenewContractModal,
} from '@/components/ops/ContractModals';
import {
  loadContract,
  loadDepositRefund,
  loadInvoicesByContract,
  loadTransactionsByContract,
  loadWallets,
  deleteContract,
  updateContract,
  formatDateVN,
  formatMoney,
  getDisplayInvoiceStatus,
  getServiceUnitLabel,
  type CoTenant,
  type Transaction,
} from '@/lib/rentalOps';

export default function ContractDetailScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { showSuccess, showError } = useAppToast();

  // Loading States
  const initialContract = React.useMemo(() => {
    if (!id) return null;
    const cached = peekApiCache<any>(`/rental/contracts/${id}`);
    return cached?.data ?? null;
  }, [id]);
  const [loading, setLoading] = useState(!initialContract);
  const [revalidating, setRevalidating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // Business Data
  const [contract, setContract] = useState<any | null>(initialContract);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [wallets, setWallets] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [depositRefund, setDepositRefund] = useState<any | null>(null);

  // Lifecycle Modals
  const [renewVisible, setRenewVisible] = useState(false);
  const [editVisible, setEditVisible] = useState(false);

  // Co-tenants Modal State
  const [coTenantsModalVisible, setCoTenantsModalVisible] = useState(false);
  const [coTenantsDraft, setCoTenantsDraft] = useState<CoTenant[]>([]);
  const [occupantDraft, setOccupantDraft] = useState('1');
  const [savingCoTenants, setSavingCoTenants] = useState(false);
  const [deleteDialogVisible, setDeleteDialogVisible] = useState(false);

  // Terminate Modal State
  const [terminateVisible, setTerminateVisible] = useState(false);
  
  const fetchData = useCallback(async () => {
    if (!id) return;
    setLoadError('');
    if (contract) setRevalidating(true);
    try {
      const [cData, invData, walletsData, txData, refundData] = await Promise.all([
        loadContract(id, { forceRefresh: true }),
        loadInvoicesByContract(id, { forceRefresh: true }),
        loadWallets({ silentError: true }).catch(() => []),
        loadTransactionsByContract(id).catch(() => []),
        loadDepositRefund(id).catch(() => null),
      ]);

      setContract(cData);
      setInvoices(invData);
      setWallets(walletsData);
      setTransactions(txData);
      setDepositRefund(refundData);
    } catch (e: any) {
      if (!contract) setLoadError(e?.message || 'Không thể tải chi tiết hợp đồng.');
    } finally {
      setLoading(false);
      setRevalidating(false);
      setRefreshing(false);
    }
  }, [id, contract]);

  useEffect(() => {
    return runAfterTransition(() => {
      void fetchData();
    });
  }, [id]);

  useAppResume(
    () => {
      void fetchData();
    },
    { minAwayMs: 5000 },
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const openCoTenantsModal = () => {
    if (!contract) return;
    setCoTenantsDraft(Array.isArray(contract.co_tenants) ? contract.co_tenants : []);
    setOccupantDraft(String(contract.occupant_count || 1));
    setCoTenantsModalVisible(true);
  };

  const handleSaveCoTenants = async () => {
    if (!contract) return;
    setSavingCoTenants(true);
    try {
      await updateContract(contract.id, {
        startDate: contract.start_date || new Date().toISOString().slice(0, 10),
        endDate: contract.end_date || null,
        deposit: Number(contract.deposit_amount ?? contract.contract_deposit ?? 0),
        occupantCount: Math.max(1, Math.round(Number(occupantDraft) || 1)),
        note: contract.note || '',
        coTenants: coTenantsDraft,
      });
      showSuccess('Đã cập nhật danh sách người ở cùng.');
      setCoTenantsModalVisible(false);
      await fetchData();
    } catch (e: any) {
      showError(e?.message || 'Không lưu được danh sách người ở cùng.');
    } finally {
      setSavingCoTenants(false);
    }
  };

  const handleDelete = () => {
    setDeleteDialogVisible(true);
  };

  const confirmDeleteContract = async () => {
    try {
      setActionLoading(true);
      await deleteContract(id!);
      setDeleteDialogVisible(false);
      showSuccess('Hợp đồng đã được xóa.', 'Đã xóa hợp đồng');
      setTimeout(() => router.back(), 600);
    } catch (e: any) {
      showError(e?.message || 'Không thể xóa hợp đồng.', 'Xóa hợp đồng chưa thành công');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading && !contract) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Chi tiết hợp đồng' }} />
        <DetailScreenSkeleton />
      </View>
    );
  }

  if (!contract) {
    return (
      <View style={styles.safe}>
        <Stack.Screen options={{ headerShown: true, title: 'Chi tiết hợp đồng' }} />
        <DataErrorState
          title={loadError ? 'Chưa tải được hợp đồng' : 'Không tìm thấy hợp đồng'}
          message={loadError || 'Hợp đồng có thể đã bị xóa hoặc bạn không có quyền truy cập.'}
          onRetry={fetchData}
        />
      </View>
    );
  }

  const isActive = contract.status === 'active' || contract.status === 'expiring_soon';

  return (
    <View style={styles.safe}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: `HĐ Phòng ${contract.room_name || ''}`.trim(),
        }}
      />
      <TopLoadingBar visible={revalidating && !refreshing} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Header Summary */}
        <Card style={styles.summaryCard}>
          <View style={styles.headerRow}>
            <View style={styles.rowIcon}>
              <AppIcon name="document-text" size={24} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.roomName}>Phòng {contract.room_name}</Text>
              <Text style={styles.tenantName}>Khách: {contract.tenant_name}</Text>
            </View>
            <StatusBadge status={contract.status} type="contract" />
          </View>

          <View style={styles.divider} />

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Giá thuê</Text>
              <Text style={styles.metaVal}>{formatMoney(contract.rent_amount)}</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Tiền cọc thực giữ</Text>
              <Text style={styles.metaVal}>{formatMoney(contract.deposit_amount)}</Text>
            </View>
          </View>
          {contract.deposit_mismatch ? (
            <View style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: colors.warningLight, borderWidth: 1, borderColor: colors.warningBorder }}>
              <Text style={{ fontSize: 12, color: colors.warningDark, fontFamily: Typography.fontFamily.medium }}>
                Tiền cọc thực giữ ({formatMoney(contract.deposit_amount)}) khác mức ghi ban đầu trên HĐ ({formatMoney(contract.contract_deposit || 0)}).
              </Text>
            </View>
          ) : null}

          <View style={[styles.metaGrid, { marginTop: 12 }]}>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Bắt đầu</Text>
              <Text style={styles.metaVal}>
                {formatDateVN(contract.start_date)}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Hết hạn</Text>
              <Text style={styles.metaVal}>
                {formatDateVN(contract.end_date)}
              </Text>
            </View>
          </View>
        </Card>

        {/* Tenant Dossier */}
        <Card style={styles.card}>
          <Text style={styles.sectionHeader}>Thông tin khách thuê</Text>
          <View style={styles.detailRow}>
            <AppIcon name="phone-portrait-outline" size={16} color={colors.textMuted} />
            <Text style={styles.detailLabel}>Số điện thoại:</Text>
            <Text style={styles.detailValue}>{contract.tenant_phone || '—'}</Text>
          </View>
          <View style={styles.detailRow}>
            <AppIcon name="card-outline" size={16} color={colors.textMuted} />
            <Text style={styles.detailLabel}>Số CCCD/ID:</Text>
            <Text style={styles.detailValue}>{contract.tenant_id_card || '—'}</Text>
          </View>
          {contract.tenant_email ? (
            <View style={styles.detailRow}>
              <AppIcon name="mail-outline" size={16} color={colors.textMuted} />
              <Text style={styles.detailLabel}>Email:</Text>
              <Text style={styles.detailValue}>{contract.tenant_email}</Text>
            </View>
          ) : null}
          {contract.tenant_address ? (
            <View style={styles.detailRow}>
              <AppIcon name="location-outline" size={16} color={colors.textMuted} />
              <Text style={styles.detailLabel}>Quê quán:</Text>
              <Text style={styles.detailValue}>{contract.tenant_address}</Text>
            </View>
          ) : null}
          <View style={styles.detailRow}>
            <AppIcon name="people-outline" size={16} color={colors.textMuted} />
            <Text style={styles.detailLabel}>Số người ở:</Text>
            <Text style={styles.detailValue}>{contract.occupant_count || 1} người</Text>
          </View>
          {contract.note ? (
            <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
              <AppIcon name="document-text-outline" size={16} color={colors.textMuted} />
              <Text style={styles.detailLabel}>Ghi chú:</Text>
              <Text style={[styles.detailValue, { flex: 1 }]}>{contract.note}</Text>
            </View>
          ) : null}
        </Card>

        {/* Optional Co-Tenants / Roommates Card */}
        <Card style={styles.card}>
          <View style={styles.coHeaderRow}>
            <View style={styles.coTitleRow}>
              <AppIcon name="people-outline" size={18} color={colors.primary} />
              <Text style={[styles.sectionHeader, { marginBottom: 0 }]}>
                Người ở cùng ({Array.isArray(contract.co_tenants) ? contract.co_tenants.length : 0})
              </Text>
            </View>
            <Button
              title="Quản lý"
              variant="soft-primary"
              size="xs"
              onPress={openCoTenantsModal}
              icon={<AppIcon name="person-add-outline" size={14} color={colors.primaryDark} />}
            />
          </View>
          {Array.isArray(contract.co_tenants) && contract.co_tenants.length > 0 ? (
            <View style={styles.coList}>
              {contract.co_tenants.map((person: CoTenant, idx: number) => (
                <View key={person.id || idx} style={styles.coItem}>
                  <View style={styles.coItemTop}>
                    <Text style={styles.coItemName}>
                      {person.name || `Người ở cùng #${idx + 1}`}
                    </Text>
                    {person.relationship ? (
                      <View style={styles.coRelBadge}>
                        <Text style={styles.coRelText}>{person.relationship}</Text>
                      </View>
                    ) : null}
                  </View>
                  {person.phone || person.idCard ? (
                    <Text style={styles.coItemMeta}>
                      {[
                        person.phone ? `SĐT: ${person.phone}` : null,
                        person.idCard ? `CCCD: ${person.idCard}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyCoText}>
              Chưa ghi nhận người ở cùng. Nếu phòng ở 2–3 người, bấm Quản lý để thêm (không bắt buộc).
            </Text>
          )}
        </Card>

        {/* Applied Services */}
        {contract.applied_services_snapshot && contract.applied_services_snapshot.length > 0 && (
          <Card style={styles.card}>
            <Text style={styles.sectionHeader}>Dịch vụ tiện ích áp dụng</Text>
            {contract.applied_services_snapshot.map((s: any) => (
              <View key={s.service_id} style={styles.serviceRow}>
                <AppIcon name="checkmark-circle" size={16} color={colors.primary} />
                <Text style={styles.serviceName}>{s.name}</Text>
                <Text style={styles.servicePrice}>
                  {formatMoney(s.applied_unit_price || s.unit_price)}
                  {getServiceUnitLabel(s)}
                </Text>
              </View>
            ))}
          </Card>
        )}

        {/* Invoice History */}
        <Card style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={styles.sectionHeader}>Lịch sử hóa đơn ({invoices.length})</Text>
            {contract.room_id ? (
              <TouchableOpacity
                onPress={() =>
                  router.push({
                    pathname: '/room/invoices',
                    params: {
                      roomId: String(contract.room_id),
                      contractId: String(contract.id),
                      roomName: String(contract.room_name || ''),
                      tenantName: String(contract.tenant_name || ''),
                    },
                  } as any)
                }
                activeOpacity={0.72}
              >
                <Text style={{ fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.primary }}>
                  Tất cả HĐ phòng →
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {invoices.length === 0 ? (
            <Text style={styles.emptyText}>Chưa có hóa đơn nào được tạo.</Text>
          ) : (
            <View style={styles.invoicesList}>
              {invoices.map((inv) => {
                const status = getDisplayInvoiceStatus(inv);
                return (
                  <TouchableOpacity
                    key={inv.id}
                    style={styles.invoiceItem}
                    onPress={() => router.push(`/invoice/${inv.id}`)}
                    activeOpacity={0.7}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.invoiceLabel}>
                        Hóa đơn T{inv.month}/{inv.year}
                      </Text>
                      <Text style={styles.invoiceMeta}>Tổng: {formatMoney(inv.total_amount)}</Text>
                    </View>
                    <StatusBadge status={status} type="invoice" />
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </Card>

        {/* Deposit Refund Summary (for terminated contracts) */}
        {depositRefund ? (
          <Card style={styles.card}>
            <Text style={styles.sectionHeader}>Biên bản hoàn cọc & quyết toán</Text>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Đã hoàn cọc:</Text>
              <Text style={[styles.detailValue, { color: colors.successDark }]}>
                {formatMoney(depositRefund.refund_amount ?? depositRefund.refundAmount ?? 0)}
              </Text>
            </View>
            {depositRefund.refund_date ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Ngày quyết toán:</Text>
                <Text style={styles.detailValue}>{formatDateVN(depositRefund.refund_date)}</Text>
              </View>
            ) : null}
            {depositRefund.note ? (
              <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.detailLabel}>Ghi chú:</Text>
                <Text style={[styles.detailValue, { flex: 1 }]}>{depositRefund.note}</Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        {/* Contract Transaction Ledger */}
        {transactions.length > 0 ? (
          <Card style={styles.card}>
            <Text style={styles.sectionHeader}>Lịch sử thu chi ({transactions.length})</Text>
            {transactions.slice(0, 8).map((tx, idx) => (
              <View
                key={tx.id || idx}
                style={[styles.serviceRow, idx === Math.min(transactions.length, 8) - 1 && { borderBottomWidth: 0 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.serviceName} numberOfLines={1}>{tx.description || 'Giao dịch'}</Text>
                  <Text style={styles.invoiceMeta}>{formatDateVN(tx.date)}{tx.wallet_name ? ` · ${tx.wallet_name}` : ''}</Text>
                </View>
                <Text style={[styles.servicePrice, { color: tx.type === 'income' ? colors.successDark : colors.dangerDark, fontVariant: ['tabular-nums'] }]}>
                  {tx.type === 'income' ? '+' : '-'}{formatMoney(tx.amount)}
                </Text>
              </View>
            ))}
          </Card>
        ) : null}

        {/* Operational buttons */}
        {(() => {
          const nowDate = new Date();
          const curMonthInv = invoices.find(
            (inv) => Number(inv.month) === nowDate.getMonth() + 1 && Number(inv.year) === nowDate.getFullYear(),
          );
          return (
        <View style={styles.actionsContainer}>
          {isActive && (
            curMonthInv ? (
              <Button
                title={`Xem hóa đơn T${curMonthInv.month}/${curMonthInv.year}`}
                variant="soft-primary"
                onPress={() => router.push(`/invoice/${curMonthInv.id}` as any)}
                icon={<AppIcon name="receipt-outline" size={16} color={colors.primaryDark} />}
                style={styles.actionBtn}
              />
            ) : (
              <Button
                title="Tạo hóa đơn tháng này"
                variant="primary"
                onPress={() => router.push(`/invoice/new?contract_id=${contract.id}`)}
                icon={<AppIcon name="add" size={16} color={colors.textWhite} />}
                style={styles.actionBtn}
              />
            )
          )}

          {isActive && (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button
                title="Gia hạn HĐ"
                variant="soft-primary"
                size="sm"
                onPress={() => setRenewVisible(true)}
                icon={<AppIcon name="calendar-outline" size={16} color={colors.primaryDark} />}
                style={{ flex: 1 }}
              />
              <Button
                title="Sửa HĐ"
                variant="outline"
                size="sm"
                onPress={() => setEditVisible(true)}
                icon={<AppIcon name="create-outline" size={16} color={colors.textPrimary} />}
                style={{ flex: 1 }}
              />
            </View>
          )}

          {isActive && (
            <Button
              title="Quyết toán & Trả phòng"
              variant="success"
              onPress={() => setTerminateVisible(true)}
              icon={<AppIcon name="document-attach-outline" size={16} color={colors.textWhite} />}
              style={styles.actionBtn}
            />
          )}

          <Button
            title="Xem / In hợp đồng"
            variant="outline"
            onPress={() => router.push(`/contract/${contract.id}/print`)}
            icon={<AppIcon name="print-outline" size={16} color={colors.primary} />}
            style={styles.actionBtn}
          />

          {!isActive && (
            <Button
              title="Xóa hợp đồng"
              variant="danger-outline"
              onPress={handleDelete}
              icon={<AppIcon name="trash-outline" size={16} color={colors.dangerDark} />}
              style={styles.actionBtn}
              disabled={actionLoading}
            />
          )}
        </View>
          );
        })()}
      </ScrollView>

      <RenewContractModal
        visible={renewVisible}
        contract={contract}
        onClose={() => setRenewVisible(false)}
        onRenewed={() => {
          setRenewVisible(false);
          void fetchData();
        }}
      />

      <EditContractModal
        visible={editVisible}
        contract={contract}
        onClose={() => setEditVisible(false)}
        onSaved={() => {
          setEditVisible(false);
          void fetchData();
        }}
      />

      <CheckoutSettlementModal
        visible={terminateVisible}
        contract={contract}
        wallets={wallets}
        onClose={() => setTerminateVisible(false)}
        onTerminated={() => {
          setTerminateVisible(false);
          void fetchData();
        }}
      />

      {/* Co-Tenants Management Modal */}
      <Modal
        visible={coTenantsModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !savingCoTenants && setCoTenantsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <SafeAreaView style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Người ở cùng · Phòng {contract.room_name}</Text>
              <TouchableOpacity
                onPress={() => !savingCoTenants && setCoTenantsModalVisible(false)}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Đóng"
              >
                <AppIcon name="close" size={22} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
              <CoTenantsEditor
                items={coTenantsDraft}
                onChange={setCoTenantsDraft}
                onSuggestedOccupantCount={(suggested) => setOccupantDraft(String(suggested))}
              />
              <Input
                label={`Tổng số người ở phòng ${contract.room_name}`}
                keyboardType="numeric"
                value={occupantDraft}
                onChangeText={setOccupantDraft}
                hint="Tự đồng bộ theo khách đứng tên + người ở cùng (dùng tính phí đầu người)."
              />
              <Button
                title="Lưu người ở cùng"
                variant="primary"
                size="md"
                fullWidth
                loading={savingCoTenants}
                onPress={handleSaveCoTenants}
              />
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>

      <ConfirmDialog
        visible={deleteDialogVisible}
        title="Xóa hợp đồng?"
        message="Hành động này sẽ xóa hợp đồng vĩnh viễn và đưa phòng trở lại trạng thái trống. Bạn có chắc chắn?"
        confirmLabel="Xóa hợp đồng"
        variant="danger"
        loading={actionLoading}
        onCancel={() => setDeleteDialogVisible(false)}
        onConfirm={confirmDeleteContract}
      />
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
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16.5,
    fontFamily: Typography.fontFamily.bold,
    color: colors.textPrimary,
    letterSpacing: -0.25,
  },
  loadingContainer: { flex: 1, padding: 16, gap: 14, backgroundColor: colors.background },
  errorText: { fontSize: 14, fontFamily: Typography.fontFamily.regular, color: colors.danger, textAlign: 'center' },
  card: { padding: 16, backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border },
  summaryCard: { padding: 18, backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  roomName: { fontSize: 18, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, letterSpacing: -0.3 },
  tenantName: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 14 },
  metaGrid: { flexDirection: 'row', gap: 16 },
  metaItem: { flex: 1 },
  metaLabel: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textMuted },
  metaVal: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, marginTop: 2, fontVariant: ['tabular-nums'] },
  coHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 },
  coTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  coList: { gap: 8 },
  coItem: { backgroundColor: colors.background, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 4 },
  coItemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  coItemName: { fontSize: 14, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  coRelBadge: { backgroundColor: colors.surfaceMuted, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9999 },
  coRelText: { fontSize: 11, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  coItemMeta: { fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  emptyCoText: { fontSize: 13, lineHeight: 18, fontFamily: Typography.fontFamily.regular, color: colors.textMuted },
  sectionHeader: { fontSize: 15, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary, marginBottom: 12, letterSpacing: -0.3 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  detailLabel: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary, width: 90 },
  detailValue: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  serviceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  serviceName: { flex: 1, fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  servicePrice: { fontSize: 13, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  emptyText: { fontSize: 12, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, textAlign: 'center', paddingVertical: 12 },
  invoicesList: { gap: 10 },
  invoiceItem: { flexDirection: 'row', alignItems: 'center', padding: 12, backgroundColor: colors.background, borderRadius: 10, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.borderLight },
  invoiceLabel: { fontSize: 13, fontFamily: Typography.fontFamily.semibold, color: colors.textPrimary },
  invoiceMeta: { fontSize: 11, fontFamily: Typography.fontFamily.regular, color: colors.textMuted, marginTop: 2 },
  actionsContainer: { gap: 10, marginTop: 14 },
  actionBtn: { paddingVertical: 12 },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, height: '80%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  modalTitle: { fontSize: 16, fontFamily: Typography.fontFamily.bold, color: colors.textPrimary },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceMuted, justifyContent: 'center', alignItems: 'center' },
  modalIntro: { fontSize: 13, fontFamily: Typography.fontFamily.regular, color: colors.textSecondary, lineHeight: 18, marginBottom: 12 },
  pickerLabel: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary, marginBottom: 8 },
  pickerRow: { flexDirection: 'row', gap: 8 },
  walletItem: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: 'transparent', marginRight: 8 },
  walletItemActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  walletText: { fontSize: 12, fontFamily: Typography.fontFamily.medium, color: colors.textSecondary },
  walletTextActive: { color: colors.primary },
});
