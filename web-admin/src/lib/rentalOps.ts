"use client";

import { z } from "zod";
import { apiGet, apiPost, apiDelete, apiPatch } from "@/utils/apiClient";
import {
  CoTenant,
  encodeNoteWithCoTenants,
  extractCoTenants,
  sanitizeCoTenants,
  stripCoTenantsFromNote,
} from "@/lib/coTenants";

export type { CoTenant };
import type { ContractStatus, InvoiceStatus, RoomStatus } from "@/components/ops/StatusBadge";

export type TenantInput = {
  name: string;
  phone?: string;
  email?: string;
  idCard?: string;
  address?: string;
};

export type TenantValidationResult =
  | { ok: true; data: Required<Pick<TenantInput, "name" | "phone">> & Pick<TenantInput, "idCard" | "email" | "address"> }
  | { ok: false; fieldErrors: Record<string, string> };

export class RentalValidationError extends Error {
  fieldErrors: Record<string, string>;

  constructor(fieldErrors: Record<string, string>) {
    super(Object.values(fieldErrors)[0] || "Thông tin khách thuê không hợp lệ.");
    this.name = "RentalValidationError";
    this.fieldErrors = fieldErrors;
  }
}

const tenantInputSchema = z.object({
  name: z.string().trim().min(1, "Vui lòng nhập họ tên khách thuê."),
  phone: z.string().trim().length(10, "Số điện thoại phải có đúng 10 số.").regex(/^\d+$/, "Số điện thoại chỉ được chứa chữ số."),
  email: z.string().trim().optional().refine((value) => !value || z.string().email().safeParse(value).success, "Email không hợp lệ."),
  idCard: z.string().trim().optional().refine((value) => !value || (value.length === 12 && /^\d+$/.test(value)), "CCCD phải có đúng 12 số."),
  address: z.string().trim().optional(),
});

export function onlyDigits(value: string, maxLength?: number) {
  const digits = String(value || "").replace(/\D/g, "");
  return typeof maxLength === "number" ? digits.slice(0, maxLength) : digits;
}

export function validateTenantInput(input: TenantInput): TenantValidationResult {
  let cleanPhone = onlyDigits(input.phone ?? "");
  if (cleanPhone.startsWith("84") && cleanPhone.length === 11) {
    cleanPhone = "0" + cleanPhone.slice(2);
  }

  const parsed = tenantInputSchema.safeParse({
    ...input,
    name: input.name ?? "",
    phone: cleanPhone,
    idCard: onlyDigits(input.idCard ?? ""),
    email: input.email ?? "",
    address: input.address ?? "",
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
  return Object.values(errors).filter(Boolean).join(" ");
}

export type BoardingHouse = {
  id: string;
  name: string;
  address?: string;
  description?: string;
  status?: "ACTIVE" | "INACTIVE";
};

export type FacilityBlock = {
  id: string;
  name: string;
  boarding_house_id: string;
  created_at?: string;
};

export type RentalRoom = {
  id: string;
  owner_room_id?: string | null;
  name: string;
  price: number;
  area?: number;
  max_people?: number;
  status?: "vacant" | "occupied" | "maintenance" | string;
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
  latest_invoice_status?: "PAID" | "PARTIAL" | "UNPAID" | "READY_TO_BILL" | "VACANT" | string | null;
  latest_invoice_total?: number;
  outstanding_amount?: number;
  is_expired?: boolean;
  boarding_house_id?: string;
  block_id?: string | null;
  blockId?: string | null;
  block_name?: string | null;
  reservation_deposit_id?: string | null;
  reservation_tenant_name?: string | null;
  reservation_tenant_phone?: string | null;
  reservation_amount?: number | null;
  reservation_paid_amount?: number | null;
  reservation_target_amount?: number | null;
  reservation_status?: "pending" | "active" | string | null;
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
  /** Figure typed on the contract; deposit_amount is what the deposit ledger holds. */
  contract_deposit?: number;
  deposit_mismatch?: boolean;
  billing_day?: number;
  electric_start?: number;
  water_start?: number;
  occupant_count?: number | null;
  co_tenants?: CoTenant[];
  applied_services_snapshot?: AppliedServiceSnapshot[] | null;
  note?: string;
  status: ContractStatus;
};

export type ServiceConfig = {
  id: string;
  name: string;
  type: "fixed" | "per_person" | "per_room" | "metered" | "meter" | string;
  unit_price: number;
  unit_price_ac?: number;
  unit?: string;
  icon?: string | null;
  active?: boolean;
  note?: string | null;
};

export type ServicePriceHistoryEntry = {
  id: string;
  service_id: string;
  old_unit_price: number;
  old_unit_price_ac: number;
  new_unit_price: number;
  new_unit_price_ac: number;
  effective_date: string;
  applied: boolean;
  created_at: string;
};

export type RoomService = {
  id: string;
  room_id: string;
  service_id: string;
  quantity: number;
  custom_unit_price: number | null;
  start_date: string;
  status: "active" | "inactive";
  services?: { name?: string | null; unit?: string | null; unit_price?: number | null; unit_price_ac?: number | null } | null;
};

export type RoomAdjustment = {
  id: string;
  room_id: string;
  label: string;
  amount: number;
  period_month: number;
  period_year: number;
  note?: string | null;
  invoice_id?: string | null;
};

export type AppliedServiceSnapshot = {
  service_id: string;
  name: string;
  category: "electricity" | "water" | "wifi" | "trash" | "parking" | "other" | string;
  type: "fixed" | "per_person" | "per_room" | "metered" | "meter" | string;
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
  status?: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE" | string;
  tenantName?: string | null;
  contractId?: string | null;
  latestInvoiceStatus?: string | null;
};

/** Payment details resolved by the server (account + VietQR), shared by every screen. */
export type InvoicePayment = {
  account: {
    source: "channel" | "bank_config" | "settings";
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

export type InvoiceRef = { id: string; month: number; year: number };
export type MergeState = "pending" | "partial" | "paid";
/** This bill's debt moved onto a later bill ("gộp"); that bill collects it now. */
export type MergedInto = InvoiceRef & {
  amount: number;
  settledAmount: number;
  state: MergeState;
  /** The bill whose QR pays this debt now (end of the chain). */
  payVia: InvoiceRef & { paymentCode: string | null };
};
/** An earlier bill whose debt this bill took over. */
export type MergedFrom = InvoiceRef & { amount: number; settledAmount: number; state: MergeState };
export type MergeSource = InvoiceRef & { amount: number };

export type Invoice = {
  payment?: InvoicePayment | null;
  /** Set when `payment` (QR) belongs to the bill this one was merged into. */
  paymentInvoice?: (InvoiceRef & { paymentCode: string | null }) | null;
  mergedInto?: MergedInto | null;
  mergedFrom?: MergedFrom[];
  mergeCandidate?: InvoiceRef | null;
  unmerge?: { allowed: boolean; reason: string | null } | null;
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
  carriedForward?: boolean;
  /** Amount of this bill moved onto a later invoice; its original total is total_amount + this. */
  carried_forward_amount?: number;
  carriedTo?: { id: string; month: number; year: number } | null;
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
  due_date?: string | null;
  dueDate?: string | null;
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

export type BankConfig = {
  id?: string;
  bank_id: string;
  account_no: string;
  account_name: string;
  qr_uri?: string | null;
};

export type Transaction = {
  id: string;
  type: "income" | "expense";
  amount: number;
  description?: string;
  date: string;
  wallet_id?: string;
  wallet_name?: string;
  category_id?: string;
  category_name?: string;
  invoice_id?: string | null;
  contract_id?: string | null;
  source?: string;
  external_ref?: string | null;
  metadata?: Record<string, any>;
};

export type PaymentChannel = {
  id: string;
  provider: "sepay" | "bank_transfer" | "cash" | "manual" | string;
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
  `${new Intl.NumberFormat("vi-VN").format(Math.round(Number(value || 0)))} ₫`;

/** A service/room-service priced at 0 is intentionally free, not "forgot to price it" — label it as such. */
export const formatMoneyOrFree = (value?: number | null) =>
  Number(value || 0) <= 0 ? "Miễn phí" : formatMoney(value);

export const getInvoiceRemainingAmount = (invoice?: Invoice | null) => {
  if (!invoice) return 0;
  return Math.max(0, Number(invoice.total_amount || 0) - Number(invoice.paid_amount || 0));
};

export const buildInvoiceQrUrl = (invoice: Invoice, fallback?: { bankId?: string; accountNo?: string }) => {
  // Prefer the server's QR (same account and amount on every screen).
  if (invoice.payment) return invoice.payment.qrUrl || "";
  const channel = invoice.payment_channel;
  const bankId = channel?.bank_id || channel?.bankId || fallback?.bankId || "";
  const accountNo = channel?.account_no || channel?.accountNo || fallback?.accountNo || "";
  // Only what is left to pay: a paid invoice gets no QR rather than one for the full total.
  const amount = getInvoiceRemainingAmount(invoice);
  const addInfo = invoice.payment_code || invoice.paymentCode || "";

  if (!bankId || !accountNo || !addInfo || amount <= 0) return "";
  return `https://img.vietqr.io/image/${String(bankId).replace(/\s/g, "")}-${String(accountNo).replace(/\s/g, "")}-compact2.png?amount=${Math.round(amount)}&addInfo=${encodeURIComponent(addInfo)}`;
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
    bankId: account?.bankId ?? (channel?.bank_id || channel?.bankId || ""),
    accountNo: account?.accountNo ?? (channel?.account_no || channel?.accountNo || ""),
    accountName: account?.accountName ?? (channel?.account_name || channel?.accountName || ""),
    provider: account?.provider ?? channel?.provider ?? null,
    content: payment?.content ?? (invoice.payment_code || invoice.paymentCode || ""),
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

export const normalizeInvoiceStatus = (invoice?: Invoice | null) => {
  if (!invoice) return "draft" as InvoiceStatus;
  
  const total = Math.round(Number(invoice.total_amount || 0));
  const paid = Math.round(Number(invoice.paid_amount || 0));
  const balance = total - paid;
  const status = String(invoice.status || "").toLowerCase();

  // A bill whose remainder moved to a later invoice can end at 0 ₫ with status "paid".
  if (balance <= 0 && (total > 0 || status === "paid")) return "paid";
  if (paid > 0 && balance > 0) return "partial";

  if (status === "overdue") return "overdue";
  if (status === "draft") return "draft";
  
  return "sent";
};

export const normalizeRoomStatus = (room: RentalRoom): RoomStatus => {
  if (room.is_expired) return "expired" as any;
  if (isContractSoonEnding(room)) return "expiring_soon";
  const stat = String(room.status || "").toLowerCase();
  if (stat === "occupied" || stat === "occupied_soon") return "occupied";
  if (stat === "reserved") return "reserved" as any;
  if (stat === "maintenance") return "maintenance";
  return "vacant";
};

export const roomStatusLabel = (status: RoomStatus | string) => {
  if (status === "occupied") return "Đang thuê";
  if (status === "reserved") return "Đã cọc";
  if (status === "maintenance") return "Bảo trì";
  if (status === "expiring_soon") return "Sắp hết HĐ";
  if (status === "expired") return "Quá hạn HĐ";
  if (status === "disabled") return "Ngưng SD";
  return "Trống";
};

export const toContractView = (room: RentalRoom): ContractView | null => {
  if (!room.contract_id) return null;
  return {
    id: room.contract_id!,
    room_id: room.id,
    facility_id: room.boarding_house_id || "default",
    room_name: room.name,
    tenant_name: room.tenant_name || "Khách thuê",
    tenant_phone: room.tenant_phone || "",
    tenant_id_card: room.tenant_id_card || "",
    tenant_email: (room as any).tenant_email || "",
    start_date: room.start_date || null,
    end_date: room.end_date || null,
    rent_amount: Number(room.rent_amount || room.price || 0),
    deposit_amount: Number(room.deposit || 0),
    billing_day: Number(room.billing_day || 5),
    electric_start: 0, // Should be fetched from contract in real DB
    water_start: 0,
    occupant_count: Number((room as any).occupant_count ?? room.num_people ?? 1),
    applied_services_snapshot: ((room as any).applied_services_snapshot ?? null) as AppliedServiceSnapshot[] | null,
    note: room.note || "",
    status: room.status === "occupied" ? (isContractSoonEnding(room) ? "expiring_soon" : "active") : "ended",
  };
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

const toContractViewFromApi = (contract: any): ContractView => ({
  id: contract.id,
  room_id: contract.room_id,
  facility_id: contract.facility_id ?? contract.boarding_house_id ?? undefined,
  room_name: contract.room_name || "",
  room_price: Number(contract.room_price || 0),
  has_ac: Boolean(contract.has_ac),
  tenant_name: contract.tenant_name || "Khách thuê",
  tenant_phone: contract.tenant_phone || "",
  tenant_id_card: contract.tenant_id_card || "",
  tenant_email: contract.tenant_email || "",
  tenant_address: contract.tenant_address || "",
  start_date: contract.start_date || null,
  end_date: contract.end_date || null,
  rent_amount: Number(contract.rent_amount || contract.room_price || 0),
  deposit_amount: Number(contract.deposit_amount ?? contract.deposit ?? 0),
  contract_deposit: Number(contract.contract_deposit ?? contract.deposit ?? 0),
  deposit_mismatch: Boolean(contract.deposit_mismatch),
  billing_day: Number(contract.billing_day || 5),
  electric_start: contract.electric_start != null ? Number(contract.electric_start) : 0,
  water_start: contract.water_start != null ? Number(contract.water_start) : 0,
  occupant_count: contract.occupant_count != null ? Number(contract.occupant_count) : Number(contract.num_people || 1),
  co_tenants: extractCoTenants(contract),
  applied_services_snapshot: normalizeAppliedServicesSnapshot(contract.applied_services_snapshot),
  note: stripCoTenantsFromNote(contract.note),
  status: ["terminated", "ended", "cancelled"].includes(String(contract.status || "").toLowerCase())
    ? "ended"
    : contract.is_expired ? "expired" as any : "active",
});

export const getServiceCategory = (service: Pick<ServiceConfig, "name"> | Pick<AppliedServiceSnapshot, "name">) => {
  const name = String(service?.name || "").toLowerCase();
  if (name.includes("điện") || name.includes("dien") || name.includes("electric")) return "electricity";
  if (name.includes("nước") || name.includes("nuoc") || name.includes("water")) return "water";
  if (name.includes("wifi")) return "wifi";
  if (name.includes("rác") || name.includes("rac")) return "trash";
  if (name.includes("xe") || name.includes("parking") || name.includes("gửi")) return "parking";
  return "other";
};

export const getServiceUnitLabel = (service: Pick<ServiceConfig, "type" | "unit" | "name"> | Pick<AppliedServiceSnapshot, "type" | "unit" | "name" | "display_unit">) => {
  if ("display_unit" in service && service.display_unit) return service.display_unit;
  const type = String(service.type || "").toLowerCase();
  if (type === "per_person") return "/người";
  if (type === "per_room") return "/phòng";
  if (type === "meter" || type === "metered") return getServiceCategory(service) === "water" ? "/m³" : "/kWh";
  return service.unit ? `/${service.unit}` : "/tháng";
};

export const describeServiceType = (service: Pick<ServiceConfig, "type" | "name"> | Pick<AppliedServiceSnapshot, "type" | "name">) => {
  const type = String(service.type || "").toLowerCase();
  if (type === "meter" || type === "metered") return "Theo số đo";
  if (type === "per_person") return "Theo người";
  if (type === "per_room") return "Theo phòng";
  return "Cố định";
};

export const roomStatusMeta = (status?: string, soonEnding = false, isExpired = false) => {
  const norm = String(status || "").toLowerCase();
  if (isExpired || norm === "expired") return { label: "Quá hạn HĐ", className: "border-red-200 bg-red-50 text-red-700" };
  if (soonEnding) return { label: "Sắp hết HĐ", className: "border-orange-200 bg-orange-50 text-orange-700" };
  if (norm === "reserved") return { label: "Đã cọc", className: "border-orange-200 bg-orange-50 text-orange-700" };
  if (norm === "occupied" || norm === "occupied_soon") return { label: "Đang thuê", className: "border-blue-200 bg-blue-50 text-blue-700" };
  if (norm === "maintenance") return { label: "Bảo trì", className: "border-amber-200 bg-amber-50 text-amber-700" };
  if (norm === "disabled") return { label: "Ngưng SD", className: "border-gray-200 bg-gray-50 text-gray-500" };
  return { label: "Trống", className: "border-emerald-200 bg-emerald-50 text-emerald-700" };
};

export const invoiceStatusMeta = (status?: string) => {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "paid" || normalized === "đã thanh toán") return { label: "Đã thanh toán", className: "border-emerald-200 bg-emerald-50 text-emerald-700" };
  if (normalized === "partial" || normalized === "partially_paid" || normalized === "thanh toán một phần") return { label: "Một phần", className: "border-blue-200 bg-blue-50 text-blue-700" };
  if (normalized === "overdue") return { label: "Quá hạn", className: "border-red-200 bg-red-50 text-red-700" };
  if (normalized === "unpaid" || normalized === "sent") return { label: "Chưa thanh toán", className: "border-orange-200 bg-orange-50 text-orange-700" };
  return { label: "Bản nháp", className: "border-slate-200 bg-slate-50 text-slate-600" };
};

export const getFloorFromRoomName = (name?: string) => {
  const firstDigit = String(name || "").match(/\d/)?.[0];
  return firstDigit ? `Tầng ${firstDigit}` : "Chưa rõ";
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

export async function loadBoardingHouses() {
  const res = await apiGet<any>("/owner/boarding-houses");
  return (res?.data ?? []) as BoardingHouse[];
}

export async function createBoardingHouse(input: { name: string; address?: string; description?: string }) {
  const res = await apiPost<any>("/owner/boarding-houses", {
    name: input.name,
    address: input.address || "",
    description: input.description || "",
    status: "ACTIVE",
  });
  return (res?.data ?? res) as BoardingHouse;
}

export async function loadFacilityBlocks(facilityId: string) {
  const res = await apiGet<any>(`/owner/boarding-houses/${facilityId}/blocks`);
  return (res?.data ?? []) as FacilityBlock[];
}

export async function createFacilityBlock(facilityId: string, name: string) {
  const res = await apiPost<any>(`/owner/boarding-houses/${facilityId}/blocks`, { name });
  return (res?.data ?? res) as FacilityBlock;
}

export async function updateFacilityBlock(facilityId: string, blockId: string, name: string) {
  const res = await apiPatch<any>(`/owner/boarding-houses/${facilityId}/blocks/${blockId}`, { name });
  return (res?.data ?? res) as FacilityBlock;
}

export async function deleteFacilityBlock(facilityId: string, blockId: string) {
  return apiDelete<any>(`/owner/boarding-houses/${facilityId}/blocks/${blockId}`);
}

export async function loadBoardingHouse(id: string) {
  const res = await apiGet<any>(`/owner/boarding-houses/${id}`);
  return (res?.data ?? res) as BoardingHouse;
}

export async function loadOwnerRooms(buildingId: string) {
  const res = await apiGet<any>(`/owner/boarding-houses/${buildingId}/rooms`);
  return (res?.data ?? []) as OwnerRoom[];
}

export async function createOwnerRoom(buildingId: string, input: { name: string; price: number; area?: number; maxPeople?: number; blockId?: string | null; status?: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE" }) {
  const res = await apiPost<any>(`/owner/boarding-houses/${buildingId}/rooms`, {
    name: input.name,
    price: Number(input.price || 0),
    area: Number(input.area || 0),
    maxPeople: Number(input.maxPeople || 1),
    blockId: input.blockId ?? null,
    status: input.status || "AVAILABLE",
  });
  return (res?.data ?? res) as OwnerRoom;
}

export async function loadRentalRooms(buildingId?: string) {
  const url = buildingId ? `/rental/rooms?buildingId=${encodeURIComponent(buildingId)}` : "/rental/rooms";
  const res = await apiGet<any>(url);
  return (res?.data ?? []) as RentalRoom[];
}


export async function loadRoom(id: string) {
  const rooms = await loadRentalRooms();
  return rooms.find((room) => String(room.id) === String(id)) || null;
}

export async function loadContracts() {
  const res = await apiGet<any>("/rental/contracts");
  return (res?.data ?? []).map(toContractViewFromApi) as ContractView[];
}

export async function loadContract(id: string) {
  const res = await apiGet<any>(`/rental/contracts/${id}`);
  if (!res?.data) return null;
  return toContractViewFromApi(res.data) as ContractView;
}

export async function loadInvoicesByContract(contractId: string) {
  const res = await apiGet<any>(`/invoices/history/${contractId}`);
  return (res?.data ?? []) as Invoice[];
}

/**
 * Extends a running tenancy.
 *
 * `serviceIds` is deliberately optional: omitting it keeps the prices the tenant
 * already agreed to, and sending it is the explicit act of re-agreeing at the
 * owner's current service prices.
 */
export async function renewContract(
  contractId: string,
  input: { endDate: string; rentAmount?: number; serviceIds?: string[]; note?: string },
) {
  const res = await apiPost<any>(`/rental/contracts/${contractId}/renew`, input);
  return (res?.data ?? res) as any;
}

export type CheckoutMeter = { name: string; unit: string; unitPrice: number; lastReading: number };
export type CheckoutPreview = {
  moveOutDate: string;
  /** The deposit actually held (deposit ledger), which move-out refunds. */
  deposit: number;
  /** What the contract says, when it differs from the ledger. */
  contractDeposit?: number;
  depositMismatch?: boolean;
  rent: { alreadyInvoiced: boolean; monthlyRent: number; daysInMonth: number; stayedDays: number; fromDate: string; proratedAmount: number; invoicedAmount: number };
  meters: { electricity: CheckoutMeter | null; water: CheckoutMeter | null };
  services: { key: string; name: string; type: string; monthlyAmount: number; proratedAmount: number; invoicedAmount: number }[];
  unpaidInvoices: { id: string; month: number; year: number; remaining: number }[];
  periodInvoice: { id: string; month: number; year: number } | null;
};

export async function loadCheckoutPreview(contractId: string, moveOutDate: string) {
  const res = await apiGet<any>(
    `/rental/contracts/${encodeURIComponent(contractId)}/settlement-preview?endDate=${encodeURIComponent(moveOutDate)}`,
  );
  return (res?.data ?? res) as CheckoutPreview;
}

export async function terminateContract(contract: ContractView, input: { refundAmount: number; refundDate: string; refundMethod: string; note: string; walletId?: string; settlementWalletId?: string; settlementAmount?: number; settlementStatus?: string; settledInvoiceIds?: string[] }) {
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

export async function loadInvoices(buildingId?: string) {
  const url = buildingId ? `/invoices?buildingId=${encodeURIComponent(buildingId)}` : "/invoices";
  const res = await apiGet<any>(url);
  return (res?.data ?? []) as Invoice[];
}

export async function loadInvoicesForPeriod(buildingId: string | undefined, month: number, year: number) {
  const params = new URLSearchParams();
  params.append("month", String(month));
  params.append("year", String(year));
  params.append("includeOverdueCarryover", "true");
  if (buildingId) params.append("buildingId", buildingId);

  const res = await apiGet<any>(`/invoices?${params.toString()}`);
  return (res?.data ?? []) as Invoice[];
}

export async function loadInvoicesWithItems(buildingId?: string, month?: number, year?: number) {
  const params = new URLSearchParams();
  params.append("includeItems", "true");
  if (buildingId) params.append("buildingId", buildingId);
  if (month) params.append("month", String(month));
  if (year) params.append("year", String(year));

  const res = await apiGet<any>(`/invoices?${params.toString()}`);
  return (res?.data ?? []) as Invoice[];
}

export async function loadServiceConfigs(activeOnly = true) {
  const res = await apiGet<any>(`/rental/services${activeOnly ? "" : "?activeOnly=0"}`);
  return (res?.data ?? []) as ServiceConfig[];
}


export async function loadInvoice(id: string) {
  const res = await apiGet<any>(`/invoices/${id}`);
  return (res?.data ?? null) as Invoice;
}

export async function loadWallets() {
  const res = await apiGet<any>("/wallets");
  return (res?.data ?? []) as Wallet[];
}

export async function loadPaymentChannels(includeDisabled = false) {
  const res = await apiGet<any>(`/payment-channels${includeDisabled ? "?includeDisabled=true" : ""}`);
  return (res?.data ?? []) as PaymentChannel[];
}

export async function createPaymentChannel(input: Partial<PaymentChannel> & { displayName: string }) {
  const res = await apiPost<any>("/payment-channels", input);
  return res?.data as PaymentChannel;
}

export async function updatePaymentChannel(id: string, input: Partial<PaymentChannel>) {
  const res = await apiPatch<any>(`/payment-channels/${id}`, input);
  return res?.data as PaymentChannel;
}

export async function disablePaymentChannel(id: string) {
  const res = await apiDelete<any>(`/payment-channels/${id}`);
  return res?.data ?? res;
}

export async function loadBankConfig() {
  const res = await apiGet<any>("/bank-config");
  return (res?.data ?? null) as BankConfig | null;
}

export async function loadTransactions() {
  const res = await apiGet<any>("/transactions?limit=200");
  return (res?.data ?? []) as Transaction[];
}

export async function createTransaction(input: { type: "income" | "expense"; amount: number; description: string; categoryId?: string; walletId: string; date: string; metadata?: Record<string, unknown> }) {
  const res = await apiPost<any>("/transactions", input);
  return res?.data ?? res;
}

/** Payments recorded against one invoice (not the owner's latest transactions, filtered). */
export async function loadTransactionsByInvoice(invoiceId: string) {
  const res = await apiGet<any>(`/transactions?invoiceId=${encodeURIComponent(invoiceId)}&limit=100`);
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
  const res = await apiPost<any>("/rental/tenants", validated.data);
  return res?.data;
}

export type Tenant = {
  id: string;
  name: string;
  phone?: string;
  id_card?: string;
  address?: string;
};

export async function loadTenants() {
  const res = await apiGet<any>("/rental/tenants");
  return (res?.data ?? []) as Tenant[];
}

export async function updateTenant(id: string, input: { name?: string; phone?: string; idCard?: string; address?: string }) {
  const res = await apiPatch<any>(`/rental/tenants/${id}`, input);
  return res?.data as Tenant;
}

export async function deleteTenant(id: string) {
  return apiDelete<any>(`/rental/tenants/${id}`);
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
  const res = await apiPost<any>("/rental/contracts", payload);
  return res?.data;
}

/** Unpaid balance of earlier bills a new bill for this room would merge, for previewing before it is created. */
export async function loadPreviousDebt(roomId: string, month: number, year: number) {
  return (await loadMergeableDebts(roomId, month, year)).amount;
}

/** The earlier unpaid bills a new bill would merge, oldest first. */
export async function loadMergeableDebts(roomId: string, month: number, year: number) {
  const res = await apiGet<any>(`/invoices/previous-debt?roomId=${roomId}&month=${month}&year=${year}`);
  return { amount: Number(res?.data || 0), sources: (res?.sources || []) as MergeSource[] };
}

/** Gộp: moves an unpaid bill's remainder onto a later bill (the latest, unless one is given). */
export async function mergeInvoice(invoiceId: string, targetInvoiceId?: string) {
  const res = await apiPost<any>(`/invoices/${invoiceId}/merge`, { targetInvoiceId: targetInvoiceId ?? null });
  return res?.data as { sourceId: string; target: InvoiceRef; amount: number };
}

/** Tách: gives a merged bill its remainder back. */
export async function unmergeInvoice(invoiceId: string) {
  const res = await apiPost<any>(`/invoices/${invoiceId}/unmerge`, {});
  return res?.data as { sourceId: string; target: InvoiceRef; amount: number };
}

export const mergeStateLabel = (merged: Pick<MergedInto, "state" | "month" | "year">) =>
  merged.state === "paid"
    ? `Đã thanh toán (gộp HĐ T${merged.month}/${merged.year})`
    : merged.state === "partial"
      ? `Đã gộp vào HĐ T${merged.month}/${merged.year} · trả một phần`
      : `Đã gộp vào HĐ T${merged.month}/${merged.year} · chờ thanh toán`;


// ── Server-priced invoices ──────────────────────────────────────────────────
// The backend prices every invoice (buildInvoiceDraft). Screens send inputs and
// show the draft it returns, so the preview always equals what gets billed.

export type InvoiceDraftLine = {
  key: string;
  kind: "electricity" | "water" | "service" | "room_service" | "adjustment" | "extra";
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
  creditLeftover: number;
  total: number;
  /** Earlier unpaid bills this bill merges (when the owner keeps the merge on). */
  mergeSources?: MergeSource[];
  mergeApplied?: boolean;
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
  /** Contract services switched off (service_id, or name when missing). */
  excludeServiceIds?: string[];
  skipRent?: boolean;
  /** Negative amount = discount. */
  extraItems?: Array<{ name: string; detail?: string; amount: number }>;
  dueDate?: string;
  invoiceNote?: string;
  paymentChannelId?: string;
};

export async function previewInvoice(input: InvoiceInputs) {
  const res = await apiPost<any>("/invoices/preview", input);
  return res?.data as InvoiceDraft;
}

export type BulkDraftResult = { contractId: string | null; roomId: string | null; draft?: InvoiceDraft; error?: string; code?: string };

export async function previewInvoicesBulk(inputs: InvoiceInputs[]) {
  const res = await apiPost<any>("/invoices/preview-bulk", { invoices: inputs });
  return (res?.data ?? []) as BulkDraftResult[];
}

/** Creates an invoice priced by the server from inputs (no client-built items). */
export async function createInvoiceFromInputs(input: InvoiceInputs) {
  const res = await apiPost<any>("/invoices", input);
  return res?.data as Invoice;
}


export async function recordPayment(invoice: Invoice, input: { amount: number; walletId: string; date: string; method: string; collector: string; note?: string }) {
  const res = await apiPost<any>(`/invoices/${invoice.id}/collect-payment`, {
    amount: Number(input.amount || 0),
    walletId: input.walletId,
    date: input.date,
    method: input.method,
    note: `${input.method}${input.note ? ` · ${input.note}` : ""}`,
  });
  
  if (res?.error) throw new Error(res.error);
  return res?.data;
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

export async function updateRoom(id: string, input: Partial<RentalRoom>) {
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
  const res = await apiPost<any>("/invoices/bulk-create", items);
  return res?.data ?? [];
}

export async function bulkCollectPayments(invoiceIds: (string)[], walletId: string) {
  const res = await apiPost<any>("/invoices/bulk-collect-payment", {
    invoiceIds,
    walletId,
  });
  return res?.data ?? [];
}

export async function loadLatestMeterReadings(roomId: string) {
  const res = await apiGet<any>(`/invoices/latest-meter-readings?roomId=${roomId}`);
  return res?.data ?? { elec_old: 0, water_old: 0 };
}

export async function loadPendingBilling(month: number, year: number, facilityId?: string) {
  const [rooms, invoices] = await Promise.all([
    loadRentalRooms(facilityId),
    loadInvoices(facilityId)
  ]);
  
  const existingRoomIds = new Set(
    invoices
      .filter(i => i.month === month && i.year === year)
      .map(i => i.room_id)
  );

  return rooms.filter(room => {
    const status = String(room.status || "").toLowerCase();
    if (status !== "occupied" || !room.contract_id) return false;
    if (existingRoomIds.has(room.id)) return false;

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
  const res = await apiGet<any>("/me/profile");
  return res?.data?.user ?? res?.user ?? res;
}

export async function loadSettingsMap() {
  const res = await apiGet<any>("/owner/settings");
  const map: Record<string, any> = {};
  (res?.data || []).forEach((s: any) => {
    map[s.key] = s.value;
  });
  return map;
}

// ═══════════════════════════════════════════
// Deposit Management
// ═══════════════════════════════════════════

export type DepositStatus =
  | "pending"
  | "holding"
  | "held"
  | "transferred"
  | "forfeited"
  | "refunded"
  | "cancelled";

export type DepositMode = "partial" | "full";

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
  type?: "reservation" | "contract";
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

export const depositPaymentView = (deposit: Deposit) => {
  const payment = deposit.payment;
  const channel = deposit.payment_channel;
  const account = payment?.account;
  const paid = Number(deposit.paid_amount ?? (deposit.status === "holding" || deposit.status === "held" ? deposit.amount : 0));
  const fallbackPayable =
    deposit.status === "cancelled" || deposit.status === "refunded" || deposit.status === "forfeited" || deposit.status === "transferred"
      ? 0
      : Math.max(0, Math.round(Number(deposit.amount || 0) - paid));
  const amount = payment ? payment.amount : Number(deposit.qr_payable_amount ?? fallbackPayable);
  const bankId = account?.bankId ?? (channel?.bank_id || channel?.bankId || "");
  const accountNo = account?.accountNo ?? (channel?.account_no || channel?.accountNo || "");
  const accountName = account?.accountName ?? (channel?.account_name || channel?.accountName || "");
  const content = payment?.content ?? (deposit.payment_code || "");
  const clean = (v: string) => String(v || "").replace(/\s/g, "");
  const fallbackQr =
    amount > 0 && clean(bankId) && clean(accountNo) && content
      ? `https://img.vietqr.io/image/${clean(bankId)}-${clean(accountNo)}-compact2.png?${new URLSearchParams({
          amount: String(Math.round(amount)),
          addInfo: content,
          ...(accountName ? { accountName } : {}),
        }).toString()}`
      : "";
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

export async function loadDeposits() {
  const res = await apiGet<any>("/rental/deposits");
  return (res?.data ?? []) as Deposit[];
}

export async function loadDeposit(id: string) {
  const res = await apiGet<any>(`/rental/deposits/${id}`);
  return (res?.data ?? res) as Deposit;
}

export async function createDeposit(input: DepositInput) {
  const res = await apiPost<any>("/rental/deposits", input);
  return res?.data as Deposit;
}

export async function confirmDepositPayment(
  id: string,
  input: {
    walletId: string;
    amount?: number;
    paymentMethod?: "cash" | "bank_transfer" | "manual";
    date?: string;
    note?: string;
  },
) {
  const res = await apiPost<any>(`/rental/deposits/${id}/pay`, input);
  return (res?.data ?? res) as Deposit;
}

export async function requestDepositTopupQr(id: string, targetAmount?: number) {
  const res = await apiPost<any>(`/rental/deposits/${id}/request-topup`, targetAmount ? { targetAmount } : {});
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
  return updateDepositStatus(id, "cancelled", note);
}

/** End a reservation: the room becomes vacant; the already-recorded deposit stays as income. */
export async function forfeitReservationDeposit(id: string) {
  const res = await apiPost<any>(`/rental/deposits/${id}/forfeit`, {});
  return res?.data;
}

// ═══════════════════════════════════════════
// Service Config Management
// ═══════════════════════════════════════════

export async function createService(input: Omit<ServiceConfig, "id">) {
  const res = await apiPost<any>("/rental/services", input);
  return (res?.data ?? res) as ServiceConfig;
}

export async function updateService(id: string, input: Partial<ServiceConfig>) {
  const res = await apiPatch<any>(`/rental/services/${id}`, input);
  return (res?.data ?? res) as ServiceConfig;
}

export async function deleteService(id: string) {
  const res = await apiDelete<any>(`/rental/services/${id}`);
  return res;
}

export async function toggleServiceStatus(id: string, active: boolean) {
  const res = await apiPatch<any>(`/rental/services/${id}`, { active });
  return (res?.data ?? res) as ServiceConfig;
}

export async function updateServicePrice(
  id: string,
  input: { newUnitPrice: number; newUnitPriceAc?: number; effectiveDate: string },
) {
  const res = await apiPost<any>(`/rental/services/${id}/price-update`, input);
  return res?.data as { service: ServiceConfig; history: ServicePriceHistoryEntry };
}

export async function loadServicePriceHistory(id: string) {
  const res = await apiGet<any>(`/rental/services/${id}/price-history`);
  return (res?.data ?? []) as ServicePriceHistoryEntry[];
}

export async function loadRoomServices(roomId: string) {
  const res = await apiGet<any>(`/rental/rooms/${roomId}/services`);
  return (res?.data ?? []) as RoomService[];
}

export async function addRoomService(
  roomId: string,
  input: { serviceId: string; quantity?: number; customUnitPrice?: number; startDate?: string },
) {
  const res = await apiPost<any>(`/rental/rooms/${roomId}/services`, input);
  return res?.data as RoomService;
}

export async function updateRoomService(
  id: string,
  input: { quantity?: number; customUnitPrice?: number | null; status?: "active" | "inactive" },
) {
  const res = await apiPatch<any>(`/rental/room-services/${id}`, input);
  return res?.data as RoomService;
}

export async function loadRoomAdjustments(roomId: string) {
  const res = await apiGet<any>(`/rental/rooms/${roomId}/adjustments`);
  return (res?.data ?? []) as RoomAdjustment[];
}

export async function addRoomAdjustment(
  roomId: string,
  input: { label: string; amount: number; periodMonth: number; periodYear: number; note?: string },
) {
  const res = await apiPost<any>(`/rental/rooms/${roomId}/adjustments`, input);
  return res?.data as RoomAdjustment;
}

export async function deleteRoomAdjustment(id: string) {
  return apiDelete<any>(`/rental/room-adjustments/${id}`);
}

export async function addInvoiceItem(invoiceId: string, input: { name: string; amount: number; note?: string }) {
  const res = await apiPost<any>(`/invoices/${invoiceId}/items`, input);
  return res?.data;
}

export async function seedDefaultServices() {
  const res = await apiPost<any>("/rental/services/seed-defaults", {});
  return {
    data: (res?.data ?? []) as ServiceConfig[],
    created: Number(res?.created ?? 0),
    skipped: Number(res?.skipped ?? 0),
  };
}

// ═══════════════════════════════════════════
// Wallet Management
// ═══════════════════════════════════════════

export async function createWallet(input: { name: string; type?: string }) {
  const res = await apiPost<any>("/wallets", input);
  return (res?.data ?? res) as Wallet;
}

// ═══════════════════════════════════════════
// Transaction Categories
// ═══════════════════════════════════════════

export interface TransactionCategory {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  type: "income" | "expense";
  wallet_id?: string;
}

export async function loadCategories() {
  const res = await apiGet<any>("/categories");
  return (res?.data ?? res ?? []) as TransactionCategory[];
}

export async function createCategory(input: { name: string; icon?: string; color?: string; type: "income" | "expense"; walletId?: string }) {
  const res = await apiPost<any>("/categories", input);
  return (res?.data ?? res) as TransactionCategory;
}

export async function deleteCategory(id: string) {
  return apiDelete<any>(`/categories/${id}`);
}

// ── Cân đối điện nước ─────────────────────────────────────────────────────────

export type UtilityKind = "electricity" | "water";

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
  source: "bill" | "matched";
};

export type UtilityBalance = {
  year: number;
  facilityId: string | null;
  months: Array<{ month: number; electricity: UtilityFigures; water: UtilityFigures; profit: number }>;
  totals: { electricity: UtilityFigures; water: UtilityFigures; profit: number };
  bills: UtilityBill[];
};

export async function loadUtilityBalance(year: number, facilityId?: string) {
  const qs = new URLSearchParams({ year: String(year) });
  if (facilityId) qs.set("facilityId", facilityId);
  const res = await apiGet<any>(`/owner/utilities?${qs.toString()}`);
  return (res?.data ?? res) as UtilityBalance;
}

/** Records what the owner paid EVN / the water company for one month. */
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
  const label = input.utility === "electricity" ? "Tiền điện" : "Tiền nước";
  const description = [
    `${label} tháng ${input.month}/${input.year}`,
    input.facilityName ? `– ${input.facilityName}` : "",
    input.note ? `(${input.note})` : "",
  ].filter(Boolean).join(" ");
  return createTransaction({
    type: "expense",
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

/**
 * Changes a recorded utility payment. The Sổ thu chi transaction is updated
 * (the wallet balance follows the new amount) and pinned to its month.
 */
export async function updateUtilityBill(
  bill: UtilityBill,
  input: { amount: number; usage?: number | null; month: number; year: number },
) {
  const period = `tháng ${input.month}/${input.year}`;
  const label = bill.utility === "electricity" ? "Tiền điện" : "Tiền nước";
  let description = bill.description || `${label} ${period}`;
  if (bill.source === "bill") {
    description = /tháng \d{1,2}\/\d{4}/.test(description)
      ? description.replace(/tháng \d{1,2}\/\d{4}/, period)
      : `${label} ${period}`;
  }
  const res = await apiPatch<any>(`/transactions/${bill.id}`, {
    amount: input.amount,
    description,
    metadata: {
      utility: bill.utility,
      month: input.month,
      year: input.year,
      usage: input.usage ?? null,
      facilityId: bill.facilityId || null,
    },
  });
  return res?.data ?? res;
}
