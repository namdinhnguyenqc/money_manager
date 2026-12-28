/**
 * TrọCare Mobile — Rental & Operations API Helpers
 * Ported from web-admin/src/lib/rentalOps.ts
 */

import { z } from 'zod';
import { apiGet, apiPost, apiDelete, apiPatch, apiPut, type RequestOptions } from './api';
import {
  CoTenant,
  encodeNoteWithCoTenants,
  extractCoTenants,
  sanitizeCoTenants,
  stripCoTenantsFromNote,
} from './coTenants';

export type { CoTenant };

export type ContractStatus = 'active' | 'expiring_soon' | 'ended' | 'expired' | 'cancelled';
export type InvoiceStatus = 'paid' | 'partial' | 'sent' | 'overdue' | 'draft' | 'carried_forward' | 'merged' | 'merged_paid';
export type RoomStatus = 'vacant' | 'occupied' | 'maintenance' | 'reserved' | 'expiring_soon' | 'expired' | 'disabled';

export type TenantInput = {
  name: string;
  phone?: string;
  email?: string;
  idCard?: string;
  address?: string;
};

export type TenantValidationResult =
  | { ok: true; data: Required<Pick<TenantInput, 'name'>> & Pick<TenantInput, 'phone' | 'idCard' | 'email' | 'address'> }
  | { ok: false; fieldErrors: Record<string, string> };

export class RentalValidationError extends Error {
  fieldErrors: Record<string, string>;

  constructor(fieldErrors: Record<string, string>) {
    super(Object.values(fieldErrors)[0] || 'Thông tin khách thuê không hợp lệ.');
    this.name = 'RentalValidationError';
    this.fieldErrors = fieldErrors;
  }
}

const tenantInputSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập họ tên khách thuê.'),
  phone: z
    .string()
    .trim()
    .optional()
    .or(z.literal(''))
    .refine((val) => !val || (val.length === 10 && /^\d+$/.test(val)), {
      message: 'Số điện thoại phải có đúng 10 chữ số.',
    }),
  email: z.string().trim().optional().refine((value) => !value || z.string().email().safeParse(value).success, 'Email không hợp lệ.'),
  idCard: z.string().trim().optional().or(z.literal('')).refine((val) => !val || (val.length === 12 && /^\d+$/.test(val)), {
    message: 'CCCD phải có đúng 12 số.',
  }),
  address: z.string().trim().optional(),
});

export function onlyDigits(value: string, maxLength?: number) {
  const digits = String(value || '').replace(/\D/g, '');
  return typeof maxLength === 'number' ? digits.slice(0, maxLength) : digits;
}

/** Tính tiền phòng tháng đầu từ ngày nhận phòng đến hết tháng, bao gồm ngày nhận phòng. */
export function calculateProratedRoomFee(
  monthlyRent: number,
  contractStartDate: string | null | undefined,
  billingMonth: number,
  billingYear: number,
) {
  const rent = Math.max(0, Number(monthlyRent || 0));
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(contractStartDate || '');
  if (!match) return Math.round(rent);
  const startYear = Number(match[1]);
  const startMonth = Number(match[2]);
  const startDay = Number(match[3]);
  if (startYear !== billingYear || startMonth !== billingMonth || startDay <= 1) return Math.round(rent);
  const daysInMonth = new Date(billingYear, billingMonth, 0).getDate();
  if (startDay > daysInMonth) return Math.round(rent);
  return Math.round((rent * (daysInMonth - startDay + 1)) / daysInMonth);
}

export function getRoomFeeProration(
  contractStartDate: string | null | undefined,
  billingMonth: number,
  billingYear: number,
) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(contractStartDate || '');
  if (!match || Number(match[1]) !== billingYear || Number(match[2]) !== billingMonth) return null;
  const startDay = Number(match[3]);
  const daysInMonth = new Date(billingYear, billingMonth, 0).getDate();
  if (startDay <= 1 || startDay > daysInMonth) return null;
  return { billableDays: daysInMonth - startDay + 1, daysInMonth };
}

const normalizeVnPhone = (raw: string) => {
  const digits = onlyDigits(raw);
  if (digits.startsWith('84') && digits.length >= 11 && digits.length <= 12) {
    return `0${digits.slice(2)}`;
  }
  return digits;
};

export function validateTenantInput(input: TenantInput): TenantValidationResult {
  const parsed = tenantInputSchema.safeParse({
    ...input,
    name: input.name ?? '',
    phone: normalizeVnPhone(input.phone ?? ''),
    idCard: onlyDigits(input.idCard ?? ''),
    email: input.email ?? '',
    address: input.address ?? '',
  });
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])),
    };
  }
  return { ok: true, data: parsed.data };
}

export function getTenantValidationMessage(errors: Record<string, string>) {
  return Object.values(errors).filter(Boolean).join(' ');
}

export type BoardingHouse = {
  id: string;
  name: string;
  address?: string;
  description?: string;
  status?: 'ACTIVE' | 'INACTIVE';
};

export type RentalRoom = {
  id: string;
  owner_room_id?: string | null;
  name: string;
  price: number;
  area?: number;
  max_people?: number;
  status?: 'vacant' | 'occupied' | 'maintenance' | string;
  has_ac?: boolean;
  num_people?: number;
  tenant_id?: string | null;
  tenant_name?: string | null;
  tenant_phone?: string | null;
  tenant_id_card?: string | null;
  tenant_address?: string | null;
  tenant_email?: string | null;
  contract_id?: string | null;
  deposit?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  rent_amount?: number | null;
  billing_day?: number | null;
  note?: string | null;
  latest_invoice_id?: string | null;
  latest_invoice_label?: string | null;
  latest_invoice_status?: 'PAID' | 'PARTIAL' | 'UNPAID' | 'READY_TO_BILL' | 'VACANT' | string | null;
  latest_invoice_total?: number;
  outstanding_amount?: number;
  is_expired?: boolean;
  boarding_house_id?: string;
  block_id?: string | null;
  block_name?: string | null;
  reservation_deposit_id?: string | null;
  reservation_tenant_name?: string | null;
  reservation_tenant_phone?: string | null;
  reservation_amount?: number | null;
  reservation_paid_amount?: number | null;
  reservation_target_amount?: number | null;
  reservation_status?: string | null;
  reservation_date?: string | null;
  reservation_note?: string | null;
};

export type ContractView = {
  id: string;
  room_id: string;
  facility_id?: string;
  room_name: string;
  room_price?: number;
  has_ac?: boolean;
  tenant_name: string;
  tenant_phone?: string;
  tenant_id_card?: string;
  tenant_email?: string;
  tenant_address?: string;
  start_date?: string | null;
  end_date?: string | null;
  rent_amount: number;
  deposit_amount?: number;
  billing_day?: number;
  electric_start?: number;
  water_start?: number;
  occupant_count?: number | null;
  co_tenants?: CoTenant[];
  applied_services_snapshot?: AppliedServiceSnapshot[] | null;
  note?: string;
  status: ContractStatus;
  contract_deposit?: number;
  deposit_mismatch?: boolean;
};

export type ServiceConfig = {
  id: string;
  name: string;
  type: 'fixed' | 'per_person' | 'per_room' | 'metered' | 'meter' | string;
  unit_price: number;
  unit_price_ac?: number;
  unit?: string;
  icon?: string | null;
  active?: boolean;
};

export type AppliedServiceSnapshot = {
  service_id: string;
  name: string;
  category: 'electricity' | 'water' | 'wifi' | 'trash' | 'parking' | 'other' | string;
  type: 'fixed' | 'per_person' | 'per_room' | 'metered' | 'meter' | string;
  unit?: string;
  display_unit?: string;
  unit_price: number;
  unit_price_ac?: number;
  applied_unit_price: number;
  occupant_count?: number | null;
  quantity?: number | null;
  amount?: number | null;
  is_metered?: boolean;
};

export type OwnerRoom = {
  id: string;
  rentalRoomId?: string | null;
  name: string;
  price: number;
  status?: 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE' | string;
  tenantName?: string | null;
  contractId?: string | null;
  latestInvoiceStatus?: string | null;
};

/** Payment details resolved by the server (account + VietQR), shared by every screen. */
export type InvoicePayment = {
  account: {
    source: 'channel' | 'bank_config' | 'settings';
    channelId: string | null;
    provider: string | null;
    displayName: string | null;
    bankId: string;
    accountNo: string;
    accountName: string;
    staticQrUrl: string | null;
  } | null;
  amount: number;
  content: string;
  qrUrl: string | null;
};

export type Invoice = {
  payment?: InvoicePayment | null;
  id: string;
  room_id: string;
  contract_id: string;
  month: number;
  year: number;
  room_fee?: number;
  total_amount: number;
  paid_amount?: number;
  previous_debt?: number;
  previous_credit?: number;
  due_date?: string | null;
  /** Amount of this bill moved onto a later invoice ("cấn nợ kỳ trước"); nothing is left to collect here. */
  carried_forward_amount?: number;
  carriedForward?: boolean;
  mergedInto?: { id: string; month: number; year: number; amount: number; state?: 'pending' | 'paid' | string } | null;
  mergedFrom?: Array<{ id: string; month: number; year: number; amount: number; state?: string }>;
  mergeCandidate?: { id: string; month: number; year: number } | null;
  paymentInvoice?: { id: string; month: number; year: number } | null;
  status?: string;
  room_name?: string;
  tenant_name?: string;
  tenant_phone?: string;
  elec_old?: number | null;
  elec_new?: number | null;
  water_old?: number | null;
  water_new?: number | null;
  items?: Array<{ id?: string; name: string; detail?: string; amount: number }>;
  transaction_id?: string | null;
  payment_code?: string | null;
  paymentCode?: string | null;
  payment_channel_id?: string | null;
  paymentChannelId?: string | null;
  payment_channel?: PaymentChannel | null;
  remaining_amount?: number;
  remainingAmount?: number;
  created_at?: string;
  updated_at?: string;
};

export type Wallet = {
  id: string;
  name: string;
  balance?: number;
  type?: string;
  color?: string;
};

export type Transaction = {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  description?: string;
  date: string;
  wallet_id?: string;
  wallet_name?: string;
  category_id?: string;
  category_name?: string;
  invoice_id?: string | null;
  source?: string;
  external_ref?: string | null;
  metadata?: Record<string, any>;
};

export type PaymentChannel = {
  id: string;
  provider: 'sepay' | 'bank_transfer' | 'cash' | 'manual' | string;
  display_name?: string;
  displayName?: string;
  bank_id?: string | null;
  bankId?: string | null;
  account_no?: string | null;
  accountNo?: string | null;
  account_name?: string | null;
  accountName?: string | null;
  wallet_id?: string | null;
  walletId?: string | null;
  enabled?: boolean;
  auto_reconcile_enabled?: boolean;
  autoReconcileEnabled?: boolean;
  is_default?: boolean;
  isDefault?: boolean;
  config?: Record<string, any>;
};

export type FacilityRoomSummary = {
  total: number;
  vacant: number;
  occupied: number;
  maintenance: number;
};

export const formatMoney = (value?: number | null) =>
  `${new Intl.NumberFormat('vi-VN').format(Math.round(Number(value || 0)))}\u00A0₫`;

/** Standard DD/MM/YYYY date formatter across all mobile screens (keeps ISO only inside inputs). */
export const formatDateVN = (value?: string | Date | null, fallback = '—'): string => {
  if (!value) return fallback;
  if (typeof value === 'string') {
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return typeof value === 'string' ? value : fallback;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
};

export const getInvoiceRemainingAmount = (invoice?: Invoice | null) => {
  if (!invoice) return 0;
  return Math.max(0, Number(invoice.total_amount || 0) - Number(invoice.paid_amount || 0));
};

export const buildInvoiceQrUrl = (invoice: Invoice, fallback?: { bankId?: string; accountNo?: string }) => {
  // Prefer the server's QR (same account and amount on every screen).
  if (invoice.payment) return invoice.payment.qrUrl || '';
  const channel = invoice.payment_channel;
  const bankId = channel?.bank_id || channel?.bankId || fallback?.bankId || '';
  const accountNo = channel?.account_no || channel?.accountNo || fallback?.accountNo || '';
  // Only what is left to pay: a paid invoice gets no QR rather than one for the full total.
  const amount = getInvoiceRemainingAmount(invoice);
  const addInfo = invoice.payment_code || invoice.paymentCode || '';

  if (!bankId || !accountNo || !addInfo || amount <= 0) return '';
  return `https://img.vietqr.io/image/${String(bankId).replace(/\s/g, '')}-${String(accountNo).replace(/\s/g, '')}-compact2.png?amount=${Math.round(amount)}&addInfo=${encodeURIComponent(addInfo)}`;
};

/**
 * What an invoice screen shows in its payment box. The server resolves the
 * account and QR; this only reads them (with a plain fallback for old responses).
 */
export const invoicePaymentView = (invoice: Invoice) => {
  const payment = invoice.payment;
  const channel = invoice.payment_channel;
  const account = payment?.account;
  const amount = payment ? payment.amount : getInvoiceRemainingAmount(invoice);
  const qrUrl = buildInvoiceQrUrl(invoice);
  return {
    bankId: account?.bankId ?? (channel?.bank_id || channel?.bankId || ''),
    accountNo: account?.accountNo ?? (channel?.account_no || channel?.accountNo || ''),
    accountName: account?.accountName ?? (channel?.account_name || channel?.accountName || ''),
    provider: account?.provider ?? channel?.provider ?? null,
    content: payment?.content ?? (invoice.payment_code || invoice.paymentCode || ''),
    amount,
    qrUrl,
    /** The owner's uploaded QR image: no amount or code, so only when no account is set. */
    staticQrUrl: !qrUrl && amount > 0 ? account?.staticQrUrl || null : null,
    hasAccount: Boolean(account?.bankId && account?.accountNo) || Boolean((channel?.bank_id || channel?.bankId) && (channel?.account_no || channel?.accountNo)),
  };
};

export const currentPeriod = () => {
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
};

export const normalizeRoomStatusValue = (status?: string | null): RoomStatus => {
  const stat = String(status || '').toLowerCase();
  if (stat === 'available' || stat === 'vacant') return 'vacant';
  if (stat === 'occupied' || stat === 'occupied_soon') return 'occupied';
  if (stat === 'maintenance') return 'maintenance';
  if (stat === 'reserved') return 'reserved';
  if (stat === 'disabled') return 'disabled';
  if (stat === 'expired') return 'expired';
  return 'vacant';
};

export function todayInVietnam(): string {
  const now = new Date();
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return vnTime.toISOString().slice(0, 10);
}

/**
 * Mirrors backend owner.ts `isDepositTransactionRow` so mobile never double-counts
 * security deposits as operating revenue or refunds as operating expense.
 */
export function isDepositTransactionRow(tx: {
  categories?: { name?: string | null }[] | { name?: string | null } | null;
  category_name?: string | null;
  description?: string | null;
  metadata?: any;
}): boolean {
  if (tx?.metadata && typeof tx.metadata === 'object' && tx.metadata.is_deposit === true) {
    return true;
  }
  const categoryRow = Array.isArray(tx?.categories) ? tx.categories[0] : tx?.categories;
  const category = String(categoryRow?.name || tx?.category_name || '').toLowerCase();
  const desc = String(tx?.description || '').toLowerCase();
  return (
    category.includes('cọc') ||
    category.includes('deposit') ||
    desc.includes('tiền cọc') ||
    desc.includes('cọc phòng') ||
    desc.includes('deposit')
  );
}

export const normalizeInvoiceStatus = (invoice?: Invoice | null): InvoiceStatus => {
  if (!invoice) return 'draft';

  const total = Math.round(Number(invoice.total_amount || 0));
  const paid = Math.round(Number(invoice.paid_amount || 0));
  const balance = total - paid;
  const status = String(invoice.status || '').toLowerCase();

  if (invoice.mergedInto) {
    return invoice.mergedInto.state === 'paid' ? 'merged_paid' : 'merged';
  }
  if (Number(invoice.carried_forward_amount || 0) > 0 || invoice.carriedForward) {
    return 'carried_forward';
  }
  if (balance <= 0 && (total > 0 || status === 'paid')) return 'paid';
  if (paid > 0 && balance > 0) return 'partial';

  if (status === 'overdue') return 'overdue';
  if (status === 'draft') return 'draft';

  return 'sent';
};

/**
 * Exact parity with web-admin/src/app/(owner-ops)/invoices/page.tsx `getDisplayInvoiceStatus`.
 * Checks merged state, carried-forward state, paid/partial balance, due_date vs Vietnam today,
 * and prior-period carryover.
 */
export function getDisplayInvoiceStatus(
  invoice?: Invoice | null,
  period?: { month: number; year: number },
): InvoiceStatus {
  if (!invoice) return 'draft';
  const base = normalizeInvoiceStatus(invoice);
  if (base === 'paid' || base === 'merged' || base === 'merged_paid' || base === 'carried_forward') {
    return base;
  }

  const total = Math.round(Number(invoice.total_amount || 0));
  const paid = Math.round(Number(invoice.paid_amount || 0));
  const remaining = Math.max(0, total - paid);
  if (remaining <= 0) return 'paid';

  if (base === 'overdue') return 'overdue';

  const dueDate = invoice.due_date ? String(invoice.due_date).slice(0, 10) : '';
  if (dueDate && todayInVietnam() > dueDate) {
    return 'overdue';
  }

  if (period) {
    const isBefore =
      Number(invoice.year) < period.year ||
      (Number(invoice.year) === period.year && Number(invoice.month) < period.month);
    if (isBefore) return 'overdue';
  }

  return base;
}

/**
 * True iff an invoice still has collectible money (excludes paid, merged, and carried-forward bills).
 */
export function isInvoiceUnpaid(invoice?: Invoice | null): boolean {
  if (!invoice) return false;
  if (invoice.mergedInto || invoice.carriedForward || Number(invoice.carried_forward_amount || 0) > 0) {
    return false;
  }
  const total = Math.round(Number(invoice.total_amount || 0));
  const paid = Math.round(Number(invoice.paid_amount || 0));
  if (total - paid <= 0) return false;
  return String(invoice.status || '').toLowerCase() !== 'paid';
}

export const normalizeRoomStatus = (room: RentalRoom): RoomStatus => {
  if (room.is_expired) return 'expired' as any;
  if (isContractSoonEnding(room)) return 'expiring_soon';
  return normalizeRoomStatusValue(room.status);
};

export const roomStatusLabel = (status: RoomStatus | string) => {
  if (status === 'occupied') return 'Đang thuê';
  if (status === 'reserved') return 'Đã cọc';
  if (status === 'maintenance') return 'Bảo trì';
  if (status === 'expiring_soon') return 'Sắp hết HĐ';
  if (status === 'expired') return 'Quá hạn HĐ';
  if (status === 'disabled') return 'Ngưng SD';
  return 'Trống';
};

export function normalizeAppliedServicesSnapshot(snapshot: any[] | null | undefined): AppliedServiceSnapshot[] | null {
  if (!Array.isArray(snapshot)) return null;
  return snapshot.map((s: any) => {
    const name = String(s.name || "");
    const isElec = name.toLowerCase().includes("điện") || name.toLowerCase().includes("dien") || name.toLowerCase().includes("electric") || String(s.type || "").toLowerCase().includes("meter");
    const isWater = name.toLowerCase().includes("nước") || name.toLowerCase().includes("nuoc") || name.toLowerCase().includes("water");
    const category = s.category || (isElec ? "electricity" : (isWater ? "water" : "other"));
    const type = String(s.type || s.calculation_type || s.service_type || s.billing_type || "fixed").toLowerCase();
    
    const unitPrice = Number(s.unit_price ?? s.price ?? s.unitPrice ?? 0);
    const applied_unit_price = Number(s.applied_unit_price ?? s.unit_price ?? s.price ?? s.unitPrice ?? 0);
    const amount = s.amount != null ? Number(s.amount) : (s.monthlyPrice || s.monthlyAmount || s.monthly_price || s.monthly_amount || null);
    
    return {
      ...s,
      service_id: s.service_id || s.id || s.serviceId,
      name,
      category,
      type,
      unit_price: unitPrice,
      applied_unit_price: applied_unit_price,
      amount,
    };
  });
}

export const toContractView = (room: RentalRoom): ContractView | null => {
  if (!room.contract_id) return null;
  return {
    id: room.contract_id!,
    room_id: room.id,
    facility_id: room.boarding_house_id || 'default',
    room_name: room.name,
    tenant_name: room.tenant_name || 'Khách thuê',
    tenant_phone: room.tenant_phone || '',
    tenant_id_card: room.tenant_id_card || '',
    tenant_email: room.tenant_email || '',
    tenant_address: room.tenant_address || '',
    start_date: room.start_date || null,
    end_date: room.end_date || null,
    rent_amount: Number(room.rent_amount || room.price || 0),
    deposit_amount: Number(room.deposit || 0),
    billing_day: Number(room.billing_day || 5),
    electric_start: 0,
    water_start: 0,
    occupant_count: Number((room as any).occupant_count ?? room.num_people ?? 1),
    co_tenants: extractCoTenants(room as any),
    applied_services_snapshot: normalizeAppliedServicesSnapshot((room as any).applied_services_snapshot),
    note: stripCoTenantsFromNote(room.note),
    status: room.status === 'occupied' ? (isContractSoonEnding(room) ? 'expiring_soon' : 'active') : 'ended',
  };
};

const toContractViewFromApi = (contract: any): ContractView => ({
  id: contract.id,
  room_id: contract.room_id,
  facility_id: contract.facility_id ?? contract.boarding_house_id ?? undefined,
  room_name: contract.room_name || '',
  room_price: Number(contract.room_price || 0),
  has_ac: Boolean(contract.has_ac),
  tenant_name: contract.tenant_name || 'Khách thuê',
  tenant_phone: contract.tenant_phone || '',
  tenant_id_card: contract.tenant_id_card || '',
  tenant_email: contract.tenant_email || '',
  tenant_address: contract.tenant_address || '',
  start_date: contract.start_date || null,
  end_date: contract.end_date || null,
  rent_amount: Number(contract.rent_amount || contract.room_price || 0),
  deposit_amount: Number(contract.deposit_amount ?? contract.deposit ?? 0),
  contract_deposit: contract.contract_deposit != null ? Number(contract.contract_deposit) : undefined,
  deposit_mismatch: Boolean(contract.deposit_mismatch),
  billing_day: Number(contract.billing_day || 5),
  electric_start: contract.electric_start != null ? Number(contract.electric_start) : 0,
  water_start: contract.water_start != null ? Number(contract.water_start) : 0,
  occupant_count: contract.occupant_count != null ? Number(contract.occupant_count) : Number(contract.num_people || 1),
  co_tenants: extractCoTenants(contract),
  applied_services_snapshot: normalizeAppliedServicesSnapshot(contract.applied_services_snapshot),
  note: stripCoTenantsFromNote(contract.note),
  status: ['terminated', 'ended', 'cancelled'].includes(String(contract.status || '').toLowerCase())
    ? 'ended'
    : contract.is_expired
    ? ('expired' as any)
    : 'active',
});

export const getServiceCategory = (service: Pick<ServiceConfig, 'name'> | Pick<AppliedServiceSnapshot, 'name'>) => {
  const name = String(service?.name || '').toLowerCase();
  if (name.includes('điện') || name.includes('dien') || name.includes('electric')) return 'electricity';
  if (name.includes('nước') || name.includes('nuoc') || name.includes('water')) return 'water';
  if (name.includes('wifi')) return 'wifi';
  if (name.includes('rác') || name.includes('rac')) return 'trash';
  if (name.includes('xe') || name.includes('parking') || name.includes('gửi')) return 'parking';
  return 'other';
};

export const getServiceUnitLabel = (service: Pick<ServiceConfig, 'type' | 'unit' | 'name'> | Pick<AppliedServiceSnapshot, 'type' | 'unit' | 'name' | 'display_unit'>) => {
  if ('display_unit' in service && service.display_unit) return service.display_unit;
  const type = String(service.type || '').toLowerCase();
  if (type === 'per_person') return '/người';
  if (type === 'per_room') return '/phòng';
  if (type === 'meter' || type === 'metered') return getServiceCategory(service) === 'water' ? '/m³' : '/kWh';
  return service.unit ? `/${service.unit}` : '/tháng';
};

export const describeServiceType = (service: Pick<ServiceConfig, 'type' | 'name'> | Pick<AppliedServiceSnapshot, 'type' | 'name'>) => {
  const type = String(service.type || '').toLowerCase();
  if (type === 'meter' || type === 'metered') return 'Theo số đo';
  if (type === 'per_person') return 'Theo người';
  if (type === 'per_room') return 'Theo phòng';
  return 'Cố định';
};

export const roomStatusMeta = (status?: string, soonEnding = false, isExpired = false) => {
  const norm = String(status || '').toLowerCase();
  if (isExpired || norm === 'expired') return { label: 'Quá hạn HĐ', className: 'border-red-200 bg-red-50 text-red-700' };
  if (soonEnding) return { label: 'Sắp hết HĐ', className: 'border-orange-200 bg-orange-50 text-orange-700' };
  if (norm === 'reserved') return { label: 'Đã cọc', className: 'border-orange-200 bg-orange-50 text-orange-700' };
  if (norm === 'occupied' || norm === 'occupied_soon') return { label: 'Đang thuê', className: 'border-blue-200 bg-blue-50 text-blue-700' };
  if (norm === 'maintenance') return { label: 'Bảo trì', className: 'border-amber-200 bg-amber-50 text-amber-700' };
  if (norm === 'disabled') return { label: 'Ngưng SD', className: 'border-gray-200 bg-gray-50 text-gray-500' };
  return { label: 'Trống', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
};

export const invoiceStatusMeta = (status?: string) => {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'paid' || normalized === 'đã thanh toán') return { label: 'Đã thanh toán', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
  if (normalized === 'partial' || normalized === 'partially_paid' || normalized === 'thanh toán một phần') return { label: 'Một phần', className: 'border-blue-200 bg-blue-50 text-blue-700' };
  if (normalized === 'overdue') return { label: 'Quá hạn', className: 'border-red-200 bg-red-50 text-red-700' };
  if (normalized === 'unpaid' || normalized === 'sent') return { label: 'Chưa thanh toán', className: 'border-orange-200 bg-orange-50 text-orange-700' };
  return { label: 'Bản nháp', className: 'border-slate-200 bg-slate-50 text-slate-600' };
};

export const getFloorFromRoomName = (name?: string) => {
  const firstDigit = String(name || '').match(/\d/)?.[0];
  return firstDigit ? `Tầng ${firstDigit}` : 'Chưa rõ';
};

export const getRoomArea = (room: RentalRoom) => {
  if (room.area) return Number(room.area);
  const base = 18;
  const people = Number(room.num_people || 1);
  return base + Math.max(0, people - 1) * 3;
};

export const isContractSoonEnding = (room: RentalRoom) => {
  if (!room.end_date) return false;
  const end = new Date(room.end_date).getTime();
  const now = Date.now();
  return end >= now && end - now <= 30 * 24 * 60 * 60 * 1000;
};

export async function loadBoardingHouses(options?: RequestOptions) {
  const res = await apiGet<any>('/owner/boarding-houses', options);
  return (res?.data ?? []) as BoardingHouse[];
}

export async function createBoardingHouse(input: { name: string; address?: string; description?: string }) {
  const res = await apiPost<any>('/owner/boarding-houses', {
    name: input.name,
    address: input.address || '',
    description: input.description || '',
    status: 'ACTIVE',
  });
  return (res?.data ?? res) as BoardingHouse;
}

export async function loadBoardingHouse(id: string) {
  const res = await apiGet<any>(`/owner/boarding-houses/${id}`);
  return (res?.data ?? res) as BoardingHouse;
}

export async function loadOwnerRooms(buildingId: string) {
  const res = await apiGet<any>(`/owner/boarding-houses/${buildingId}/rooms`);
  return (res?.data ?? []) as OwnerRoom[];
}

export async function createOwnerRoom(
  buildingId: string,
  input: {
    name: string;
    price: number;
    area?: number;
    maxPeople?: number;
    hasAc?: boolean;
    blockId?: string | null;
    status?: 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';
  },
) {
  const res = await apiPost<any>(`/owner/boarding-houses/${buildingId}/rooms`, {
    name: input.name,
    price: Number(input.price || 0),
    area: Number(input.area || 0),
    maxPeople: Number(input.maxPeople || 1),
    ...(input.hasAc !== undefined ? { hasAc: input.hasAc, has_ac: input.hasAc } : {}),
    ...(input.blockId ? { blockId: input.blockId } : {}),
    status: input.status || 'AVAILABLE',
  });
  return (res?.data ?? res) as OwnerRoom;
}

export async function loadRentalRooms(buildingId?: string, options?: RequestOptions) {
  const url = buildingId ? `/rental/rooms?buildingId=${buildingId}` : '/rental/rooms';
  const res = await apiGet<any>(url, options);
  return ((res?.data ?? []) as RentalRoom[]).map((room) => ({
    ...room,
    status: normalizeRoomStatusValue(room.status),
  }));
}

export async function loadRoom(id: string) {
  const rooms = await loadRentalRooms();
  return rooms.find((room) => String(room.id) === String(id)) || null;
}

export async function loadContracts(options?: RequestOptions) {
  const res = await apiGet<any>('/rental/contracts', options);
  return (res?.data ?? []).map(toContractViewFromApi) as ContractView[];
}

export async function loadContract(id: string, options?: RequestOptions) {
  const res = await apiGet<any>(`/rental/contracts/${id}`, options);
  if (!res?.data) return null;
  return toContractViewFromApi(res.data) as ContractView;
}

export async function loadInvoicesByContract(contractId: string, options?: RequestOptions) {
  const res = await apiGet<any>(`/invoices/history/${encodeURIComponent(contractId)}`, options);
  return (res?.data ?? []) as Invoice[];
}

export async function renewContract(
  contractId: string,
  input: { endDate: string; rentAmount?: number; serviceIds?: string[]; note?: string },
) {
  const res = await apiPost<any>(`/rental/contracts/${encodeURIComponent(contractId)}/renew`, input);
  return res?.data ?? res;
}

export type CheckoutMeter = { name: string; unit: string; unitPrice: number; lastReading: number };
export type CheckoutPreview = {
  moveOutDate: string;
  deposit: number;
  contractDeposit?: number;
  depositMismatch?: boolean;
  rent: {
    alreadyInvoiced: boolean;
    monthlyRent: number;
    daysInMonth: number;
    stayedDays: number;
    fromDate: string;
    proratedAmount: number;
    invoicedAmount: number;
  };
  meters: { electricity: CheckoutMeter | null; water: CheckoutMeter | null };
  services: Array<{
    key: string;
    name: string;
    type: string;
    monthlyAmount: number;
    proratedAmount: number;
    invoicedAmount: number;
  }>;
  unpaidInvoices: Array<{ id: string; month: number; year: number; remaining: number }>;
  periodInvoice: { id: string; month: number; year: number } | null;
};

export async function loadCheckoutPreview(contractId: string, moveOutDate: string) {
  const res = await apiGet<any>(
    `/rental/contracts/${encodeURIComponent(contractId)}/settlement-preview?endDate=${encodeURIComponent(moveOutDate)}`,
    { forceRefresh: true },
  );
  return (res?.data ?? res) as CheckoutPreview;
}

export async function terminateContract(
  contract: ContractView,
  input: {
    refundAmount: number;
    refundDate: string;
    refundMethod: string;
    note: string;
    walletId?: string;
    settlementWalletId?: string;
    settlementAmount?: number;
    settlementStatus?: string;
    settledInvoiceIds?: string[];
  },
) {
  const res = await apiPost<any>(`/rental/contracts/${contract.id}/terminate`, {
    roomId: contract.room_id,
    refundAmount: input.refundAmount,
    settlementAmount: input.settlementAmount,
    settlementStatus: input.settlementStatus,
    refundDate: input.refundDate,
    refundMethod: input.refundMethod,
    note: input.note,
    walletId: input.walletId || null,
    settlementWalletId: input.settlementWalletId || null,
    settledInvoiceIds: input.settledInvoiceIds ?? [],
  });
  return res?.data ?? res;
}

export async function loadDepositRefund(contractId: string) {
  const res = await apiGet<any>(`/rental/contracts/${contractId}/refund`);
  return res?.data;
}

export async function loadInvoices(buildingId?: string, options?: RequestOptions) {
  const url = buildingId ? `/invoices?buildingId=${encodeURIComponent(buildingId)}` : '/invoices';
  const res = await apiGet<any>(url, options);
  return (res?.data ?? []) as Invoice[];
}

export async function loadInvoicesForPeriod(
  buildingId: string | undefined,
  month: number,
  year: number,
  options?: RequestOptions,
) {
  const parts = [`month=${month}`, `year=${year}`, 'includeOverdueCarryover=true'];
  if (buildingId) parts.push(`buildingId=${encodeURIComponent(buildingId)}`);
  const res = await apiGet<any>(`/invoices?${parts.join('&')}`, options);
  return (res?.data ?? []) as Invoice[];
}

export async function addInvoiceItem(
  invoiceId: string,
  input: { name: string; amount: number; note?: string },
) {
  const res = await apiPost<any>(`/invoices/${encodeURIComponent(invoiceId)}/items`, input);
  return res?.data ?? res;
}

export async function loadTransactionsByInvoice(invoiceId: string, options?: RequestOptions) {
  const res = await apiGet<any>(`/transactions?invoiceId=${encodeURIComponent(invoiceId)}&limit=50`, options);
  return (res?.data ?? []) as Transaction[];
}

export async function loadInvoiceZaloHistory(invoiceId: string) {
  const res = await apiGet<any>(`/api/invoices/${encodeURIComponent(invoiceId)}/zalo-history`, {
    silentError: true,
    forceRefresh: true,
  });
  return (res?.data ?? res?.logs ?? []) as Array<{
    id?: string;
    phone?: string;
    status?: string;
    type?: string;
    error_message?: string | null;
    created_at?: string;
  }>;
}

export async function loadServiceConfigs(activeOnly = true, options?: RequestOptions) {
  const res = await apiGet<any>(`/rental/services${activeOnly ? '' : '?activeOnly=0'}`, options);
  return (res?.data ?? []) as ServiceConfig[];
}

export async function loadInvoice(id: string) {
  const res = await apiGet<any>(`/invoices/${id}`);
  return (res?.data ?? null) as Invoice;
}

export async function loadWallets(options?: RequestOptions) {
  const res = await apiGet<any>('/wallets', options);
  return (res?.data ?? []) as Wallet[];
}

export async function loadTransactions(walletId?: string, options?: RequestOptions) {
  const url = walletId ? `/transactions?walletId=${walletId}&limit=250` : '/transactions?limit=250';
  const res = await apiGet<any>(url, options);
  return (res?.data ?? []) as Transaction[];
}

export async function loadTransactionsByContract(contractId: string) {
  const res = await apiGet<any>(`/transactions?contractId=${contractId}&limit=50`);
  return (res?.data ?? []) as Transaction[];
}

export async function deleteTransaction(id: string) {
  const res = await apiDelete<any>(`/transactions/${id}`);
  return res?.data ?? res;
}

export async function createTenant(input: TenantInput) {
  const validated = validateTenantInput(input);
  if (!validated.ok) throw new RentalValidationError(validated.fieldErrors);
  const res = await apiPost<any>('/rental/tenants', validated.data);
  return res?.data;
}

export async function createContract(input: {
  roomId: string;
  tenantId: string;
  startDate: string;
  endDate?: string;
  deposit: number;
  rentAmount: number;
  billingDay: number;
  electricStart: number;
  waterStart: number;
  occupantCount: number;
  note?: string;
  coTenants?: CoTenant[];
  serviceIds?: string[];
  walletId?: string;
}) {
  const cleanedCoTenants = sanitizeCoTenants(input.coTenants);
  const payload = {
    ...input,
    note: encodeNoteWithCoTenants(input.note, cleanedCoTenants),
    coTenants: cleanedCoTenants,
  };
  const res = await apiPost<any>('/rental/contracts', payload);
  return res?.data;
}


export async function loadPreviousDebt(roomId: string, month: number, year: number) {
  const res = await apiGet<any>(`/invoices/previous-debt?roomId=${roomId}&month=${month}&year=${year}`);
  return Number(res?.data ?? 0);
}

// ── Server-priced invoices ──────────────────────────────────────────────────
// The backend prices every invoice (buildInvoiceDraft). Screens send inputs and
// show the draft it returns, so the preview always equals what gets billed and
// a pricing change ships without a new APK.

export type InvoiceDraftLine = {
  key: string;
  kind: 'electricity' | 'water' | 'service' | 'room_service' | 'adjustment' | 'extra';
  serviceId: string | null;
  name: string;
  detail: string;
  amount: number;
  fullAmount: number;
  skipped: boolean;
  metered: boolean;
  unitPrice: number | null;
  quantity: number | null;
  startReading: number | null;
  endReading: number | null;
  usageValue: number | null;
  unit: string | null;
};

export type InvoiceDraft = {
  month: number;
  year: number;
  rent: { monthly: number; fullAmount: number; amount: number; skipped: boolean; proration: { stayedDays: number; daysInMonth: number } | null };
  lines: InvoiceDraftLine[];
  serviceTotal: number;
  chargesTotal: number;
  previousDebt: number;
  previousCredit: number;
  /** Earlier unpaid bills this bill merges, oldest first. */
  mergeSources?: Array<{ id: string; month: number; year: number; amount: number }>;
  mergeApplied?: boolean;
  creditLeftover: number;
  total: number;
  readings: { elecOld: number; elecNew: number | null; waterOld: number; waterNew: number | null };
  electricity: { configured: boolean; metered: boolean };
  water: { configured: boolean; metered: boolean };
};

export type InvoiceInputs = {
  contractId: string;
  roomId?: string;
  month: number;
  year: number;
  elecOld?: number | null;
  elecNew?: number | null;
  waterOld?: number | null;
  waterNew?: number | null;
  applyPreviousDebt?: boolean;
  prorateFirstMonthServices?: boolean;
  excludeServiceIds?: string[];
  skipRent?: boolean;
  /** Negative amount = discount. */
  extraItems?: Array<{ name: string; detail?: string; amount: number }>;
  dueDate?: string;
  invoiceNote?: string;
};

export async function previewInvoice(input: InvoiceInputs) {
  const res = await apiPost<any>('/invoices/preview', input);
  return res?.data as InvoiceDraft;
}

export type BulkDraftResult = { contractId: string | null; roomId: string | null; draft?: InvoiceDraft; error?: string; code?: string };

export async function previewInvoicesBulk(inputs: InvoiceInputs[]) {
  const res = await apiPost<any>('/invoices/preview-bulk', { invoices: inputs });
  return (res?.data ?? []) as BulkDraftResult[];
}

/** Creates an invoice priced by the server from inputs (no client-built items). */
export async function createInvoiceFromInputs(input: InvoiceInputs) {
  const res = await apiPost<any>('/invoices', input);
  return res?.data as Invoice;
}


export async function recordPayment(
  invoice: Invoice,
  input: { amount: number; walletId: string; date: string; method: string; collector?: string; note?: string },
) {
  const methodLabel = input.method || 'Tiền mặt';
  const combinedNote = [methodLabel, input.note?.trim() || ''].filter(Boolean).join(' · ');
  const res = await apiPost<any>(`/invoices/${invoice.id}/collect-payment`, {
    amount: Number(input.amount || 0),
    walletId: input.walletId,
    date: input.date,
    method: methodLabel,
    note: combinedNote,
  });
  if (res?.error) throw new Error(res.error);
  return res?.data ?? res;
}

export async function deleteWallet(id: string) {
  const res = await apiDelete<any>(`/wallets/${id}`);
  return res;
}

export async function deleteContract(id: string) {
  const res = await apiDelete<any>(`/rental/contracts/${id}`);
  return res;
}

export async function deleteRoom(id: string) {
  const res = await apiDelete<any>(`/rental/rooms/${id}`);
  return res;
}

export async function deleteInvoice(id: string) {
  const res = await apiDelete<any>(`/invoices/${id}`);
  return res;
}

export async function deleteBoardingHouse(id: string) {
  const res = await apiDelete<any>(`/owner/boarding-houses/${id}`);
  return res;
}

export async function updateBoardingHouse(id: string, input: Partial<BoardingHouse>) {
  const res = await apiPatch<any>(`/owner/boarding-houses/${id}`, input);
  return res;
}

export async function updateRoom(
  id: string,
  input: Partial<RentalRoom> & {
    hasAc?: boolean;
    maxPeople?: number;
    numPeople?: number;
    blockId?: string | null;
    roomType?: string | null;
  },
) {
  const res = await apiPatch<any>(`/rental/rooms/${id}`, input);
  return res;
}

export async function updateContract(id: string, input: any) {
  const payload = { ...input };
  if (input?.coTenants !== undefined) {
    const cleaned = sanitizeCoTenants(input.coTenants);
    payload.coTenants = cleaned;
    payload.note = encodeNoteWithCoTenants(input.note, cleaned);
  }
  const res = await apiPatch<any>(`/rental/contracts/${id}`, payload);
  return res?.data;
}

export async function bulkCreateInvoices(items: any[]) {
  const res = await apiPost<any>('/invoices/bulk-create', items);
  return res?.data ?? [];
}

export async function bulkCollectPayments(invoiceIds: (string)[], walletId: string) {
  const res = await apiPost<any>('/invoices/bulk-collect-payment', {
    invoiceIds,
    walletId,
  });
  return res?.data ?? [];
}

export async function loadLatestMeterReadings(roomId: string, options?: RequestOptions) {
  const res = await apiGet<any>(`/invoices/latest-meter-readings?roomId=${roomId}`, options);
  return res?.data ?? { elec_old: 0, water_old: 0 };
}

export type MeterOcrResult = {
  id: string;
  number: string | null;
  rawText: string;
  confidence: number;
  error?: string;
};

/** OCR only suggests a value. Callers must keep the field editable and require confirmation. */
export async function readMeterImages(
  images: Array<{ id: string; dataUrl: string }>,
): Promise<MeterOcrResult[]> {
  const res = await apiPost<any>('/invoices/ocr-meter-readings', { images });
  return Array.isArray(res?.data) ? res.data : [];
}

export async function loadPendingBilling(
  month: number,
  year: number,
  facilityId?: string,
  options?: RequestOptions,
) {
  const [rooms, invoices] = await Promise.all([
    loadRentalRooms(facilityId, options),
    loadInvoices(facilityId, options)
  ]);
  
  const existingRoomIds = new Set(
    invoices
      // API/database values may arrive as strings while the picker supplies
      // numbers. Normalize both sides so an invoice in the selected period
      // always removes its room from the bulk-creation candidates.
      .filter(i => Number(i.month) === Number(month) && Number(i.year) === Number(year))
      .map(i => String(i.room_id))
  );

  return rooms.filter(room => {
    const status = String(room.status || "").toLowerCase();
    if (status !== 'occupied' || !room.contract_id) return false;
    if (existingRoomIds.has(String(room.id))) return false;

    if (room.start_date) {
      const startDate = new Date(room.start_date);
      const startYear = startDate.getFullYear();
      const startMonth = startDate.getMonth() + 1;
      if (startYear > year || (startYear === year && startMonth > month)) {
        return false;
      }
    }
    return true;
  });
}

export async function loadOwnerProfile() {
  const res = await apiGet<any>('/me/profile');
  return res?.data?.user ?? res?.user ?? res;
}

export async function loadSettingsMap(options?: RequestOptions) {
  const res = await apiGet<any>('/owner/settings', options);
  const map: Record<string, any> = {};
  (res?.data || []).forEach((s: any) => {
    map[s.key] = s.value;
  });
  return map;
}

export async function saveOwnerSetting(input: {
  key: string;
  value: unknown;
  type?: 'string' | 'number' | 'boolean';
  category?: string;
}) {
  return apiPost<any>('/owner/settings', { settings: [input] });
}

export async function saveOwnerSettings(
  settings: Array<{
    key: string;
    value: unknown;
    type?: 'string' | 'number' | 'boolean';
    category?: string;
  }>,
) {
  return apiPost<any>('/owner/settings', { settings });
}

// ═══════════════════════════════════════════
// Deposit Management (Full VietQR + Partial/Full Lifecycle)
// ═══════════════════════════════════════════

export type DepositStatus =
  | 'pending'
  | 'holding'
  | 'held'
  | 'transferred'
  | 'forfeited'
  | 'refunded'
  | 'cancelled';

export type DepositMode = 'partial' | 'full';

export type DepositTransaction = {
  id: string;
  amount: number;
  date: string;
  description?: string;
  source?: string;
  wallet_id?: string;
  wallet_name?: string | null;
  created_at?: string;
};

export type Deposit = {
  id: string;
  room_id: string;
  room_name?: string;
  room_price?: number;
  facility_name?: string;
  facility_address?: string | null;
  tenant_name: string;
  tenant_phone?: string;
  type?: 'reservation' | 'contract';
  deposit_mode?: DepositMode;
  amount: number;
  target_amount?: number;
  paid_amount?: number;
  qr_payable_amount?: number;
  remaining_to_target?: number;
  is_fully_funded?: boolean;
  payment_code?: string | null;
  payment_channel_id?: string | null;
  wallet_id?: string | null;
  hold_until?: string | null;
  deposit_date: string;
  status: DepositStatus;
  note?: string;
  contract_id?: string | null;
  created_at?: string;
  payment?: {
    account?: {
      bankId?: string;
      accountNo?: string;
      accountName?: string;
      provider?: string | null;
      staticQrUrl?: string | null;
    } | null;
    amount: number;
    content: string;
    qrUrl: string | null;
  } | null;
  payment_channel?: {
    id?: string | null;
    provider?: string | null;
    displayName?: string | null;
    bankId?: string;
    bank_id?: string;
    accountNo?: string;
    account_no?: string;
    accountName?: string;
    account_name?: string;
  } | null;
  transactions?: DepositTransaction[];
};

export type DepositInput = {
  roomId: string;
  tenantName: string;
  tenantPhone?: string;
  depositMode?: DepositMode;
  amount: number;
  targetAmount?: number;
  holdUntil?: string;
  depositDate: string;
  collectNow?: boolean;
  createQr?: boolean;
  paymentMethod?: string;
  note?: string;
  walletId?: string;
};

export function depositPaidAmount(deposit: Pick<Deposit, 'status' | 'amount' | 'paid_amount'>): number {
  if (deposit.paid_amount != null && Number.isFinite(Number(deposit.paid_amount))) {
    return Math.max(0, Number(deposit.paid_amount));
  }
  const st = String(deposit.status || '').toLowerCase();
  if (st === 'holding' || st === 'held' || st === 'transferred' || st === 'forfeited') {
    return Math.max(0, Number(deposit.amount || 0));
  }
  return 0;
}

export function depositTargetAmount(deposit: Pick<Deposit, 'amount' | 'target_amount' | 'room_price'>): number {
  return Math.max(
    0,
    Number(deposit.target_amount ?? deposit.amount ?? deposit.room_price ?? 0),
  );
}

export const depositPaymentView = (deposit: Deposit) => {
  const payment = deposit.payment;
  const channel = deposit.payment_channel;
  const account = payment?.account;
  const paid = depositPaidAmount(deposit);
  const st = String(deposit.status || '').toLowerCase();
  const fallbackPayable =
    st === 'cancelled' || st === 'refunded' || st === 'forfeited' || st === 'transferred'
      ? 0
      : Math.max(0, Math.round(Number(deposit.amount || 0) - paid));
  const amount = payment ? payment.amount : Number(deposit.qr_payable_amount ?? fallbackPayable);
  const bankId = account?.bankId ?? (channel?.bank_id || channel?.bankId || '');
  const accountNo = account?.accountNo ?? (channel?.account_no || channel?.accountNo || '');
  const accountName = account?.accountName ?? (channel?.account_name || channel?.accountName || '');
  const content = payment?.content ?? (deposit.payment_code || '');
  const clean = (v: string) => String(v || '').replace(/\s/g, '');
  const query = [
    `amount=${encodeURIComponent(String(Math.round(amount)))}`,
    `addInfo=${encodeURIComponent(content)}`,
    accountName ? `accountName=${encodeURIComponent(accountName)}` : '',
  ]
    .filter(Boolean)
    .join('&');
  const fallbackQr =
    amount > 0 && clean(bankId) && clean(accountNo) && content
      ? `https://img.vietqr.io/image/${clean(bankId)}-${clean(accountNo)}-compact2.png?${query}`
      : '';
  const qrUrl = payment?.qrUrl || fallbackQr;

  return {
    bankId,
    accountNo,
    accountName,
    provider: account?.provider ?? channel?.provider ?? null,
    content,
    amount,
    qrUrl,
    staticQrUrl: !qrUrl && amount > 0 ? account?.staticQrUrl || null : null,
    hasAccount: Boolean(clean(bankId) && clean(accountNo)),
  };
};

export async function loadDeposits(options?: RequestOptions) {
  const res = await apiGet<any>('/rental/deposits', options);
  return (res?.data ?? []) as Deposit[];
}

export async function loadDeposit(id: string, options?: RequestOptions) {
  const res = await apiGet<any>(`/rental/deposits/${id}`, options);
  const row = res && typeof res === 'object' && 'data' in res ? res.data : res;
  if (!row || !row.id) {
    throw new Error('Không tìm thấy phiếu cọc.');
  }
  return row as Deposit;
}

export async function createDeposit(input: DepositInput) {
  const res = await apiPost<any>('/rental/deposits', input);
  return res?.data as Deposit;
}

export async function confirmDepositPayment(
  id: string,
  input: {
    walletId: string;
    amount?: number;
    paymentMethod?: 'cash' | 'bank_transfer' | 'manual';
    date?: string;
    note?: string;
  },
) {
  const res = await apiPost<any>(`/rental/deposits/${id}/pay`, input);
  return (res?.data ?? res) as Deposit;
}

export async function requestDepositTopupQr(id: string, targetAmount?: number) {
  const res = await apiPost<any>(
    `/rental/deposits/${id}/request-topup`,
    targetAmount ? { targetAmount } : {},
  );
  return (res?.data ?? res) as Deposit;
}

export async function sendDepositBillZalo(
  id: string,
  input: { phoneNumber: string; imageBase64?: string },
) {
  return apiPost<any>(`/api/deposits/${id}/send-zalo`, input);
}

export async function updateDepositStatus(id: string, status: DepositStatus, note?: string) {
  const res = await apiPatch<any>(`/rental/deposits/${id}`, { status, note });
  return res?.data;
}

export async function cancelDeposit(id: string, note?: string) {
  return updateDepositStatus(id, 'cancelled', note);
}

/** End a reservation and return its room to vacant without duplicating the receipt transaction. */
export async function forfeitReservationDeposit(id: string) {
  const res = await apiPost<any>(`/rental/deposits/${id}/forfeit`, {});
  return res?.data;
}

export async function loadTenants() {
  const res = await apiGet<any>('/rental/tenants');
  return (res?.data ?? []) as any[];
}

export async function updateTenant(id: string, input: Partial<TenantInput>) {
  const res = await apiPatch<any>(`/rental/tenants/${id}`, input);
  return res?.data ?? res;
}

// ═══════════════════════════════════════════
// Trading Management
// ═══════════════════════════════════════════

export type TradingItem = {
  id: string;
  name: string;
  category?: string;
  import_price: number;
  sell_price?: number | null;
  target_price?: number | null;
  import_date: string;
  sell_date?: string | null;
  status: 'available' | 'sold';
  note?: string;
  batch_id?: string | null;
  batch_total?: number;
  batch_sold?: number;
  wallet_id?: string;
};

export type TradingStats = {
  unsoldCapital: number;
  unsoldCount: number;
  realizedProfit: number;
  soldCount: number;
};

export async function loadTradingItems(walletId: string) {
  const res = await apiGet<any>(`/trading/items?walletId=${walletId}`);
  return (res?.data ?? []) as TradingItem[];
}

export async function loadTradingStats(walletId: string) {
  const res = await apiGet<any>(`/trading/stats?walletId=${walletId}`);
  return (res?.data ?? { unsoldCapital: 0, unsoldCount: 0, realizedProfit: 0, soldCount: 0 }) as TradingStats;
}

export async function createTradingItem(input: {
  walletId: string;
  name: string;
  category?: string;
  importPrice: number;
  importDate: string;
  targetPrice?: number | null;
  note?: string;
  quantity?: number;
}) {
  const res = await apiPost<any>('/trading/items', input);
  return (res?.data ?? []) as TradingItem[];
}

export async function sellTradingItem(id: string, input: { sellPrice: number; sellDate: string }) {
  const res = await apiPatch<any>(`/trading/items/${id}`, {
    sellPrice: input.sellPrice,
    sellDate: input.sellDate,
    status: 'sold',
  });
  return res?.data as TradingItem;
}

export async function deleteTradingItem(id: string) {
  const res = await apiDelete<any>(`/trading/items/${id}`);
  return res;
}

// ═══════════════════════════════════════════
// Audit Logs
// ═══════════════════════════════════════════

export type AuditLog = {
  id: string;
  actor: string;
  action: string;
  resourceType?: string;
  resourceId?: string;
  createdAt: string;
};

export async function loadAuditLogs() {
  const res = await apiGet<any>('/owner/audit-logs');
  return (res?.data ?? []) as AuditLog[];
}

// ═══════════════════════════════════════════
// Wallet Create
// ═══════════════════════════════════════════

export async function createWallet(input: { name: string; type: string }) {
  const res = await apiPost<any>('/wallets', input);
  return res?.data as Wallet;
}

// ═══════════════════════════════════════════
// Service CRUD
// ═══════════════════════════════════════════

export async function createService(input: {
  name: string;
  type: string;
  unitPrice: number;
  unitPriceAc?: number;
  unit?: string;
}) {
  const res = await apiPost<any>('/rental/services', input);
  return res?.data as ServiceConfig;
}

export async function updateService(id: string, input: Partial<{
  name: string;
  type: string;
  unitPrice: number;
  unitPriceAc: number;
  unit: string;
  active: boolean;
}>) {
  const res = await apiPatch<any>(`/rental/services/${id}`, input);
  return res?.data as ServiceConfig;
}

export async function deleteService(id: string) {
  const res = await apiDelete<any>(`/rental/services/${id}`);
  return res;
}

export async function toggleServiceStatus(service: ServiceConfig) {
  return updateService(service.id, { active: !service.active });
}

export async function createTransaction(input: {
  type: 'income' | 'expense';
  amount: number;
  description?: string;
  categoryId?: string | null;
  walletId: string;
  invoiceId?: string | null;
  date: string;
  metadata?: Record<string, unknown>;
}) {
  const res = await apiPost<any>('/transactions', input);
  return res?.data ?? res;
}

// ═══════════════════════════════════════════
// Cân đối điện nước (Utilities Balance)
// ═══════════════════════════════════════════

export type UtilityKind = 'electricity' | 'water';

export type UtilityFigures = {
  revenue: number;
  usage: number;
  invoices: number;
  expense: number;
  expenseUsage: number;
  profit: number;
};

export type UtilityBill = {
  id: string;
  utility: UtilityKind;
  month: number;
  year: number;
  amount: number;
  usage: number | null;
  facilityId: string | null;
  description: string;
  date: string;
  walletName: string;
  source: 'bill' | 'matched';
};

export type UtilityBalance = {
  year: number;
  facilityId: string | null;
  months: Array<{ month: number; electricity: UtilityFigures; water: UtilityFigures; profit: number }>;
  totals: { electricity: UtilityFigures; water: UtilityFigures; profit: number };
  bills: UtilityBill[];
};

export async function loadUtilityBalance(year: number, facilityId?: string, options?: RequestOptions) {
  const params = [`year=${encodeURIComponent(String(year))}`];
  if (facilityId) params.push(`facilityId=${encodeURIComponent(facilityId)}`);
  const res = await apiGet<any>(`/owner/utilities?${params.join('&')}`, options);
  return (res?.data ?? res) as UtilityBalance;
}

export async function recordUtilityBill(input: {
  utility: UtilityKind;
  month: number;
  year: number;
  amount: number;
  usage?: number | null;
  facilityId?: string | null;
  facilityName?: string;
  walletId: string;
  date: string;
  note?: string;
}) {
  const label = input.utility === 'electricity' ? 'Tiền điện' : 'Tiền nước';
  const description = [
    `${label} tháng ${input.month}/${input.year}`,
    input.facilityName ? `– ${input.facilityName}` : '',
    input.note ? `(${input.note})` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return createTransaction({
    type: 'expense',
    amount: input.amount,
    description,
    walletId: input.walletId,
    date: input.date,
    metadata: {
      utility: input.utility,
      month: input.month,
      year: input.year,
      usage: input.usage ?? null,
      facilityId: input.facilityId || null,
    },
  });
}


// ═══════════════════════════════════════════
// Authoritative Dashboard & Cashflow Summary (Exact Web Parity)
// ═══════════════════════════════════════════

export type DashboardSummary = {
  period: { month: number; year: number };
  facilities: Array<{ id: string; name: string }>;
  scope: { facilityId: string | null };
  totals: {
    billed: number;
    collected: number;
    invoicePaid?: number;
    receivable: number;
    overdue: number;
    notDue: number;
    expense: number;
    overdueCount: number;
    overdueDaysTotal: number;
    depositsHeld?: number;
    profit: number;
    margin: number;
    netCashflow: number;
    collectionRate: number;
    averageOverdueDays: number;
  };
  occupancy: {
    total: number;
    occupied: number;
    vacant: number;
    reserved?: number;
    maintenance: number;
    expiringContracts: number;
  };
  facilitiesPerformance: Array<{
    id: string;
    name: string;
    occupancyRate: number;
    collectedRate: number;
    overdue: number;
    receivable: number;
    billed: number;
    collected: number;
    roomCount: number;
    occupied: number;
  }>;
  expenseComposition: Array<{ name: string; amount: number }>;
};

export async function loadDashboardSummary(
  month: number,
  year: number,
  facilityId?: string | null,
  options?: RequestOptions,
): Promise<DashboardSummary> {
  const parts = [`month=${month}`, `year=${year}`];
  if (facilityId) parts.push(`facilityId=${encodeURIComponent(facilityId)}`);
  return apiGet<DashboardSummary>(`/owner/dashboard-summary?${parts.join('&')}`, options);
}

export type CashflowMonthBucket = {
  month: number;
  year: number;
  label: string;
  income: number;
  expense: number;
  net: number;
  rentRevenue?: number;
  utilityRevenue?: number;
  otherRevenue?: number;
  breakdown?: {
    room?: number;
    electricity?: number;
    water?: number;
    services?: number;
    other?: number;
  };
};

export async function loadCashflowSummary(
  months = 6,
  endMonth?: number,
  endYear?: number,
  options?: RequestOptions,
) {
  const parts = [`months=${months}`];
  if (endMonth) parts.push(`endMonth=${endMonth}`);
  if (endYear) parts.push(`endYear=${endYear}`);
  const res = await apiGet<any>(`/owner/cashflow-summary?${parts.join('&')}`, options);
  return (res?.data ?? res) as {
    series?: CashflowMonthBucket[];
    months?: CashflowMonthBucket[];
    totals?: { income: number; expense: number; net: number };
    revenueBreakdown?: Record<string, number>;
  };
}

// ═══════════════════════════════════════════
// Tenants Delete
// ═══════════════════════════════════════════

export async function deleteTenant(id: string) {
  return apiDelete<any>(`/rental/tenants/${encodeURIComponent(id)}`);
}

// ═══════════════════════════════════════════
// Services Price Update, History & Defaults
// ═══════════════════════════════════════════

export type ServicePriceHistoryEntry = {
  id: string;
  service_id: string;
  unit_price: number;
  unit_price_ac?: number | null;
  effective_date: string;
  note?: string | null;
  created_at?: string;
};

export async function updateServicePrice(
  id: string,
  input: { newUnitPrice: number; newUnitPriceAc?: number; effectiveDate: string; note?: string },
) {
  const res = await apiPost<any>(`/rental/services/${encodeURIComponent(id)}/price-update`, input);
  return res?.data ?? res;
}

export async function loadServicePriceHistory(id: string) {
  const res = await apiGet<any>(`/rental/services/${encodeURIComponent(id)}/price-history`, {
    forceRefresh: true,
  });
  return (res?.data ?? []) as ServicePriceHistoryEntry[];
}

export async function seedDefaultServices() {
  const res = await apiPost<any>('/rental/services/seed-defaults', {});
  return {
    data: (res?.data ?? []) as ServiceConfig[],
    created: Number(res?.created ?? 0),
    skipped: Number(res?.skipped ?? 0),
  };
}

// ═══════════════════════════════════════════
// Room Services & Adjustments
// ═══════════════════════════════════════════

export type RoomServiceItem = {
  id: string;
  room_id: string;
  service_id: string;
  service_name?: string;
  unit_price?: number;
  custom_unit_price?: number | null;
  quantity?: number;
  status?: 'active' | 'inactive' | string;
};

export type RoomAdjustmentItem = {
  id: string;
  room_id: string;
  label: string;
  amount: number;
  period_month: number;
  period_year: number;
  note?: string | null;
  created_at?: string;
};

export async function loadRoomServices(roomId: string) {
  const res = await apiGet<any>(`/rental/rooms/${encodeURIComponent(roomId)}/services`, {
    forceRefresh: true,
  });
  return (res?.data ?? []) as RoomServiceItem[];
}

export async function addRoomService(
  roomId: string,
  input: { serviceId: string; quantity?: number; customUnitPrice?: number; startDate?: string },
) {
  const res = await apiPost<any>(`/rental/rooms/${encodeURIComponent(roomId)}/services`, input);
  return (res?.data ?? res) as RoomServiceItem;
}

export async function updateRoomService(
  id: string,
  input: { quantity?: number; customUnitPrice?: number | null; status?: 'active' | 'inactive' },
) {
  const res = await apiPatch<any>(`/rental/room-services/${encodeURIComponent(id)}`, input);
  return (res?.data ?? res) as RoomServiceItem;
}

export async function loadRoomAdjustments(roomId: string) {
  const res = await apiGet<any>(`/rental/rooms/${encodeURIComponent(roomId)}/adjustments`, {
    forceRefresh: true,
  });
  return (res?.data ?? []) as RoomAdjustmentItem[];
}

export async function addRoomAdjustment(
  roomId: string,
  input: { label: string; amount: number; periodMonth: number; periodYear: number; note?: string },
) {
  const res = await apiPost<any>(`/rental/rooms/${encodeURIComponent(roomId)}/adjustments`, input);
  return (res?.data ?? res) as RoomAdjustmentItem;
}

export async function deleteRoomAdjustment(id: string) {
  return apiDelete<any>(`/rental/room-adjustments/${encodeURIComponent(id)}`);
}

// ═══════════════════════════════════════════
// Facility Blocks ("Dãy / Tầng")
// ═══════════════════════════════════════════

export type FacilityBlock = {
  id: string;
  boarding_house_id: string;
  name: string;
  sort_order?: number;
};

export async function loadFacilityBlocks(boardingHouseId: string) {
  const res = await apiGet<any>(
    `/owner/boarding-houses/${encodeURIComponent(boardingHouseId)}/blocks`,
    { forceRefresh: true },
  );
  return (res?.data ?? []) as FacilityBlock[];
}

export async function createFacilityBlock(boardingHouseId: string, name: string) {
  const res = await apiPost<any>(
    `/owner/boarding-houses/${encodeURIComponent(boardingHouseId)}/blocks`,
    { name },
  );
  return (res?.data ?? res) as FacilityBlock;
}

export async function updateFacilityBlock(boardingHouseId: string, blockId: string, name: string) {
  const res = await apiPatch<any>(
    `/owner/boarding-houses/${encodeURIComponent(boardingHouseId)}/blocks/${encodeURIComponent(blockId)}`,
    { name },
  );
  return (res?.data ?? res) as FacilityBlock;
}

export async function deleteFacilityBlock(boardingHouseId: string, blockId: string) {
  return apiDelete<any>(
    `/owner/boarding-houses/${encodeURIComponent(boardingHouseId)}/blocks/${encodeURIComponent(blockId)}`,
  );
}

// ═══════════════════════════════════════════
// Payment Channels (SePay) & Static Bank Config
// ═══════════════════════════════════════════

export async function loadPaymentChannels(includeDisabled = true) {
  const res = await apiGet<any>(
    `/payment-channels${includeDisabled ? '?includeDisabled=true' : ''}`,
    { forceRefresh: true },
  );
  return (res?.data ?? []) as PaymentChannel[];
}

export async function createPaymentChannel(input: {
  provider: 'sepay' | 'bank_transfer' | 'cash' | 'manual';
  displayName: string;
  bankId?: string | null;
  accountNo?: string | null;
  accountName?: string | null;
  walletId?: string | null;
  enabled?: boolean;
  autoReconcileEnabled?: boolean;
  isDefault?: boolean;
}) {
  const res = await apiPost<any>('/payment-channels', input);
  return (res?.data ?? res) as PaymentChannel;
}

export async function updatePaymentChannel(
  id: string,
  input: Partial<{
    provider: 'sepay' | 'bank_transfer' | 'cash' | 'manual';
    displayName: string;
    bankId: string | null;
    accountNo: string | null;
    accountName: string | null;
    walletId: string | null;
    enabled: boolean;
    autoReconcileEnabled: boolean;
    isDefault: boolean;
  }>,
) {
  const res = await apiPatch<any>(`/payment-channels/${encodeURIComponent(id)}`, input);
  return (res?.data ?? res) as PaymentChannel;
}

export async function disablePaymentChannel(id: string) {
  return apiDelete<any>(`/payment-channels/${encodeURIComponent(id)}`);
}

export async function loadBankConfig() {
  const res = await apiGet<any>('/bank-config', { forceRefresh: true });
  return res?.data ?? res ?? null;
}

export async function saveBankConfig(input: {
  bank_id: string;
  account_no: string;
  account_name: string;
  template?: string;
}) {
  const res = await apiPut<any>('/bank-config', input);
  return res?.data ?? res;
}
