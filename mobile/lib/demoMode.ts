/**
 * TrọCare Mobile — 100% Client-Only Local Demo Mode
 *
 * Served purely in memory from api.ts before any network request is made.
 * Zero calls ever reach localhost:8787 or production APIs/databases while Demo Mode is active.
 * Covers EVERY mobile screen & endpoint with full stateful in-memory CRUD parity.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { AuthUser } from './auth';

const DEMO_STORAGE_KEY = 'trocare_mobile_demo_mode_v1';
const DEMO_OPT_OUT_KEY = 'trocare_mobile_demo_opted_out_v1';
export const DEMO_ACCESS_TOKEN = 'trocare-local-demo-token';

function isLocalWebPreviewHost(): boolean {
  return (
    typeof __DEV__ !== 'undefined' &&
    __DEV__ &&
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname)
  );
}

function clearStaleWebAuthStorage(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem('trocare_access_token');
    window.localStorage.removeItem('trocare_refresh_token');
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('trocare_api_cache_v1:')) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Non-fatal
  }
}

function readInitialWebDemoFlag(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    if (window.localStorage.getItem(DEMO_STORAGE_KEY) === '1') {
      return true;
    }
    // On localhost Expo Web preview, Google native Sign-In is unavailable and
    // local backend :8787 may be offline or pointing at production DB.
    // Default automatically into isolated client-only Demo Mode (and purge any
    // stale real token) unless the user explicitly clicked "Thoát".
    if (isLocalWebPreviewHost() && window.localStorage.getItem(DEMO_OPT_OUT_KEY) !== '1') {
      clearStaleWebAuthStorage();
      window.localStorage.setItem(DEMO_STORAGE_KEY, '1');
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

let demoModeActive = readInitialWebDemoFlag();

export const DEMO_USER: AuthUser & { name: string; avatarUrl: null; provider: string } = {
  id: 'demo-owner',
  name: 'Chủ trọ Demo',
  email: 'demo@trocare.local',
  role: 'OWNER',
  status: 'ACTIVE',
  approvalStatus: 'ACTIVE',
  is_profile_completed: true,
  isProfileCompleted: true,
  onboardingStep: 'DONE',
  avatarUrl: null,
  provider: 'demo',
};

export function isMobileDemoMode(): boolean {
  return demoModeActive;
}

export async function hydrateDemoModeFlag(): Promise<boolean> {
  if (demoModeActive) return true;
  try {
    const raw = await AsyncStorage.getItem(DEMO_STORAGE_KEY);
    if (raw === '1') {
      demoModeActive = true;
      return true;
    }
    if (isLocalWebPreviewHost()) {
      const optedOut = await AsyncStorage.getItem(DEMO_OPT_OUT_KEY);
      if (optedOut !== '1') {
        clearStaleWebAuthStorage();
        demoModeActive = true;
        await AsyncStorage.setItem(DEMO_STORAGE_KEY, '1');
        return true;
      }
    }
    demoModeActive = false;
  } catch {
    demoModeActive = false;
  }
  return demoModeActive;
}

export async function enableMobileDemoMode(): Promise<void> {
  demoModeActive = true;
  resetDemoState();
  try {
    clearStaleWebAuthStorage();
    await AsyncStorage.removeItem(DEMO_OPT_OUT_KEY);
    await AsyncStorage.setItem(DEMO_STORAGE_KEY, '1');
  } catch {
    // Non-fatal
  }
}

export async function exitMobileDemoMode(): Promise<void> {
  demoModeActive = false;
  try {
    await AsyncStorage.removeItem(DEMO_STORAGE_KEY);
    if (isLocalWebPreviewHost()) {
      await AsyncStorage.setItem(DEMO_OPT_OUT_KEY, '1');
    }
  } catch {
    // Non-fatal
  }
}

// ─── Date Helpers ───
function iso(year: number, month: number, day: number): string {
  const maxDay = new Date(year, month, 0).getDate();
  const safeDay = Math.min(Math.max(1, day), maxDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

function shiftMonth(year: number, month: number, deltaMonths: number): { year: number; month: number } {
  const d = new Date(year, month - 1 + deltaMonths, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

function makeItems(elec: number, water: number, wifi = 100000, trash = 20000) {
  return [
    { id: 'it-e', name: 'Tiền điện', detail: 'Theo chỉ số công tơ', amount: elec },
    { id: 'it-w', name: 'Tiền nước', detail: 'Theo chỉ số đồng hồ', amount: water },
    ...(wifi > 0 ? [{ id: 'it-wifi', name: 'Wifi / Internet', detail: 'Cố định hàng tháng', amount: wifi }] : []),
    ...(trash > 0 ? [{ id: 'it-rac', name: 'Tiền rác', detail: 'Theo phòng', amount: trash }] : []),
  ];
}

// ─── Mutable In-Memory Demo Store ───
type DemoState = {
  profile: Record<string, any>;
  facilities: any[];
  blocks: any[];
  rooms: any[];
  tenants: any[];
  contracts: any[];
  deposits: any[];
  invoices: any[];
  transactions: any[];
  wallets: any[];
  services: any[];
  servicePriceHistory: Record<string, any[]>;
  categories: any[];
  settings: Array<{ key: string; value: any; type?: string; category?: string }>;
  paymentChannels: any[];
  bankConfig: Record<string, any>;
  notifications: any[];
  notificationPrefs: Record<string, boolean>;
  sepayEvents: any[];
  tradingItems: any[];
  feedbacks: any[];
  feedbackComments: Record<string, any[]>;
  auditLogs: any[];
  roomServices: Record<string, any[]>;
  roomAdjustments: Record<string, any[]>;
  zaloLogs: Record<string, any[]>;
  zcaConnected: boolean;
};

const ALL_PERMISSIONS = [
  'invoice.view',
  'invoice.create',
  'invoice.delete',
  'payment.create',
  'room.view',
  'room.manage',
  'tenant.view',
  'contract.view',
  'contract.manage',
  'transaction.view',
  'transaction.create',
  'report.view',
  'feedback.view',
  'settings.manage',
];

const DEMO_PROVINCES = [
  { code: '79', name: 'TP. Hồ Chí Minh', full_name: 'Thành phố Hồ Chí Minh' },
  { code: '01', name: 'Hà Nội', full_name: 'Thành phố Hà Nội' },
  { code: '48', name: 'Đà Nẵng', full_name: 'Thành phố Đà Nẵng' },
  { code: '74', name: 'Bình Dương', full_name: 'Tỉnh Bình Dương' },
];

const DEMO_DISTRICTS: Record<string, Array<{ code: string; name: string; full_name: string }>> = {
  '79': [
    { code: '774', name: 'Quận 5', full_name: 'Quận 5' },
    { code: '769', name: 'TP. Thủ Đức', full_name: 'Thành phố Thủ Đức' },
    { code: '765', name: 'Bình Thạnh', full_name: 'Quận Bình Thạnh' },
    { code: '760', name: 'Quận 1', full_name: 'Quận 1' },
  ],
  '01': [
    { code: '005', name: 'Cầu Giấy', full_name: 'Quận Cầu Giấy' },
    { code: '006', name: 'Đống Đa', full_name: 'Quận Đống Đa' },
  ],
  '48': [
    { code: '492', name: 'Hải Châu', full_name: 'Quận Hải Châu' },
    { code: '493', name: 'Sơn Trà', full_name: 'Quận Sơn Trà' },
  ],
  '74': [
    { code: '724', name: 'Dĩ An', full_name: 'Thành phố Dĩ An' },
    { code: '725', name: 'Thuận An', full_name: 'Thành phố Thuận An' },
  ],
};

function makeRoomServicesFor(roomId: string) {
  return [
    { id: `rs_${roomId}_s1`, room_id: roomId, service_id: 's1', service_name: 'Tiền điện', name: 'Tiền điện', category: 'electricity', type: 'metered', unit: 'kWh', unit_price: 3500, applied_unit_price: 3500, custom_unit_price: 3500, quantity: 1, status: 'active' },
    { id: `rs_${roomId}_s2`, room_id: roomId, service_id: 's2', service_name: 'Tiền nước', name: 'Tiền nước', category: 'water', type: 'metered', unit: 'm³', unit_price: 15000, applied_unit_price: 15000, custom_unit_price: 15000, quantity: 1, status: 'active' },
    { id: `rs_${roomId}_s3`, room_id: roomId, service_id: 's3', service_name: 'Wifi / Internet', name: 'Wifi / Internet', category: 'other', type: 'fixed', unit: 'tháng', unit_price: 100000, applied_unit_price: 100000, custom_unit_price: 100000, quantity: 1, status: 'active' },
    { id: `rs_${roomId}_s4`, room_id: roomId, service_id: 's4', service_name: 'Tiền rác', name: 'Tiền rác', category: 'other', type: 'per_room', unit: 'phòng', unit_price: 20000, applied_unit_price: 20000, custom_unit_price: 20000, quantity: 1, status: 'active' },
  ];
}

function createInitialDemoState(): DemoState {
  const now = new Date();
  const curY = now.getFullYear();
  const curM = now.getMonth() + 1;
  const prev1 = shiftMonth(curY, curM, -1);
  const next1 = shiftMonth(curY, curM, 1);

  const paymentChannel = {
    provider: 'sepay',
    bank_id: 'MB',
    bankName: 'MB Bank',
    account_no: '999988887777',
    account_name: 'CHU TRO DEMO',
  };

  const defaultAppliedServices = [
    { service_id: 's1', name: 'Tiền điện', category: 'electricity', type: 'metered', unit: 'kWh', applied_unit_price: 3500, unit_price: 3500 },
    { service_id: 's2', name: 'Tiền nước', category: 'water', type: 'metered', unit: 'm³', applied_unit_price: 15000, unit_price: 15000 },
    { service_id: 's3', name: 'Wifi / Internet', category: 'other', type: 'fixed', unit: 'tháng', applied_unit_price: 100000, unit_price: 100000, amount: 100000 },
    { service_id: 's4', name: 'Tiền rác', category: 'other', type: 'per_room', unit: 'phòng', applied_unit_price: 20000, unit_price: 20000, amount: 20000 },
  ];

  const facilities = [
    { id: 'f1', name: 'Dãy trọ Minh Anh', address: '12 Nguyễn Văn Cừ, Q.5, TP.HCM', description: 'Gần ĐH Khoa học Tự nhiên, an ninh vân tay 24/7', status: 'ACTIVE' },
    { id: 'f2', name: 'Nhà trọ Bình Minh', address: '88 Lê Lợi, TP. Thủ Đức, TP.HCM', description: 'Khu dân cư yên tĩnh, có hầm gửi xe', status: 'ACTIVE' },
    { id: 'f3', name: 'Khu trọ Hạnh Phúc', address: '214 Xô Viết Nghệ Tĩnh, Bình Thạnh', description: 'Phòng mới xây có gác lửng & máy lạnh', status: 'ACTIVE' },
  ];

  const blocks = [
    { id: 'b1', boarding_house_id: 'f1', name: 'Dãy A · Tầng 1' },
    { id: 'b2', boarding_house_id: 'f1', name: 'Dãy B · Tầng 2' },
    { id: 'b3', boarding_house_id: 'f2', name: 'Khu trước' },
    { id: 'b4', boarding_house_id: 'f2', name: 'Khu sau' },
    { id: 'b5', boarding_house_id: 'f3', name: 'Lầu 1' },
    { id: 'b6', boarding_house_id: 'f3', name: 'Lầu 2' },
  ];

  const rooms = [
    { id: 'r1', boarding_house_id: 'f1', block_id: 'b1', name: 'P101', price: 3500000, rent_amount: 3500000, deposit: 3500000, area: 22, max_people: 3, num_people: 2, status: 'occupied', has_ac: true, tenant_id: 't1', tenant_name: 'Nguyễn Văn An', tenant_phone: '0901234567', start_date: iso(curY, 1, 1), end_date: iso(curY + 1, 1, 1), contract_id: 'c1' },
    { id: 'r2', boarding_house_id: 'f1', block_id: 'b1', name: 'P102', price: 2800000, rent_amount: 2800000, deposit: 2800000, area: 18, max_people: 2, num_people: 2, status: 'occupied', has_ac: false, tenant_id: 't2', tenant_name: 'Trần Thị Bình', tenant_phone: '0912345678', start_date: iso(curY, 2, 1), end_date: iso(next1.year, next1.month, 5), contract_id: 'c2' },
    { id: 'r3', boarding_house_id: 'f1', block_id: 'b1', name: 'P103', price: 3200000, area: 20, max_people: 2, num_people: 0, status: 'reserved', has_ac: true, tenant_name: 'Đỗ Thị Em', tenant_phone: '0934567890', contract_id: null, reservation_deposit_id: 'd1', reservation_tenant_name: 'Đỗ Thị Em', reservation_amount: 500000, reservation_paid_amount: 500000, reservation_target_amount: 3200000, reservation_status: 'active' },
    { id: 'r4', boarding_house_id: 'f1', block_id: 'b2', name: 'P104', price: 2500000, rent_amount: 2500000, deposit: 2500000, area: 16, max_people: 2, num_people: 1, status: 'occupied', has_ac: false, tenant_id: 't3', tenant_name: 'Lê Văn Cường', tenant_phone: '0923456789', start_date: iso(curY, 3, 15), end_date: iso(curY + 1, 3, 15), contract_id: 'c3' },
    { id: 'r5', boarding_house_id: 'f1', block_id: 'b2', name: 'P105', price: 3000000, area: 20, max_people: 3, num_people: 0, status: 'vacant', has_ac: true, tenant_name: null, tenant_phone: null, contract_id: null },
    { id: 'r6', boarding_house_id: 'f2', block_id: 'b3', name: 'P201', price: 4000000, rent_amount: 4000000, deposit: 4000000, area: 25, max_people: 3, num_people: 3, status: 'occupied', has_ac: true, tenant_id: 't4', tenant_name: 'Phạm Thị Dung', tenant_phone: '0945678901', start_date: iso(curY, 4, 1), end_date: iso(curY + 1, 4, 1), contract_id: 'c4' },
    { id: 'r7', boarding_house_id: 'f2', block_id: 'b3', name: 'P202', price: 3500000, area: 22, max_people: 2, num_people: 0, status: 'vacant', has_ac: true, tenant_name: null, tenant_phone: null, contract_id: null },
    { id: 'r8', boarding_house_id: 'f2', block_id: 'b4', name: 'P203', price: 3000000, area: 20, max_people: 2, num_people: 0, status: 'maintenance', has_ac: false, tenant_name: null, tenant_phone: null, contract_id: null },
    { id: 'r9', boarding_house_id: 'f3', block_id: 'b5', name: 'P301', price: 3800000, rent_amount: 3800000, deposit: 3800000, area: 24, max_people: 3, num_people: 2, status: 'occupied', has_ac: true, tenant_id: 't5', tenant_name: 'Ngô Quốc Bảo', tenant_phone: '0961234567', start_date: iso(curY, 2, 1), end_date: iso(curY + 1, 2, 1), contract_id: 'c6' },
    { id: 'r10', boarding_house_id: 'f3', block_id: 'b5', name: 'P302', price: 3600000, rent_amount: 3600000, deposit: 3600000, area: 22, max_people: 2, num_people: 2, status: 'occupied', has_ac: true, tenant_id: 't6', tenant_name: 'Hoàng Thị Lan', tenant_phone: '0972345678', start_date: iso(curY, 5, 1), end_date: iso(curY + 1, 5, 1), contract_id: 'c7' },
    { id: 'r11', boarding_house_id: 'f3', block_id: 'b6', name: 'P303', price: 3500000, area: 22, max_people: 2, num_people: 0, status: 'reserved', has_ac: true, tenant_name: 'Vũ Minh Khôi', tenant_phone: '0983456789', contract_id: null, reservation_deposit_id: 'd2', reservation_tenant_name: 'Vũ Minh Khôi', reservation_amount: 500000, reservation_paid_amount: 0, reservation_target_amount: 3500000, reservation_status: 'pending' },
    { id: 'r12', boarding_house_id: 'f3', block_id: 'b6', name: 'P304', price: 3400000, area: 24, max_people: 3, num_people: 0, status: 'vacant', has_ac: true, tenant_name: null, tenant_phone: null, contract_id: null },
  ];

  const tenants = [
    { id: 't1', name: 'Nguyễn Văn An', phone: '0901234567', email: 'an.nguyen@demo.local', id_card: '079096012345', address: 'Quận 1, TP. Hồ Chí Minh', created_at: iso(curY, 1, 1) },
    { id: 't2', name: 'Trần Thị Bình', phone: '0912345678', email: 'binh.tran@demo.local', id_card: '079096054321', address: 'Quận 3, TP. Hồ Chí Minh', created_at: iso(curY, 2, 1) },
    { id: 't3', name: 'Lê Văn Cường', phone: '0923456789', email: 'cuong.le@demo.local', id_card: '079096098765', address: 'Bình Thạnh, TP. Hồ Chí Minh', created_at: iso(curY, 3, 15) },
    { id: 't4', name: 'Phạm Thị Dung', phone: '0945678901', email: 'dung.pham@demo.local', id_card: '079096088888', address: 'Thủ Đức, TP. Hồ Chí Minh', created_at: iso(curY, 4, 1) },
    { id: 't5', name: 'Ngô Quốc Bảo', phone: '0961234567', email: 'bao.ngo@demo.local', id_card: '079096077777', address: 'Bình Thạnh, TP. Hồ Chí Minh', created_at: iso(curY, 2, 1) },
    { id: 't6', name: 'Hoàng Thị Lan', phone: '0972345678', email: 'lan.hoang@demo.local', id_card: '079096066666', address: 'Gò Vấp, TP. Hồ Chí Minh', created_at: iso(curY, 5, 1) },
  ];

  const contracts = [
    {
      id: 'c1', room_id: 'r1', boarding_house_id: 'f1', room_name: 'P101', facility_name: 'Dãy trọ Minh Anh', room_price: 3500000, has_ac: true,
      tenant_id: 't1', tenant_name: 'Nguyễn Văn An', tenant_phone: '0901234567', tenant_email: 'an.nguyen@demo.local', tenant_id_card: '079096012345',
      start_date: iso(curY, 1, 1), end_date: iso(curY + 1, 1, 1), rent_amount: 3500000, deposit: 3500000, deposit_amount: 3500000, billing_day: 5, num_people: 2, occupant_count: 2, status: 'active',
      co_tenants: [{ id: 'ct-p101-1', name: 'Lê Minh Khoa', phone: '0908111222', idCard: '079098001122', relationship: 'Bạn cùng phòng' }],
      applied_services_snapshot: defaultAppliedServices,
    },
    {
      id: 'c2', room_id: 'r2', boarding_house_id: 'f1', room_name: 'P102', facility_name: 'Dãy trọ Minh Anh', room_price: 2800000, has_ac: false,
      tenant_id: 't2', tenant_name: 'Trần Thị Bình', tenant_phone: '0912345678', tenant_email: 'binh.tran@demo.local', tenant_id_card: '079096054321',
      start_date: iso(curY, 2, 1), end_date: iso(next1.year, next1.month, 5), rent_amount: 2800000, deposit: 2800000, deposit_amount: 2800000, billing_day: 5, num_people: 2, occupant_count: 2, status: 'active',
      co_tenants: [],
      applied_services_snapshot: defaultAppliedServices,
    },
    {
      id: 'c3', room_id: 'r4', boarding_house_id: 'f1', room_name: 'P104', facility_name: 'Dãy trọ Minh Anh', room_price: 2500000, has_ac: false,
      tenant_id: 't3', tenant_name: 'Lê Văn Cường', tenant_phone: '0923456789', tenant_email: 'cuong.le@demo.local', tenant_id_card: '079096098765',
      start_date: iso(curY, 3, 15), end_date: iso(curY + 1, 3, 15), rent_amount: 2500000, deposit: 2500000, deposit_amount: 2500000, billing_day: 10, num_people: 1, occupant_count: 1, status: 'active',
      co_tenants: [],
      applied_services_snapshot: defaultAppliedServices,
    },
    {
      id: 'c4', room_id: 'r6', boarding_house_id: 'f2', room_name: 'P201', facility_name: 'Nhà trọ Bình Minh', room_price: 4000000, has_ac: true,
      tenant_id: 't4', tenant_name: 'Phạm Thị Dung', tenant_phone: '0945678901', tenant_email: 'dung.pham@demo.local', tenant_id_card: '079096088888',
      start_date: iso(curY, 4, 1), end_date: iso(curY + 1, 4, 1), rent_amount: 4000000, deposit: 4000000, deposit_amount: 4000000, billing_day: 5, num_people: 3, occupant_count: 3, status: 'active',
      co_tenants: [
        { id: 'ct-p201-1', name: 'Phạm Minh Tuấn', phone: '0945000111', idCard: '079097003344', relationship: 'Em trai' },
        { id: 'ct-p201-2', name: 'Phạm Ngọc Hân', phone: '0945000222', relationship: 'Em gái' },
      ],
      applied_services_snapshot: defaultAppliedServices,
    },
    {
      id: 'c6', room_id: 'r9', boarding_house_id: 'f3', room_name: 'P301', facility_name: 'Khu trọ Hạnh Phúc', room_price: 3800000, has_ac: true,
      tenant_id: 't5', tenant_name: 'Ngô Quốc Bảo', tenant_phone: '0961234567', tenant_email: 'bao.ngo@demo.local', tenant_id_card: '079096077777',
      start_date: iso(curY, 2, 1), end_date: iso(curY + 1, 2, 1), rent_amount: 3800000, deposit: 3800000, deposit_amount: 3800000, billing_day: 5, num_people: 2, occupant_count: 2, status: 'active',
      co_tenants: [],
      applied_services_snapshot: defaultAppliedServices,
    },
    {
      id: 'c7', room_id: 'r10', boarding_house_id: 'f3', room_name: 'P302', facility_name: 'Khu trọ Hạnh Phúc', room_price: 3600000, has_ac: true,
      tenant_id: 't6', tenant_name: 'Hoàng Thị Lan', tenant_phone: '0972345678', tenant_email: 'lan.hoang@demo.local', tenant_id_card: '079096066666',
      start_date: iso(curY, 5, 1), end_date: iso(curY + 1, 5, 1), rent_amount: 3600000, deposit: 3600000, deposit_amount: 3600000, billing_day: 5, num_people: 2, occupant_count: 2, status: 'active',
      co_tenants: [],
      applied_services_snapshot: defaultAppliedServices,
    },
  ];

  const deposits = [
    {
      id: 'd1',
      room_id: 'r3',
      boarding_house_id: 'f1',
      room_name: 'P103',
      room_price: 3200000,
      facility_name: 'Dãy trọ Minh Anh',
      tenant_name: 'Đỗ Thị Em',
      tenant_phone: '0934567890',
      type: 'reservation',
      deposit_mode: 'partial',
      amount: 500000,
      target_amount: 3200000,
      paid_amount: 500000,
      qr_payable_amount: 0,
      remaining_to_target: 2700000,
      is_fully_funded: false,
      payment_code: 'TCDEP3A8F19C2B4',
      hold_until: iso(next1.year, next1.month, 5),
      deposit_date: iso(curY, curM, 2),
      status: 'holding',
      note: 'Cọc giữ chỗ 500k, ngày nhận phòng đóng bổ sung đủ 1 tháng (3.2tr)',
      contract_id: null,
    },
    {
      id: 'd2',
      room_id: 'r11',
      boarding_house_id: 'f3',
      room_name: 'P303',
      room_price: 3500000,
      facility_name: 'Khu trọ Hạnh Phúc',
      tenant_name: 'Vũ Minh Khôi',
      tenant_phone: '0983456789',
      type: 'reservation',
      deposit_mode: 'partial',
      amount: 500000,
      target_amount: 3500000,
      paid_amount: 0,
      qr_payable_amount: 500000,
      remaining_to_target: 3500000,
      is_fully_funded: false,
      payment_code: 'TCDEP9C4A22E8B1',
      hold_until: iso(next1.year, next1.month, 8),
      deposit_date: iso(curY, curM, 14),
      status: 'pending',
      note: 'Chờ khách quét VietQR giữ chỗ 500k cho phòng P303',
      contract_id: null,
    },
  ];

  const invoices = [
    { id: 'inv1', room_id: 'r1', boarding_house_id: 'f1', contract_id: 'c1', room_name: 'P101', facility_name: 'Dãy trọ Minh Anh', tenant_name: 'Nguyễn Văn An', tenant_phone: '0901234567', month: curM, year: curY, room_fee: 3500000, total_amount: 3990000, paid_amount: 3990000, status: 'paid', elec_old: 1200, elec_new: 1280, water_old: 45, water_new: 51, payment_code: 'TROP101', payment_channel: paymentChannel, items: makeItems(280000, 90000) },
    { id: 'inv2', room_id: 'r2', boarding_house_id: 'f1', contract_id: 'c2', room_name: 'P102', facility_name: 'Dãy trọ Minh Anh', tenant_name: 'Trần Thị Bình', tenant_phone: '0912345678', month: curM, year: curY, room_fee: 2800000, total_amount: 3162000, paid_amount: 0, status: 'sent', elec_old: 800, elec_new: 852, water_old: 30, water_new: 34, payment_code: 'TROP102', payment_channel: paymentChannel, items: makeItems(182000, 60000) },
    { id: 'inv3', room_id: 'r4', boarding_house_id: 'f1', contract_id: 'c3', room_name: 'P104', facility_name: 'Dãy trọ Minh Anh', tenant_name: 'Lê Văn Cường', tenant_phone: '0923456789', month: curM, year: curY, room_fee: 2500000, total_amount: 2990000, paid_amount: 1000000, status: 'partial', elec_old: 600, elec_new: 680, water_old: 20, water_new: 26, payment_code: 'TROP104', payment_channel: paymentChannel, items: makeItems(280000, 90000) },
    { id: 'inv4', room_id: 'r6', boarding_house_id: 'f2', contract_id: 'c4', room_name: 'P201', facility_name: 'Nhà trọ Bình Minh', tenant_name: 'Phạm Thị Dung', tenant_phone: '0945678901', month: curM, year: curY, room_fee: 4000000, total_amount: 4660000, paid_amount: 0, status: 'sent', elec_old: 2000, elec_new: 2120, water_old: 60, water_new: 68, payment_code: 'TROP201', payment_channel: paymentChannel, items: makeItems(420000, 120000) },
    { id: 'inv7', room_id: 'r9', boarding_house_id: 'f3', contract_id: 'c6', room_name: 'P301', facility_name: 'Khu trọ Hạnh Phúc', tenant_name: 'Ngô Quốc Bảo', tenant_phone: '0961234567', month: curM, year: curY, room_fee: 3800000, total_amount: 4275000, paid_amount: 4275000, status: 'paid', elec_old: 910, elec_new: 990, water_old: 30, water_new: 35, payment_code: 'TROP301', payment_channel: paymentChannel, items: makeItems(280000, 75000) },
    { id: 'inv8', room_id: 'r10', boarding_house_id: 'f3', contract_id: 'c7', room_name: 'P302', facility_name: 'Khu trọ Hạnh Phúc', tenant_name: 'Hoàng Thị Lan', tenant_phone: '0972345678', month: curM, year: curY, room_fee: 3600000, total_amount: 4090000, paid_amount: 0, status: 'sent', elec_old: 500, elec_new: 580, water_old: 18, water_new: 24, payment_code: 'TROP302', payment_channel: paymentChannel, items: makeItems(280000, 90000) },
    { id: 'inv5', room_id: 'r2', boarding_house_id: 'f1', contract_id: 'c2', room_name: 'P102', facility_name: 'Dãy trọ Minh Anh', tenant_name: 'Trần Thị Bình', tenant_phone: '0912345678', month: prev1.month, year: prev1.year, room_fee: 2800000, total_amount: 3020000, paid_amount: 0, status: 'overdue', elec_old: 750, elec_new: 800, water_old: 26, water_new: 30, payment_code: 'TROP102P', payment_channel: paymentChannel, items: makeItems(175000, 45000, 0, 0) },
    { id: 'inv6', room_id: 'r1', boarding_house_id: 'f1', contract_id: 'c1', room_name: 'P101', facility_name: 'Dãy trọ Minh Anh', tenant_name: 'Nguyễn Văn An', tenant_phone: '0901234567', month: prev1.month, year: prev1.year, room_fee: 3500000, total_amount: 3920000, paid_amount: 3920000, status: 'paid', elec_old: 1120, elec_new: 1200, water_old: 39, water_new: 45, payment_code: 'TROP101P', payment_channel: paymentChannel, items: makeItems(280000, 90000, 30000, 20000) },
  ];

  const wallets = [
    { id: 'w2', name: 'Quỹ nhà trọ', type: 'rental', balance: 45800000 },
    { id: 'w1', name: 'Ví cá nhân', type: 'personal', balance: 12500000 },
    { id: 'w3', name: 'Vốn nhập hàng', type: 'trading', balance: 8000000 },
  ];

  const services = [
    { id: 's1', name: 'Tiền điện', type: 'metered', unit_price: 3500, unit: 'kWh', active: true, status: 'active' },
    { id: 's2', name: 'Tiền nước', type: 'metered', unit_price: 15000, unit: 'm³', active: true, status: 'active' },
    { id: 's3', name: 'Wifi / Internet', type: 'fixed', unit_price: 100000, unit: 'tháng', active: true, status: 'active' },
    { id: 's4', name: 'Tiền rác', type: 'per_room', unit_price: 20000, unit: 'phòng', active: true, status: 'active' },
  ];

  const categories = [
    { id: 'cat1', name: 'Tiền phòng', icon: '🏠', color: '#2563EB', type: 'income', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat2', name: 'Tiền điện', icon: '⚡', color: '#F59E0B', type: 'income', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat3', name: 'Tiền nước', icon: '💧', color: '#06B6D4', type: 'income', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat4', name: 'Wifi', icon: '📶', color: '#6366F1', type: 'income', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat5', name: 'Sửa chữa', icon: '🔧', color: '#EF4444', type: 'expense', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat6', name: 'Vật tư', icon: '📦', color: '#64748B', type: 'expense', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat7', name: 'Điện đầu nguồn', icon: '⚡', color: '#F59E0B', type: 'expense', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat8', name: 'Nước đầu nguồn', icon: '💧', color: '#06B6D4', type: 'expense', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat9', name: 'Wifi / Internet', icon: '📶', color: '#6366F1', type: 'expense', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat10', name: 'Rác / Vệ sinh', icon: '🗑️', color: '#10B981', type: 'expense', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
    { id: 'cat11', name: 'Chi phí khác (Công an...)', icon: '🛡️', color: '#EC4899', type: 'expense', wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ' },
  ];

  const transactions: any[] = [];
  let txSeq = 1;
  for (let delta = -5; delta <= -1; delta += 1) {
    const p = shiftMonth(curY, curM, delta);
    const scale = 0.88 + (delta + 5) * 0.03;
    transactions.push(
      { id: `tx${txSeq++}`, type: 'income', amount: Math.round(16800000 * scale), description: `Thu tiền phòng kỳ T${p.month}/${p.year}`, date: iso(p.year, p.month, 6), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat1', category_name: 'Tiền phòng' },
      { id: `tx${txSeq++}`, type: 'income', amount: Math.round(1850000 * scale), description: `Thu tiền điện kỳ T${p.month}/${p.year}`, date: iso(p.year, p.month, 6), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat2', category_name: 'Tiền điện' },
      { id: `tx${txSeq++}`, type: 'income', amount: Math.round(490000 * scale), description: `Thu tiền nước kỳ T${p.month}/${p.year}`, date: iso(p.year, p.month, 6), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat3', category_name: 'Tiền nước' },
      { id: `tx${txSeq++}`, type: 'expense', amount: Math.round(1380000 * scale), description: `Tiền điện EVN tháng ${p.month}/${p.year}`, date: iso(p.year, p.month, 10), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat7', category_name: 'Điện đầu nguồn', metadata: { utility: 'electricity', month: p.month, year: p.year, usage: Math.round(410 * scale), facilityId: 'f1' } },
      { id: `tx${txSeq++}`, type: 'expense', amount: Math.round(390000 * scale), description: `Tiền nước SAWACO tháng ${p.month}/${p.year}`, date: iso(p.year, p.month, 11), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat8', category_name: 'Nước đầu nguồn', metadata: { utility: 'water', month: p.month, year: p.year, usage: Math.round(31 * scale), facilityId: 'f1' } },
      { id: `tx${txSeq++}`, type: 'expense', amount: 870000, description: `Chi phí cố định tháng ${p.month}/${p.year} (Wifi, Rác, Công an)`, date: iso(p.year, p.month, 12), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat11', category_name: 'Chi phí khác (Công an...)' },
    );
  }

  transactions.push(
    { id: 'tx_cur_p101', type: 'income', amount: 3990000, description: `Thu tiền phòng P101 kỳ T${curM}/${curY} · SePay tự đối soát`, date: iso(curY, curM, 5), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat1', category_name: 'Tiền phòng', contract_id: 'c1', invoice_id: 'inv1', source: 'sepay' },
    { id: 'tx_cur_p301', type: 'income', amount: 4275000, description: `Thu tiền phòng P301 kỳ T${curM}/${curY} · SePay tự đối soát`, date: iso(curY, curM, 5), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat1', category_name: 'Tiền phòng', contract_id: 'c6', invoice_id: 'inv7', source: 'sepay' },
    { id: 'tx_cur_p104', type: 'income', amount: 1000000, description: `Thu tiền phòng P104 kỳ T${curM}/${curY} · Thu 1 phần`, date: iso(curY, curM, 6), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat1', category_name: 'Tiền phòng', contract_id: 'c3', invoice_id: 'inv3' },
    { id: 'tx_cur_dep_p103', type: 'income', amount: 500000, description: 'Thu tiền cọc giữ chỗ phòng P103 · Đỗ Thị Em (TCDEP3A8F19C2B4)', date: iso(curY, curM, 8), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat_deposit', category_name: 'Tiền đặt cọc', source: 'sepay', is_deposit: true, metadata: { kind: 'deposit', depositId: 'd1', roomId: 'r3' } },
    { id: 'tx_cur_elec', type: 'expense', amount: 1450000, description: `Tiền điện EVN tháng ${curM}/${curY}`, date: iso(curY, curM, 10), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat7', category_name: 'Điện đầu nguồn', metadata: { utility: 'electricity', month: curM, year: curY, usage: 445, facilityId: 'f1' } },
    { id: 'tx_cur_water', type: 'expense', amount: 410000, description: `Tiền nước SAWACO tháng ${curM}/${curY}`, date: iso(curY, curM, 11), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat8', category_name: 'Nước đầu nguồn', metadata: { utility: 'water', month: curM, year: curY, usage: 34, facilityId: 'f1' } },
    { id: 'tx_cur_repair', type: 'expense', amount: 450000, description: 'Thay khóa cửa & vệ sinh máy lạnh P203', date: iso(curY, curM, 12), wallet_id: 'w2', wallet_name: 'Quỹ nhà trọ', category_id: 'cat5', category_name: 'Sửa chữa' },
  );
  transactions.reverse();

  const curPeriodKey = `${curY}-${String(curM).padStart(2, '0')}`;
  const prevPeriodKey = `${prev1.year}-${String(prev1.month).padStart(2, '0')}`;

  const settings = [
    { key: 'bank_name_1', value: 'MB', type: 'string', category: 'payment' },
    { key: 'bank_account_1', value: '999988887777', type: 'string', category: 'payment' },
    { key: 'bank_owner_1', value: 'CHU TRO DEMO', type: 'string', category: 'payment' },
    { key: 'bank_qr_static_url', value: '', type: 'string', category: 'payment' },
    { key: 'invoice_due_day', value: 5, type: 'number', category: 'overdue' },
    { key: 'sepay_payment_prefix', value: 'TCINV', type: 'string', category: 'sepay' },
    { key: 'monthly_cost_reminder_enabled', value: true, type: 'boolean', category: 'monthly_costs' },
    { key: 'monthly_cost_reminder_day', value: 5, type: 'number', category: 'monthly_costs' },
    { key: 'monthly_cost_lock_enabled', value: false, type: 'boolean', category: 'monthly_costs' },
    { key: 'monthly_cost_ping_sound', value: false, type: 'boolean', category: 'monthly_costs' },
    { key: 'monthly_cost_completed_periods', value: JSON.stringify([prevPeriodKey, curPeriodKey]), type: 'string', category: 'monthly_costs' },
    {
      key: 'monthly_cost_fixed_items',
      value: JSON.stringify([
        { id: 'fixed-wifi', name: 'Phí Internet / Wifi', kind: 'wifi', amount: 350000, enabled: true },
        { id: 'fixed-trash', name: 'Phí Rác / Vệ sinh môi trường', kind: 'trash', amount: 120000, enabled: true },
        { id: 'fixed-police', name: 'Phí công an / tạm trú', kind: 'police', amount: 400000, enabled: true },
      ]),
      type: 'string',
      category: 'monthly_costs',
    },
  ];

  const paymentChannels = [
    {
      id: 'pc1',
      provider: 'sepay',
      displayName: 'VietQR MB Bank (Mặc định)',
      display_name: 'VietQR MB Bank (Mặc định)',
      bankId: 'MB',
      bank_id: 'MB',
      bankName: 'MB Bank',
      bank_name: 'MB Bank',
      accountNo: '999988887777',
      account_no: '999988887777',
      accountName: 'CHU TRO DEMO',
      account_name: 'CHU TRO DEMO',
      walletId: 'w2',
      wallet_id: 'w2',
      autoReconcileEnabled: true,
      auto_reconcile_enabled: true,
      isDefault: true,
      is_default: true,
      enabled: true,
    },
  ];

  const nowIso = now.toISOString();
  const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  const oneDayAgo = new Date(now.getTime() - 26 * 60 * 60 * 1000).toISOString();

  const notifications = [
    {
      id: 'notif-1',
      eventType: 'sepay_invoice_paid',
      event_type: 'sepay_invoice_paid',
      title: 'SePay đã đối soát hóa đơn P301',
      body: 'Khách Ngô Quốc Bảo vừa chuyển 4.275.000\u00A0₫ thanh toán đủ kỳ hiện tại.',
      createdAt: twoHoursAgo,
      created_at: twoHoursAgo,
      readAt: null,
      read_at: null,
      payload: { invoiceId: 'inv7', roomId: 'r9', facilityId: 'f3' },
    },
    {
      id: 'notif-2',
      eventType: 'sepay_deposit_paid',
      event_type: 'sepay_deposit_paid',
      title: 'Đã nhận cọc giữ chỗ P103',
      body: 'Đỗ Thị Em đã chuyển 500.000\u00A0₫ qua VietQR giữ chỗ phòng P103 (mã TCDEP3A8F19C2B4).',
      createdAt: oneDayAgo,
      created_at: oneDayAgo,
      readAt: null,
      read_at: null,
      payload: { depositId: 'd1', roomId: 'r3', facilityId: 'f1' },
    },
    {
      id: 'notif-3',
      eventType: 'invoice_overdue',
      event_type: 'invoice_overdue',
      title: 'Phòng P102 có hóa đơn quá hạn',
      body: `Hóa đơn kỳ T${prev1.month}/${prev1.year} của Trần Thị Bình còn nợ 3.020.000\u00A0₫.`,
      createdAt: iso(curY, curM, 6) + 'T08:00:00.000Z',
      created_at: iso(curY, curM, 6) + 'T08:00:00.000Z',
      readAt: nowIso,
      read_at: nowIso,
      payload: { invoiceId: 'inv5', roomId: 'r2', facilityId: 'f1' },
    },
  ];

  const sepayEvents = [
    {
      id: 'se-1',
      status: 'paid',
      payment_code: 'TROP301',
      sepay_transaction_id: 'SP20261216001',
      transfer_amount: 4275000,
      amount: 4275000,
      transferAmount: 4275000,
      content: 'TROP301 thanh toan tien phong',
      description: 'TROP301 thanh toan tien phong',
      bankCode: 'MB',
      gateway: 'MBBank',
      matchedType: 'invoice',
      matchedId: 'inv7',
      createdAt: twoHoursAgo,
      created_at: twoHoursAgo,
    },
    {
      id: 'se-2',
      status: 'paid',
      payment_code: 'TCDEP3A8F19C2B4',
      sepay_transaction_id: 'SP20261215002',
      transfer_amount: 500000,
      amount: 500000,
      transferAmount: 500000,
      content: 'TCDEP3A8F19C2B4 coc phong P103',
      description: 'TCDEP3A8F19C2B4 coc phong P103',
      bankCode: 'MB',
      gateway: 'MBBank',
      matchedType: 'deposit',
      matchedId: 'd1',
      createdAt: oneDayAgo,
      created_at: oneDayAgo,
    },
  ];

  const tradingItems = [
    {
      id: 'tr-1',
      wallet_id: 'w3',
      name: 'Bình nước lọc 20L (Lô 10 bình)',
      import_price: 250000,
      sell_price: null,
      import_date: iso(curY, curM, 5),
      sell_date: null,
      quantity: 10,
      status: 'available',
      note: 'Bán cho khách thuê trong dãy trọ',
    },
    {
      id: 'tr-2',
      wallet_id: 'w3',
      name: 'Ổ khóa vân tay mini (Bộ 2 cái)',
      import_price: 900000,
      sell_price: 1250000,
      import_date: iso(prev1.year, prev1.month, 12),
      sell_date: iso(curY, curM, 3),
      quantity: 2,
      status: 'sold',
      note: 'Đã lắp cho khách P101 & P301',
    },
  ];

  const feedbacks = [
    {
      id: 'fb-demo-1',
      title: 'Góp ý thêm mẫu tin nhắn Zalo nhắc điện nước',
      description: 'Mong app cho phép lưu sẵn nhiều mẫu tin nhắn nhắc điện nước theo từng dãy trọ.',
      type: 'suggestion',
      category: 'function',
      priority: 'medium',
      status: 'open',
      created_at: oneDayAgo,
      updated_at: twoHoursAgo,
    },
  ];

  const feedbackComments: Record<string, any[]> = {
    'fb-demo-1': [
      {
        id: 'fbc-1',
        feedback_id: 'fb-demo-1',
        role: 'admin',
        sender_role: 'ADMIN',
        senderName: 'Hỗ trợ TrọCare',
        sender_name: 'Hỗ trợ TrọCare',
        message: 'Cảm ơn bạn đã góp ý! Hiện bạn đã có thể tùy chỉnh mẫu tin nhắn trong mục Kết nối Zalo.',
        createdAt: twoHoursAgo,
        created_at: twoHoursAgo,
      },
    ],
  };

  const auditLogs = [
    {
      id: 'al-1',
      actor: 'Hệ thống SePay',
      action: 'INVOICE_PAID',
      resourceType: 'invoice',
      resourceId: 'inv7',
      details: 'Tự đối soát hóa đơn P301 (+4.275.000 ₫)',
      createdAt: twoHoursAgo,
      created_at: twoHoursAgo,
    },
    {
      id: 'al-2',
      actor: 'Chủ trọ Demo',
      action: 'DEPOSIT_CREATE',
      resourceType: 'deposit',
      resourceId: 'd1',
      details: 'Ghi nhận cọc giữ chỗ 500.000 ₫ phòng P103',
      createdAt: oneDayAgo,
      created_at: oneDayAgo,
    },
    {
      id: 'al-3',
      actor: 'Chủ trọ Demo',
      action: 'CONTRACT_UPDATE',
      resourceType: 'contract',
      resourceId: 'c4',
      details: 'Cập nhật 2 người ở cùng cho hợp đồng phòng P201',
      createdAt: iso(curY, curM, 4) + 'T10:15:00.000Z',
      created_at: iso(curY, curM, 4) + 'T10:15:00.000Z',
    },
  ];

  return {
    profile: {
      full_name: 'Chủ trọ Demo',
      fullName: 'Chủ trọ Demo',
      email: 'demo@trocare.local',
      phone: '0909888777',
      province_code: '79',
      provinceCode: '79',
      province_name: 'TP. Hồ Chí Minh',
      provinceName: 'TP. Hồ Chí Minh',
      district_code: '774',
      districtCode: '774',
      district_name: 'Quận 5',
      districtName: 'Quận 5',
      address: '12 Nguyễn Văn Cừ, Quận 5, TP. Hồ Chí Minh',
      addressLine: '12 Nguyễn Văn Cừ, Phường 4',
      is_profile_completed: true,
      isProfileCompleted: true,
    },
    facilities,
    blocks,
    rooms,
    tenants,
    contracts,
    deposits,
    invoices,
    transactions,
    wallets,
    services,
    servicePriceHistory: {
      s1: [
        { id: 'sph-1', service_id: 's1', unit_price: 3500, effective_date: iso(curY, 1, 1), note: 'Áp dụng biểu giá EVN mới' },
      ],
    },
    categories,
    settings,
    paymentChannels,
    bankConfig: {
      bank_id: 'MB',
      bankId: 'MB',
      bank_name: 'MB Bank',
      account_no: '999988887777',
      accountNo: '999988887777',
      account_name: 'CHU TRO DEMO',
      accountName: 'CHU TRO DEMO',
      qr_uri: null,
      staticQrUrl: null,
    },
    notifications,
    notificationPrefs: {
      notificationsEnabled: true,
      pushEnabled: true,
      inAppEnabled: true,
      paymentReceivedEnabled: true,
      paymentSentEnabled: true,
      paymentReminderEnabled: true,
    },
    sepayEvents,
    tradingItems,
    feedbacks,
    feedbackComments,
    auditLogs,
    roomServices: {
      r1: makeRoomServicesFor('r1'),
      r2: makeRoomServicesFor('r2'),
      r4: makeRoomServicesFor('r4'),
      r6: makeRoomServicesFor('r6'),
      r9: makeRoomServicesFor('r9'),
      r10: makeRoomServicesFor('r10'),
    },
    roomAdjustments: {},
    zaloLogs: {
      inv1: [
        {
          id: 'zl_seed_1',
          status: 'sent',
          sent_at: iso(curY, curM, 5) + 'T09:15:00.000Z',
          message_type: 'invoice',
          recipient_phone: '0901234567',
        },
      ],
    },
    zcaConnected: false,
  };
}

let state: DemoState = createInitialDemoState();

export function resetDemoState(): void {
  state = createInitialDemoState();
}

// ─── Derived View Helpers ───
function enrichFacility(f: any) {
  const fRooms = state.rooms.filter((r) => String(r.boarding_house_id) === String(f.id));
  const occupied = fRooms.filter((r) => ['occupied', 'occupied_soon'].includes(String(r.status || '').toLowerCase())).length;
  const reserved = fRooms.filter((r) => String(r.status || '').toLowerCase() === 'reserved').length;
  const maintenance = fRooms.filter((r) => String(r.status || '').toLowerCase() === 'maintenance').length;
  const vacant = fRooms.length - occupied - reserved - maintenance;
  return {
    ...f,
    room_count: fRooms.length,
    roomCount: fRooms.length,
    occupied_count: occupied,
    occupiedCount: occupied,
    vacant_count: Math.max(0, vacant),
    vacantCount: Math.max(0, vacant),
    reserved_count: reserved,
    reservedCount: reserved,
    maintenance_count: maintenance,
    maintenanceCount: maintenance,
  };
}

function enrichInvoice(inv: any) {
  if (!inv) return null;
  const remaining = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
  let mergeCandidate = null;
  if (remaining > 0 && !inv.mergedInto && !inv.carried_forward_amount) {
    const newer = state.invoices.find(
      (other) =>
        other.id !== inv.id &&
        other.room_id === inv.room_id &&
        Number(other.paid_amount || 0) < Number(other.total_amount || 0) &&
        !other.mergedInto &&
        (other.year > inv.year || (other.year === inv.year && other.month > inv.month)),
    );
    if (newer) {
      mergeCandidate = { id: newer.id, month: newer.month, year: newer.year };
    }
  }
  return { ...inv, mergeCandidate };
}

function collectInvoicePaymentInState(
  inv: any,
  opts: { amount?: number; walletId?: string; date?: string; method?: string; note?: string },
) {
  const remaining = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
  const payAmount = Math.max(0, Number(opts.amount || remaining));
  if (payAmount <= 0) return inv;

  inv.paid_amount = Math.min(Number(inv.total_amount || 0), Number(inv.paid_amount || 0) + payAmount);
  inv.status = inv.paid_amount >= Number(inv.total_amount || 0) ? 'paid' : 'partial';

  const wallet = state.wallets.find((w) => w.id === opts.walletId) || state.wallets[0];
  if (wallet) {
    wallet.balance = Number(wallet.balance || 0) + payAmount;
  }

  const tx = {
    id: `tx_pay_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    type: 'income',
    amount: payAmount,
    description: `Thu tiền phòng ${inv.room_name} kỳ T${inv.month}/${inv.year}${opts.method ? ` · ${opts.method}` : ''}${opts.note ? ` (${opts.note})` : ''}`,
    date: opts.date || new Date().toISOString().slice(0, 10),
    wallet_id: wallet?.id || 'w2',
    wallet_name: wallet?.name || 'Quỹ nhà trọ',
    category_id: 'cat1',
    category_name: 'Tiền phòng',
    invoice_id: inv.id,
    contract_id: inv.contract_id,
    source: 'manual',
  };
  state.transactions = [tx, ...state.transactions];
  return inv;
}

function attachDepositPayment(dep: any) {
  const closed = ['cancelled', 'forfeited', 'transferred', 'refunded'].includes(String(dep.status || ''));
  const qrPayable = closed ? 0 : Math.max(0, Number(dep.amount || 0) - Number(dep.paid_amount || 0));
  const targetAmount = Number(dep.target_amount || dep.amount || 0);
  const paidAmount = Number(dep.paid_amount || 0);
  const code = dep.payment_code || 'TCDEP3A8F19C2B4';
  const account = {
    bankId: state.bankConfig.bank_id || 'MB',
    accountNo: state.bankConfig.account_no || '999988887777',
    accountName: state.bankConfig.account_name || 'CHU TRO DEMO',
    provider: 'sepay',
    staticQrUrl: null,
  };
  return {
    ...dep,
    qr_payable_amount: qrPayable,
    remaining_to_target: Math.max(0, targetAmount - paidAmount),
    is_fully_funded: paidAmount >= targetAmount && targetAmount > 0,
    payment: {
      account,
      amount: qrPayable,
      content: code,
      qrUrl:
        qrPayable > 0
          ? `https://img.vietqr.io/image/${account.bankId}-${account.accountNo}-compact2.png?amount=${qrPayable}&addInfo=${encodeURIComponent(code)}&accountName=${encodeURIComponent(account.accountName)}`
          : null,
    },
    payment_channel: account,
    transactions:
      dep.transactions ||
      (paidAmount > 0
        ? [
            {
              id: `tx_dep_${dep.id}`,
              amount: paidAmount,
              date: dep.deposit_date,
              description: 'Thu tiền cọc giữ chỗ · SePay Demo',
              wallet_name: 'Quỹ nhà trọ',
            },
          ]
        : []),
  };
}

function buildDashboardSummary(search: URLSearchParams) {
  const now = new Date();
  const month = Number(search.get('month')) || now.getMonth() + 1;
  const year = Number(search.get('year')) || now.getFullYear();
  const facilityId = search.get('facilityId');

  const rooms = facilityId ? state.rooms.filter((r) => r.boarding_house_id === facilityId) : state.rooms;
  const roomIds = new Set(rooms.map((r) => r.id));
  const periodInvoices = state.invoices.filter((i) => roomIds.has(i.room_id) && i.month === month && i.year === year);
  const activeInvoices = periodInvoices.length > 0 ? periodInvoices : state.invoices.filter((i) => roomIds.has(i.room_id));

  const billed = activeInvoices.reduce((s, i) => s + Number(i.total_amount || 0), 0);
  const collected = activeInvoices.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
  const receivable = Math.max(0, billed - collected);
  const unpaidInvoices = state.invoices.filter((i) => roomIds.has(i.room_id) && Number(i.paid_amount || 0) < Number(i.total_amount || 0) && !i.mergedInto);
  const overdueInvoices = unpaidInvoices.filter((i) => i.status === 'overdue' || i.year < year || (i.year === year && i.month < month));
  const overdue = overdueInvoices.reduce((s, i) => s + Math.max(0, Number(i.total_amount || 0) - Number(i.paid_amount || 0)), 0);

  const monthTxs = state.transactions.filter((t) => {
    const d = new Date(t.date);
    return d.getMonth() + 1 === month && d.getFullYear() === year;
  });
  const expense = monthTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
  const profit = collected - expense;

  const occupied = rooms.filter((r) => r.status === 'occupied').length;
  const maintenance = rooms.filter((r) => r.status === 'maintenance').length;
  const reserved = rooms.filter((r) => r.status === 'reserved').length;
  const vacant = rooms.filter((r) => r.status === 'vacant').length;
  const expiringContracts = state.contracts.filter((c) => {
    if (!roomIds.has(c.room_id) || !c.end_date) return false;
    const days = Math.ceil((new Date(c.end_date).getTime() - Date.now()) / 86400000);
    return days >= 0 && days <= 30;
  }).length;

  return {
    period: { month, year },
    facilities: state.facilities.map((f) => ({ id: f.id, name: f.name })),
    scope: { facilityId: facilityId || null },
    totals: {
      billed,
      collected,
      receivable,
      overdue,
      notDue: Math.max(0, receivable - overdue),
      expense,
      overdueCount: overdueInvoices.length,
      averageOverdueDays: overdueInvoices.length > 0 ? 11 : 0,
      profit,
      margin: collected > 0 ? profit / collected : 0,
      netCashflow: profit,
      collectionRate: billed > 0 ? collected / billed : 0,
    },
    occupancy: {
      total: rooms.length,
      occupied,
      vacant,
      reserved,
      maintenance,
      expiringContracts,
    },
    facilitiesPerformance: state.facilities.map((f) => {
      const fRooms = state.rooms.filter((r) => r.boarding_house_id === f.id);
      const fRoomIds = new Set(fRooms.map((r) => r.id));
      const fInvoices = activeInvoices.filter((i) => fRoomIds.has(i.room_id));
      const fBilled = fInvoices.reduce((s, i) => s + Number(i.total_amount || 0), 0);
      const fCollected = fInvoices.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
      const fOccupied = fRooms.filter((r) => r.status === 'occupied').length;
      return {
        id: f.id,
        name: f.name,
        occupancyRate: fRooms.length > 0 ? fOccupied / fRooms.length : 0,
        collectedRate: fBilled > 0 ? fCollected / fBilled : 0,
        overdue: Math.max(0, fBilled - fCollected),
        receivable: Math.max(0, fBilled - fCollected),
        billed: fBilled,
        collected: fCollected,
        roomCount: fRooms.length,
        occupied: fOccupied,
      };
    }),
    expenseComposition: (() => {
      const grouped = new Map<string, number>();
      monthTxs
        .filter((t) => t.type === 'expense')
        .forEach((t) => {
          const name = t.category_name || 'Chi phí khác';
          grouped.set(name, (grouped.get(name) || 0) + Number(t.amount || 0));
        });
      const rows = Array.from(grouped.entries()).map(([name, amount]) => ({ name, amount }));
      return rows.length > 0 ? rows : [{ name: 'Điện nước đầu nguồn', amount: expense }];
    })(),
  };
}

function buildCashflowSummary(search: URLSearchParams) {
  const monthsCount = Math.min(18, Math.max(1, Number(search.get('months')) || 6));
  const now = new Date();
  const endMonth = Number(search.get('endMonth')) || now.getMonth() + 1;
  const endYear = Number(search.get('endYear')) || now.getFullYear();
  const result = [];
  for (let i = monthsCount - 1; i >= 0; i -= 1) {
    const p = shiftMonth(endYear, endMonth, -i);
    const nonDeposit = state.transactions.filter(
      (t) =>
        !t.is_deposit &&
        t.metadata?.kind !== 'deposit' &&
        t.category_id !== 'cat_deposit' &&
        new Date(t.date).getMonth() + 1 === p.month &&
        new Date(t.date).getFullYear() === p.year,
    );
    const income = nonDeposit
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const expense = nonDeposit
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    result.push({ month: p.month, year: p.year, income, expense, profit: income - expense });
  }
  return { months: result };
}

function buildUtilitiesPayload(search: URLSearchParams) {
  const now = new Date();
  const year = Number(search.get('year')) || now.getFullYear();
  const facilityId = search.get('facilityId') || null;
  const utilityTxs = state.transactions
    .filter((t) => t.type === 'expense' && (t.metadata?.utility === 'electricity' || t.metadata?.utility === 'water'))
    .filter((t) => Number(t.metadata?.year || new Date(t.date).getFullYear()) === year)
    .filter((t) => !facilityId || !t.metadata?.facilityId || t.metadata.facilityId === facilityId);

  const monthMap = new Map<number, any>();
  for (const t of utilityTxs) {
    const m = Number(t.metadata?.month || new Date(t.date).getMonth() + 1);
    if (!monthMap.has(m)) {
      monthMap.set(m, {
        month: m,
        electricity: { revenue: 1722000, usage: 492, invoices: 6, expense: 0, expenseUsage: 0, profit: 0 },
        water: { revenue: 480000, usage: 32, invoices: 6, expense: 0, expenseUsage: 0, profit: 0 },
        profit: 0,
      });
    }
    const row = monthMap.get(m);
    const bucket = t.metadata.utility === 'electricity' ? row.electricity : row.water;
    bucket.expense += Number(t.amount || 0);
    bucket.expenseUsage += Number(t.metadata?.usage || 0);
    bucket.profit = bucket.revenue - bucket.expense;
    row.profit = row.electricity.profit + row.water.profit;
  }

  const months = Array.from(monthMap.values()).sort((a, b) => b.month - a.month);
  const sumBucket = (kind: 'electricity' | 'water') =>
    months.reduce(
      (acc, r) => ({
        revenue: acc.revenue + r[kind].revenue,
        usage: acc.usage + r[kind].usage,
        invoices: acc.invoices + r[kind].invoices,
        expense: acc.expense + r[kind].expense,
        expenseUsage: acc.expenseUsage + r[kind].expenseUsage,
        profit: acc.profit + r[kind].profit,
      }),
      { revenue: 0, usage: 0, invoices: 0, expense: 0, expenseUsage: 0, profit: 0 },
    );

  const electricity = sumBucket('electricity');
  const water = sumBucket('water');
  return {
    data: {
      year,
      facilityId,
      months,
      totals: { electricity, water, profit: electricity.profit + water.profit },
      bills: utilityTxs.map((t) => ({
        id: t.id,
        utility: t.metadata.utility,
        month: Number(t.metadata.month || new Date(t.date).getMonth() + 1),
        year: Number(t.metadata.year || year),
        amount: Number(t.amount || 0),
        usage: t.metadata.usage ?? null,
        date: t.date,
        description: t.description,
        walletId: t.wallet_id,
        walletName: t.wallet_name || 'Quỹ nhà trọ',
        facilityId: t.metadata.facilityId || null,
        source: 'recorded',
      })),
    },
  };
}

function buildInvoicePreviewDraft(inp: any) {
  const contract =
    state.contracts.find((c) => c.id === inp?.contractId) ||
    state.contracts.find((c) => c.room_id === inp?.roomId) ||
    state.contracts[0];
  const lastInv = state.invoices.find((i) => i.contract_id === contract?.id || i.room_id === contract?.room_id);
  const elecOld = Number(inp?.elecOld ?? lastInv?.elec_new ?? 1280);
  const elecNew = Number(inp?.elecNew ?? elecOld + 75);
  const waterOld = Number(inp?.waterOld ?? lastInv?.water_new ?? 51);
  const waterNew = Number(inp?.waterNew ?? waterOld + 6);
  const elecUsage = Math.max(0, elecNew - elecOld);
  const waterUsage = Math.max(0, waterNew - waterOld);
  const excluded = new Set<string>(Array.isArray(inp?.excludeServiceIds) ? inp.excludeServiceIds : []);
  const skipRent = Boolean(inp?.skipRent);
  const rentAmount = skipRent ? 0 : Number(contract?.rent_amount || 3500000);

  const lines: any[] = [
    { key: 'svc-s1', kind: 'electricity', serviceId: 's1', name: 'Tiền điện', detail: `${elecUsage} kWh × 3.500 ₫`, amount: excluded.has('s1') ? 0 : elecUsage * 3500, fullAmount: elecUsage * 3500, skipped: excluded.has('s1'), metered: true, unitPrice: 3500, quantity: elecUsage, startReading: elecOld, endReading: elecNew, usageValue: elecUsage, unit: 'kWh' },
    { key: 'svc-s2', kind: 'water', serviceId: 's2', name: 'Tiền nước', detail: `${waterUsage} m³ × 15.000 ₫`, amount: excluded.has('s2') ? 0 : waterUsage * 15000, fullAmount: waterUsage * 15000, skipped: excluded.has('s2'), metered: true, unitPrice: 15000, quantity: waterUsage, startReading: waterOld, endReading: waterNew, usageValue: waterUsage, unit: 'm³' },
    { key: 'svc-s3', kind: 'service', serviceId: 's3', name: 'Wifi / Internet', detail: 'Cố định hàng tháng', amount: excluded.has('s3') ? 0 : 100000, fullAmount: 100000, skipped: excluded.has('s3'), metered: false, unitPrice: 100000, quantity: 1, unit: 'tháng' },
    { key: 'svc-s4', kind: 'service', serviceId: 's4', name: 'Tiền rác', detail: 'Theo phòng', amount: excluded.has('s4') ? 0 : 20000, fullAmount: 20000, skipped: excluded.has('s4'), metered: false, unitPrice: 20000, quantity: 1, unit: 'phòng' },
  ];
  const extras = Array.isArray(inp?.extraItems) ? inp.extraItems : [];
  extras.forEach((ex: any, idx: number) => {
    const amt = Number(ex?.amount || 0);
    lines.push({ key: `extra-${idx}`, kind: 'extra', serviceId: null, name: ex?.name || 'Phí phát sinh', detail: ex?.detail || '', amount: amt, fullAmount: amt, skipped: false, metered: false, unitPrice: amt, quantity: 1 });
  });
  const serviceTotal = lines.reduce((sum, l) => sum + (l.skipped ? 0 : l.amount), 0);
  const total = rentAmount + serviceTotal;
  return {
    month: Number(inp?.month) || new Date().getMonth() + 1,
    year: Number(inp?.year) || new Date().getFullYear(),
    rent: { monthly: Number(contract?.rent_amount || 3500000), fullAmount: Number(contract?.rent_amount || 3500000), amount: rentAmount, skipped: skipRent, proration: null },
    lines,
    serviceTotal,
    chargesTotal: total,
    previousDebt: 0,
    previousCredit: 0,
    creditLeftover: 0,
    total,
    mergeSources: [],
    mergeApplied: false,
    readings: { elecOld, elecNew, waterOld, waterNew },
    electricity: { configured: true, metered: true },
    water: { configured: true, metered: true },
  };
}

function createSingleDemoInvoice(body: any) {
  const contract =
    state.contracts.find((c) => c.id === body?.contractId) ||
    state.contracts.find((c) => c.room_id === body?.roomId) ||
    state.contracts[0];
  const draft = buildInvoicePreviewDraft(body);
  const created = {
    id: `inv_demo_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    room_id: contract?.room_id || body?.roomId || 'r1',
    boarding_house_id: contract?.boarding_house_id || 'f1',
    contract_id: contract?.id || body?.contractId || 'c1',
    room_name: contract?.room_name || 'P101',
    tenant_name: contract?.tenant_name || 'Khách thuê',
    tenant_phone: contract?.tenant_phone || '0901234567',
    month: draft.month,
    year: draft.year,
    room_fee: draft.rent.amount,
    total_amount: draft.total,
    paid_amount: 0,
    status: 'sent',
    elec_old: draft.readings.elecOld,
    elec_new: draft.readings.elecNew,
    water_old: draft.readings.waterOld,
    water_new: draft.readings.waterNew,
    payment_code: `TCINV${contract?.room_name || 'DEMO'}`,
    payment_channel: state.paymentChannels[0],
    items: draft.lines
      .filter((l: any) => !l.skipped)
      .map((l: any) => ({ id: l.key, name: l.name, detail: l.detail, amount: l.amount })),
  };
  state.invoices = [created, ...state.invoices];
  return created;
}

// ─── Main Demo Request Router ───
export async function handleMobileDemoRequest<T = any>(
  rawPath: string,
  method: string,
  body?: any,
): Promise<T> {
  const cleanUrl = rawPath.startsWith('http')
    ? rawPath
    : `http://demo.local${rawPath.startsWith('/') ? rawPath : `/${rawPath}`}`;
  const parsed = new URL(cleanUrl);
  const p = parsed.pathname;
  const search = parsed.searchParams;
  const m = method.toUpperCase();
  const isGet = m === 'GET';

  // Core auth / health / profile
  if (p === '/health') return { ok: true, demo: true } as T;
  if (p === '/auth/me') return { user: DEMO_USER, profile: state.profile } as T;
  if (p === '/auth/logout') return { ok: true } as T;
  if (p === '/owner/permissions') return { permissions: ALL_PERMISSIONS } as T;
  if (p === '/me/profile' || p === '/me/profile/complete') {
    if (!isGet && body) {
      state.profile = {
        ...state.profile,
        ...body,
        ...(body.fullName !== undefined ? { full_name: body.fullName } : {}),
        ...(body.provinceCode !== undefined ? { province_code: body.provinceCode } : {}),
        ...(body.provinceName !== undefined ? { province_name: body.provinceName } : {}),
        ...(body.districtCode !== undefined ? { district_code: body.districtCode } : {}),
        ...(body.districtName !== undefined ? { district_name: body.districtName } : {}),
      };
    }
    return { success: true, user: DEMO_USER, profile: state.profile } as T;
  }

  // Dashboard & Analytics
  if (p === '/owner/dashboard-init') {
    return {
      boardingHouses: state.facilities.map(enrichFacility),
      rooms: state.rooms.map((r) => ({ ...r })),
      wallets: state.wallets.map((w) => ({ ...w })),
      transactions: state.transactions.map((t) => ({ ...t })),
      invoices: state.invoices.map(enrichInvoice),
      deposits: state.deposits.map(attachDepositPayment),
      settings: Object.fromEntries(state.settings.map((s) => [s.key, s.value])),
    } as T;
  }
  if (p === '/owner/dashboard-summary') return buildDashboardSummary(search) as T;
  if (p === '/owner/cashflow-summary') return buildCashflowSummary(search) as T;
  if (p === '/owner/utilities') return buildUtilitiesPayload(search) as T;

  // Notifications
  if (p === '/owner/notifications') {
    const unreadCount = state.notifications.filter((n) => !n.readAt && !n.read_at).length;
    return { data: state.notifications, unreadCount } as T;
  }
  if (p === '/owner/notifications/read-all' && m === 'POST') {
    const nowIso = new Date().toISOString();
    state.notifications = state.notifications.map((n) => ({ ...n, readAt: n.readAt || nowIso, read_at: n.read_at || nowIso }));
    return { ok: true } as T;
  }
  if (p.startsWith('/owner/notifications/') && p.endsWith('/read') && m === 'POST') {
    const id = p.split('/')[3];
    const nowIso = new Date().toISOString();
    state.notifications = state.notifications.map((n) => (n.id === id ? { ...n, readAt: nowIso, read_at: nowIso } : n));
    return { ok: true } as T;
  }
  if (p === '/owner/notification-preferences') {
    if (m === 'PATCH' && body) {
      state.notificationPrefs = { ...state.notificationPrefs, ...body };
    }
    return { data: state.notificationPrefs } as T;
  }

  // Settings
  if (p === '/owner/settings') {
    if (m === 'POST' && Array.isArray(body?.settings)) {
      const map = new Map<string, any>(state.settings.map((s) => [s.key, s]));
      body.settings.forEach((item: any) => {
        if (item?.key) map.set(item.key, { ...(map.get(item.key) || {}), ...item });
      });
      state.settings = Array.from(map.values());
      return { ok: true, data: state.settings } as T;
    }
    return { data: state.settings } as T;
  }

  // Boarding Houses, Blocks & Rooms
  if (p === '/owner/boarding-houses') {
    if (m === 'POST') {
      const created = {
        id: `f_${Date.now()}`,
        name: body?.name || 'Cơ sở mới',
        address: body?.address || '',
        description: body?.description || '',
        status: 'ACTIVE',
      };
      state.facilities = [created, ...state.facilities];
      return { data: enrichFacility(created) } as T;
    }
    return { data: state.facilities.map(enrichFacility) } as T;
  }
  if (p.startsWith('/owner/boarding-houses/')) {
    const parts = p.split('/');
    const bhId = parts[3];
    if (parts[4] === 'blocks') {
      const blockId = parts[5];
      if (isGet) return { data: state.blocks.filter((b) => b.boarding_house_id === bhId) } as T;
      if (m === 'POST') {
        const created = { id: `b_${Date.now()}`, boarding_house_id: bhId, name: body?.name || 'Dãy mới' };
        state.blocks.push(created);
        return { data: created } as T;
      }
      if (m === 'PATCH' && blockId) {
        const blk = state.blocks.find((b) => b.id === blockId);
        if (blk && body?.name) blk.name = body.name;
        return { data: blk || { ok: true } } as T;
      }
      if (m === 'DELETE' && blockId) {
        state.blocks = state.blocks.filter((b) => b.id !== blockId);
        state.rooms.forEach((r) => {
          if (r.block_id === blockId) r.block_id = null;
        });
        return { ok: true } as T;
      }
    }
    if (parts[4] === 'rooms') {
      if (m === 'POST') {
        const created = {
          id: `r_${Date.now()}`,
          boarding_house_id: bhId,
          block_id: body?.blockId || body?.block_id || null,
          name: body?.name || 'Phòng mới',
          price: Number(body?.price || 3000000),
          rent_amount: Number(body?.price || 3000000),
          area: Number(body?.area || 20),
          max_people: Number(body?.maxPeople || body?.max_people || 2),
          num_people: 0,
          status: 'vacant',
          has_ac: Boolean(body?.hasAc ?? body?.has_ac),
          tenant_name: null,
          tenant_phone: null,
          contract_id: null,
        };
        state.rooms.push(created);
        return { data: created } as T;
      }
      return { data: state.rooms.filter((r) => r.boarding_house_id === bhId) } as T;
    }
    const found = state.facilities.find((f) => f.id === bhId);
    if (m === 'PATCH' && found && body) {
      Object.assign(found, body);
      return { data: enrichFacility(found) } as T;
    }
    if (m === 'DELETE') {
      state.facilities = state.facilities.filter((f) => f.id !== bhId);
      state.rooms = state.rooms.filter((r) => r.boarding_house_id !== bhId);
      return { ok: true } as T;
    }
    return { data: found ? enrichFacility(found) : null } as T;
  }

  const enrichRoomWithInvoices = (r: any) => {
    const roomInvoices = state.invoices
      .filter((inv) => String(inv.room_id) === String(r.id))
      .sort((a, b) => Number(b.year) * 12 + Number(b.month) - (Number(a.year) * 12 + Number(a.month)));
    const unpaidInvoices = roomInvoices.filter(
      (inv) => !['paid', 'merged_paid', 'carried_forward'].includes(String(inv.status || '').toLowerCase()),
    );
    const outstandingAmount = unpaidInvoices.reduce(
      (sum, inv) => sum + Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0)),
      0,
    );
    const targetInv =
      unpaidInvoices.length > 0
        ? unpaidInvoices[unpaidInvoices.length - 1]
        : roomInvoices[0] || null;
    return {
      ...r,
      outstanding_amount: outstandingAmount,
      unpaid_invoice_count: unpaidInvoices.length,
      latest_invoice_id: targetInv?.id || null,
      latest_invoice_label: targetInv
        ? unpaidInvoices.length > 1
          ? `Gồm ${unpaidInvoices.length} hóa đơn chưa thu · ưu tiên kỳ T${targetInv.month}/${targetInv.year}`
          : `Hóa đơn kỳ T${targetInv.month}/${targetInv.year}`
        : null,
      latest_invoice_total: targetInv ? Number(targetInv.total_amount || 0) : 0,
      latest_invoice_status: targetInv?.status || null,
    };
  };

  if (p === '/rental/rooms' || p === '/owner/rooms') {
    const bh = search.get('buildingId') || search.get('boardingHouseId') || search.get('facility_id') || search.get('facilityId');
    const list = bh ? state.rooms.filter((r) => r.boarding_house_id === bh) : state.rooms;
    return { data: list.map(enrichRoomWithInvoices) } as T;
  }
  if (p.startsWith('/rental/room-services/') && m === 'PATCH') {
    const rsId = p.split('/')[3];
    for (const roomId of Object.keys(state.roomServices)) {
      const target = state.roomServices[roomId].find((x) => x.id === rsId);
      if (target) {
        Object.assign(target, body);
        return { data: target } as T;
      }
    }
    return { ok: true } as T;
  }
  if (p.startsWith('/rental/room-adjustments/') && m === 'DELETE') {
    const adjId = p.split('/')[3];
    for (const roomId of Object.keys(state.roomAdjustments)) {
      state.roomAdjustments[roomId] = state.roomAdjustments[roomId].filter((a) => a.id !== adjId);
    }
    return { ok: true } as T;
  }
  if (p.startsWith('/rental/rooms/')) {
    const parts = p.split('/');
    const roomId = parts[3];
    if (parts[4] === 'services') {
      if (isGet) return { data: state.roomServices[roomId] || [] } as T;
      if (m === 'POST') {
        const svc = state.services.find((s) => s.id === body?.serviceId) || { name: 'Dịch vụ', unit_price: 0, unit: 'tháng', type: 'fixed' };
        const priceVal = Number(body?.customUnitPrice ?? body?.customPrice ?? svc.unit_price);
        const entry = {
          id: `rs_${roomId}_${Date.now()}`,
          room_id: roomId,
          service_id: body?.serviceId,
          service_name: svc.name,
          name: svc.name,
          unit_price: priceVal,
          custom_unit_price: priceVal,
          applied_unit_price: priceVal,
          quantity: Number(body?.quantity || 1),
          unit: svc.unit,
          type: svc.type,
          status: 'active',
        };
        state.roomServices[roomId] = [...(state.roomServices[roomId] || []), entry];
        return { data: entry } as T;
      }
    }
    if (parts[4] === 'adjustments') {
      if (isGet) return { data: state.roomAdjustments[roomId] || [] } as T;
      if (m === 'POST') {
        const adj = {
          id: `adj_${Date.now()}`,
          room_id: roomId,
          label: body?.label || 'Điều chỉnh',
          amount: Number(body?.amount || 0),
          period_month: Number(body?.periodMonth || new Date().getMonth() + 1),
          period_year: Number(body?.periodYear || new Date().getFullYear()),
          note: body?.note || '',
        };
        state.roomAdjustments[roomId] = [adj, ...(state.roomAdjustments[roomId] || [])];
        return { data: adj } as T;
      }
    }
    const room = state.rooms.find((r) => r.id === roomId);
    if (m === 'PATCH' && room && body) {
      Object.assign(room, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.price !== undefined ? { price: Number(body.price), rent_amount: Number(body.price) } : {}),
        ...(body.area !== undefined ? { area: Number(body.area) } : {}),
        ...(body.maxPeople !== undefined ? { max_people: Number(body.maxPeople) } : {}),
        ...(body.blockId !== undefined ? { block_id: body.blockId } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.hasAc !== undefined ? { has_ac: Boolean(body.hasAc) } : {}),
      });
      return { data: room } as T;
    }
    if (m === 'DELETE') {
      state.rooms = state.rooms.filter((r) => r.id !== roomId);
      return { ok: true } as T;
    }
    if (!room) return { data: null } as T;
    return { data: enrichRoomWithInvoices(room) } as T;
  }

  // Contracts
  if (p === '/rental/contracts') {
    if (m === 'POST') {
      const room = state.rooms.find((r) => r.id === body?.roomId);
      const tenant = state.tenants.find((t) => t.id === body?.tenantId);
      const created = {
        id: `c_demo_${Date.now()}`,
        room_id: body?.roomId || 'r5',
        boarding_house_id: room?.boarding_house_id || 'f1',
        room_name: room?.name || 'P105',
        facility_name: state.facilities.find((f) => f.id === room?.boarding_house_id)?.name || 'Dãy trọ Minh Anh',
        room_price: room?.price || Number(body?.rentAmount || 3000000),
        has_ac: Boolean(room?.has_ac),
        tenant_id: body?.tenantId || 't1',
        tenant_name: tenant?.name || body?.tenantName || 'Khách thuê mới',
        tenant_phone: tenant?.phone || body?.tenantPhone || '',
        tenant_email: tenant?.email || '',
        tenant_id_card: tenant?.id_card || '',
        start_date: body?.startDate || new Date().toISOString().slice(0, 10),
        end_date: body?.endDate || null,
        rent_amount: Number(body?.rentAmount || room?.price || 3000000),
        deposit: Number(body?.deposit || 0),
        deposit_amount: Number(body?.deposit || 0),
        billing_day: Number(body?.billingDay || 5),
        num_people: Number(body?.occupantCount || 1),
        occupant_count: Number(body?.occupantCount || 1),
        co_tenants: Array.isArray(body?.coTenants) ? body.coTenants : [],
        note: body?.note || '',
        status: 'active',
        applied_services_snapshot: state.services.map((s) => ({
          service_id: s.id,
          name: s.name,
          type: s.type,
          unit: s.unit,
          unit_price: s.unit_price,
          applied_unit_price: s.unit_price,
        })),
      };
      state.contracts = [created, ...state.contracts];
      if (room) {
        room.status = 'occupied';
        room.contract_id = created.id;
        room.tenant_id = created.tenant_id;
        room.tenant_name = created.tenant_name;
        room.tenant_phone = created.tenant_phone;
        room.num_people = created.num_people;
      }
      return { data: created } as T;
    }
    return { data: state.contracts } as T;
  }
  if (p.startsWith('/rental/contracts/')) {
    const parts = p.split('/');
    const id = parts[3];
    const contract = state.contracts.find((c) => c.id === id);
    if (parts[4] === 'settlement-preview') {
      const moveOutDate = search.get('endDate') || new Date().toISOString().slice(0, 10);
      const [y, mo, day] = moveOutDate.split('-').map(Number);
      const daysInMonth = new Date(y, mo, 0).getDate();
      const monthlyRent = Number(contract?.rent_amount || 3500000);
      return {
        data: {
          moveOutDate,
          deposit: Number(contract?.deposit_amount ?? contract?.deposit ?? monthlyRent),
          rent: { alreadyInvoiced: true, monthlyRent, daysInMonth, stayedDays: day, fromDate: `${moveOutDate.slice(0, 8)}01`, proratedAmount: Math.round((monthlyRent / daysInMonth) * day), invoicedAmount: monthlyRent },
          meters: {
            electricity: { name: 'Tiền điện', unit: 'kWh', unitPrice: 3500, lastReading: 1280 },
            water: { name: 'Tiền nước', unit: 'm³', unitPrice: 15000, lastReading: 51 },
          },
          services: [
            { key: 'wifi', name: 'Wifi / Internet', type: 'per_room', monthlyAmount: 100000, proratedAmount: Math.round((100000 / daysInMonth) * day), invoicedAmount: 100000 },
            { key: 'rac', name: 'Tiền rác', type: 'per_room', monthlyAmount: 20000, proratedAmount: Math.round((20000 / daysInMonth) * day), invoicedAmount: 20000 },
          ],
          unpaidInvoices: [],
          periodInvoice: null,
        },
      } as T;
    }
    if (parts[4] === 'terminate' && m === 'POST') {
      if (contract) {
        contract.status = 'terminated';
        const room = state.rooms.find((r) => r.id === contract.room_id);
        if (room) {
          room.status = 'vacant';
          room.contract_id = null;
          room.tenant_name = null;
          room.tenant_phone = null;
          room.num_people = 0;
        }
      }
      return { ok: true, message: 'Trả phòng thành công (Demo)' } as T;
    }
    if (parts[4] === 'renew' && m === 'POST') {
      if (contract && body?.endDate) contract.end_date = body.endDate;
      if (contract && body?.rentAmount) contract.rent_amount = Number(body.rentAmount);
      return { data: contract || { ok: true } } as T;
    }
    if (parts[4] === 'refund') return { data: null } as T;
    if (m === 'DELETE') {
      if (contract) {
        const room = state.rooms.find((r) => r.id === contract.room_id);
        if (room && room.contract_id === contract.id) {
          room.status = 'vacant';
          room.contract_id = null;
          room.tenant_name = null;
          room.tenant_phone = null;
          room.num_people = 0;
        }
      }
      state.contracts = state.contracts.filter((c) => c.id !== id);
      return { ok: true } as T;
    }
    if (m === 'PATCH' && contract && body) {
      Object.assign(contract, {
        ...(body.tenantName !== undefined ? { tenant_name: body.tenantName } : {}),
        ...(body.tenantPhone !== undefined ? { tenant_phone: body.tenantPhone } : {}),
        ...(body.tenantEmail !== undefined ? { tenant_email: body.tenantEmail } : {}),
        ...(body.tenantIdCard !== undefined ? { tenant_id_card: body.tenantIdCard } : {}),
        ...(body.startDate !== undefined ? { start_date: body.startDate } : {}),
        ...(body.endDate !== undefined ? { end_date: body.endDate } : {}),
        ...(body.deposit !== undefined ? { deposit: Number(body.deposit), deposit_amount: Number(body.deposit) } : {}),
        ...(body.occupantCount !== undefined ? { occupant_count: Number(body.occupantCount), num_people: Number(body.occupantCount) } : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
        ...(body.coTenants !== undefined ? { co_tenants: body.coTenants } : {}),
      });
      return { data: contract } as T;
    }
    return { data: contract || null } as T;
  }

  // Deposits (VietQR)
  if (p === '/rental/deposits') {
    if (isGet) return { data: state.deposits.map(attachDepositPayment) } as T;
    if (m === 'POST') {
      const room = state.rooms.find((r) => r.id === body?.roomId);
      const amount = Number(body?.amount || 500000);
      const depositMode = body?.depositMode || 'partial';
      const targetAmount = depositMode === 'partial' ? Math.max(amount, Number(body?.targetAmount || room?.price || amount)) : amount;
      const collectNow = Boolean(body?.collectNow);
      const paidAmount = collectNow ? amount : 0;
      const code = `TCDEP${Math.random().toString(16).slice(2, 12).toUpperCase()}`;
      const newDep = {
        id: `d_${Date.now()}`,
        room_id: body?.roomId || 'r5',
        boarding_house_id: room?.boarding_house_id || 'f1',
        room_name: room?.name || 'P105',
        room_price: room?.price || 3000000,
        facility_name: state.facilities.find((f) => f.id === room?.boarding_house_id)?.name || 'Dãy trọ Minh Anh',
        tenant_name: body?.tenantName || 'Khách đặt cọc',
        tenant_phone: body?.tenantPhone || '',
        type: 'reservation',
        deposit_mode: depositMode,
        amount,
        target_amount: targetAmount,
        paid_amount: paidAmount,
        payment_code: code,
        hold_until: body?.holdUntil || null,
        deposit_date: body?.depositDate || new Date().toISOString().slice(0, 10),
        status: collectNow ? 'holding' : 'pending',
        note: body?.note || '',
        contract_id: null,
      };
      state.deposits = [newDep, ...state.deposits];
      if (room) {
        room.status = 'reserved';
        room.reservation_deposit_id = newDep.id;
        room.reservation_tenant_name = newDep.tenant_name;
        room.reservation_amount = amount;
        room.reservation_paid_amount = paidAmount;
        room.reservation_target_amount = targetAmount;
        room.reservation_status = collectNow ? 'active' : 'pending';
      }
      return { data: attachDepositPayment(newDep) } as T;
    }
  }
  if (p.startsWith('/rental/deposits/')) {
    const parts = p.split('/');
    const depId = parts[3];
    const dep = state.deposits.find((d) => d.id === depId);
    if (!dep) return { data: null } as T;
    if (isGet) return { data: attachDepositPayment(dep) } as T;
    if (parts[4] === 'request-topup' && m === 'POST') {
      dep.amount = Number(dep.target_amount || dep.room_price || dep.amount);
      return { data: attachDepositPayment(dep) } as T;
    }
    if (parts[4] === 'pay' && m === 'POST') {
      const add = Number(body?.amount || Math.max(0, dep.amount - (dep.paid_amount || 0)));
      dep.paid_amount = Number(dep.paid_amount || 0) + add;
      dep.status = 'holding';
      const room = state.rooms.find((r) => r.id === dep.room_id);
      if (room) {
        room.reservation_paid_amount = dep.paid_amount;
        room.reservation_status = 'active';
      }
      return { data: attachDepositPayment(dep) } as T;
    }
    if (parts[4] === 'forfeit' && m === 'POST') {
      dep.status = Number(dep.paid_amount || 0) > 0 ? 'forfeited' : 'cancelled';
      const room = state.rooms.find((r) => r.id === dep.room_id);
      if (room) {
        room.status = 'vacant';
        room.reservation_deposit_id = null;
      }
      return { data: attachDepositPayment(dep), message: 'Đã ghi nhận bỏ cọc (Demo).' } as T;
    }
    if (m === 'PATCH' && body) {
      if (body.status) dep.status = body.status;
      if (body.note !== undefined) dep.note = body.note;
      return { data: attachDepositPayment(dep) } as T;
    }
  }

  // Tenants
  if (p === '/rental/tenants') {
    if (m === 'POST') {
      const created = {
        id: `t_${Date.now()}`,
        name: body?.name || 'Khách thuê mới',
        phone: body?.phone || '',
        email: body?.email || '',
        id_card: body?.idCard ?? body?.id_card ?? '',
        address: body?.address || '',
        created_at: new Date().toISOString().slice(0, 10),
      };
      state.tenants = [created, ...state.tenants];
      return { data: created } as T;
    }
    return { data: state.tenants } as T;
  }
  if (p.startsWith('/rental/tenants/')) {
    const id = p.split('/')[3];
    const t = state.tenants.find((item) => item.id === id);
    if (m === 'PATCH' && t && body) {
      Object.assign(t, {
        ...body,
        ...(body.idCard !== undefined ? { id_card: body.idCard } : {}),
      });
      return { data: t } as T;
    }
    if (m === 'DELETE') {
      state.tenants = state.tenants.filter((item) => item.id !== id);
      return { ok: true } as T;
    }
    return { data: t || null } as T;
  }

  // Services
  if (p === '/rental/services') {
    if (m === 'POST') {
      const created = {
        id: `s_${Date.now()}`,
        name: body?.name || 'Dịch vụ mới',
        type: body?.type || 'fixed',
        unit_price: Number(body?.unitPrice ?? body?.unit_price ?? 0),
        unit_price_ac: body?.unitPriceAc ? Number(body.unitPriceAc) : null,
        unit: body?.unit || 'tháng',
        active: true,
        status: 'active',
      };
      state.services = [...state.services, created];
      return { data: created } as T;
    }
    return { data: state.services } as T;
  }
  if (p === '/rental/services/seed-defaults' && m === 'POST') {
    return { data: state.services, created: 0 } as T;
  }
  if (p.startsWith('/rental/services/')) {
    const parts = p.split('/');
    const id = parts[3];
    const svc = state.services.find((s) => s.id === id);
    if (parts[4] === 'price-history') {
      return { data: state.servicePriceHistory[id] || [] } as T;
    }
    if (parts[4] === 'price-update' && svc && m === 'POST') {
      const nextPrice = Number(body?.unitPrice ?? body?.unit_price ?? svc.unit_price);
      svc.unit_price = nextPrice;
      if (body?.unitPriceAc !== undefined) svc.unit_price_ac = Number(body.unitPriceAc);
      state.servicePriceHistory[id] = [
        {
          id: `sph_${Date.now()}`,
          service_id: id,
          unit_price: nextPrice,
          effective_date: body?.effectiveDate || new Date().toISOString().slice(0, 10),
          note: body?.note || 'Cập nhật đơn giá mới',
        },
        ...(state.servicePriceHistory[id] || []),
      ];
      return { data: svc } as T;
    }
    if (m === 'PATCH' && svc && body) {
      Object.assign(svc, {
        ...body,
        ...(body.unitPrice !== undefined ? { unit_price: Number(body.unitPrice) } : {}),
        ...(body.unitPriceAc !== undefined ? { unit_price_ac: Number(body.unitPriceAc) } : {}),
        ...(body.isActive !== undefined ? { active: Boolean(body.isActive), status: body.isActive ? 'active' : 'inactive' } : {}),
      });
      return { data: svc } as T;
    }
    if (m === 'DELETE') {
      state.services = state.services.filter((s) => s.id !== id);
      return { ok: true } as T;
    }
    return { data: svc || null } as T;
  }

  // Invoices — specific sub-routes MUST precede `/invoices/:id`!
  if (p === '/invoices') {
    if (m === 'POST') {
      return { data: enrichInvoice(createSingleDemoInvoice(body)) } as T;
    }
    const month = Number(search.get('month'));
    const year = Number(search.get('year'));
    const roomId = search.get('roomId');
    const buildingId = search.get('buildingId');
    let list = state.invoices;
    if (roomId) {
      list = list.filter((i) => String(i.room_id) === String(roomId));
    }
    if (buildingId) {
      const bRoomIds = new Set(
        state.rooms
          .filter((r) => String(r.boarding_house_id) === String(buildingId))
          .map((r) => String(r.id)),
      );
      list = list.filter((i) => bRoomIds.has(String(i.room_id)));
    }
    if (month && year) {
      list = list.filter(
        (i) =>
          (i.month === month && i.year === year) ||
          (Number(i.paid_amount || 0) < Number(i.total_amount || 0) && (i.year < year || (i.year === year && i.month < month))),
      );
    }
    return { data: list.map(enrichInvoice) } as T;
  }
  if (p === '/invoices/latest-meter-readings') {
    const roomId = search.get('roomId');
    const latest = state.invoices.find((i) => i.room_id === roomId);
    return {
      data: {
        elec_old: Number(latest?.elec_new ?? 1000),
        water_old: Number(latest?.water_new ?? 40),
      },
    } as T;
  }
  if (p === '/invoices/previous-debt') return { data: 0, sources: [] } as T;
  if (p === '/invoices/preview') return { data: buildInvoicePreviewDraft(body) } as T;
  if (p === '/invoices/preview-bulk') {
    const list = Array.isArray(body?.invoices) ? body.invoices : [];
    return { data: list.map((inp: any) => ({ contractId: inp.contractId ?? null, roomId: inp.roomId ?? null, draft: buildInvoicePreviewDraft(inp) })) } as T;
  }
  if (p === '/invoices/bulk-create' && m === 'POST') {
    const list = Array.isArray(body?.invoices) ? body.invoices : [];
    const results = list.map((inp: any) => {
      const created = createSingleDemoInvoice(inp);
      return { roomId: created.room_id, invoiceId: created.id, data: created };
    });
    return { data: results } as T;
  }
  if (p === '/invoices/bulk-collect-payment' && m === 'POST') {
    const ids: string[] = Array.isArray(body?.invoiceIds) ? body.invoiceIds : [];
    const updated = [];
    for (const invId of ids) {
      const inv = state.invoices.find((i) => i.id === invId);
      if (inv) {
        collectInvoicePaymentInState(inv, {
          walletId: body?.walletId,
          date: body?.date,
          method: body?.method,
          note: body?.note,
        });
        updated.push(inv);
      }
    }
    return { data: updated, count: updated.length } as T;
  }
  if (p.startsWith('/invoices/history/')) {
    const cid = p.split('/').pop();
    return { data: state.invoices.filter((i) => i.contract_id === cid).map(enrichInvoice) } as T;
  }
  if (p.startsWith('/invoices/')) {
    const parts = p.split('/');
    const id = parts[2];
    const inv = state.invoices.find((i) => i.id === id);
    if ((parts[3] === 'collect-payment' || parts[3] === 'pay') && inv && m === 'POST') {
      collectInvoicePaymentInState(inv, {
        amount: body?.amount,
        walletId: body?.walletId,
        date: body?.date,
        method: body?.method,
        note: body?.note,
      });
      return { data: enrichInvoice(inv) } as T;
    }
    if (parts[3] === 'items' && inv && m === 'POST') {
      const amt = Number(body?.amount || 0);
      inv.items = [...(inv.items || []), { id: `it_${Date.now()}`, name: body?.name || 'Phụ phí', detail: body?.note || body?.detail || '', amount: amt }];
      inv.total_amount = Number(inv.total_amount || 0) + amt;
      return { data: enrichInvoice(inv) } as T;
    }
    if (parts[3] === 'merge' && inv && m === 'POST') {
      const target = state.invoices.find((x) => x.id === body?.targetInvoiceId);
      if (target) {
        const rem = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
        inv.carried_forward_amount = rem;
        inv.mergedInto = { id: target.id, month: target.month, year: target.year, amount: rem, state: target.status };
        inv.paymentInvoice = { id: target.id, month: target.month, year: target.year };
        target.previous_debt = Number(target.previous_debt || 0) + rem;
        target.total_amount = Number(target.total_amount || 0) + rem;
        target.mergedFrom = [...(target.mergedFrom || []), { id: inv.id, month: inv.month, year: inv.year, amount: rem }];
      }
      return { data: enrichInvoice(inv) } as T;
    }
    if (parts[3] === 'unmerge' && inv && m === 'POST') {
      if (inv.mergedInto) {
        const target = state.invoices.find((x) => x.id === inv.mergedInto.id);
        const amt = Number(inv.mergedInto.amount || 0);
        if (target) {
          target.previous_debt = Math.max(0, Number(target.previous_debt || 0) - amt);
          target.total_amount = Math.max(0, Number(target.total_amount || 0) - amt);
          target.mergedFrom = (target.mergedFrom || []).filter((x: any) => x.id !== inv.id);
        }
        inv.carried_forward_amount = 0;
        inv.mergedInto = null;
        inv.paymentInvoice = null;
      }
      return { data: enrichInvoice(inv) } as T;
    }
    if (m === 'DELETE') {
      state.invoices = state.invoices.filter((i) => i.id !== id);
      return { ok: true } as T;
    }
    return { data: enrichInvoice(inv) } as T;
  }

  // Transactions, Wallets & Categories
  if (p === '/transactions') {
    if (m === 'POST') {
      const wallet = state.wallets.find((w) => w.id === body?.walletId) || state.wallets[0];
      const cat = state.categories.find((c) => c.id === body?.categoryId);
      const created = {
        id: `tx_demo_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        type: body?.type || 'expense',
        amount: Number(body?.amount || 0),
        description: body?.description || 'Giao dịch mẫu',
        date: body?.date || new Date().toISOString().slice(0, 10),
        wallet_id: wallet?.id || 'w2',
        wallet_name: wallet?.name || 'Quỹ nhà trọ',
        category_id: cat?.id || body?.categoryId || null,
        category_name: cat?.name || (body?.type === 'income' ? 'Tiền phòng' : 'Chi phí vận hành'),
        metadata: body?.metadata || {},
        source: 'manual',
      };
      state.transactions = [created, ...state.transactions];
      if (wallet) {
        wallet.balance = Number(wallet.balance || 0) + (created.type === 'income' ? created.amount : -created.amount);
      }
      return { data: created } as T;
    }
    const contractId = search.get('contractId');
    const invoiceId = search.get('invoiceId');
    let list = state.transactions;
    if (contractId) list = list.filter((t) => t.contract_id === contractId);
    if (invoiceId) list = list.filter((t) => t.invoice_id === invoiceId);
    return { data: list, total: list.length } as T;
  }
  if (p.startsWith('/transactions/') && m === 'DELETE') {
    const id = p.split('/').pop();
    const existing = state.transactions.find((t) => t.id === id);
    if (existing) {
      const wallet = state.wallets.find((w) => w.id === existing.wallet_id);
      if (wallet) {
        // Revert the deleted transaction's impact on wallet balance
        wallet.balance = Number(wallet.balance || 0) + (existing.type === 'income' ? -Number(existing.amount || 0) : Number(existing.amount || 0));
      }
    }
    state.transactions = state.transactions.filter((t) => t.id !== id);
    return { ok: true } as T;
  }

  if (p === '/wallets') {
    if (m === 'POST') {
      const created = { id: `w_${Date.now()}`, name: body?.name || 'Ví mới', type: body?.type || 'personal', balance: Number(body?.balance || 0) };
      state.wallets = [...state.wallets, created];
      return { data: { ...created } } as T;
    }
    return { data: state.wallets.map((w) => ({ ...w })) } as T;
  }
  if (p.startsWith('/wallets/')) {
    const id = p.split('/').pop();
    const w = state.wallets.find((item) => item.id === id);
    if (m === 'PATCH' && w && body) {
      Object.assign(w, body);
      return { data: w } as T;
    }
    if (m === 'DELETE') {
      state.wallets = state.wallets.filter((item) => item.id !== id);
      return { ok: true } as T;
    }
    return { data: w || null } as T;
  }

  if (p === '/categories') {
    if (m === 'POST') {
      const wallet = state.wallets.find((w) => w.id === body?.walletId) || state.wallets[0];
      const created = {
        id: `cat_${Date.now()}`,
        name: body?.name || 'Danh mục mới',
        type: body?.type || 'expense',
        color: body?.color || '#2563EB',
        icon: body?.icon || '💬',
        wallet_id: wallet?.id || body?.walletId || 'w2',
        wallet_name: wallet?.name || 'Quỹ nhà trọ',
      };
      state.categories = [...state.categories, created];
      return { data: created } as T;
    }
    return { data: state.categories } as T;
  }
  if (p.startsWith('/categories/') && m === 'DELETE') {
    const id = p.split('/').pop();
    state.categories = state.categories.filter((c) => c.id !== id);
    return { ok: true } as T;
  }

  // Trading (Kinh doanh hàng hóa)
  if (p === '/trading/items') {
    const walletId = search.get('walletId');
    if (m === 'POST') {
      const created = {
        id: `tr_${Date.now()}`,
        wallet_id: body?.walletId || 'w3',
        name: body?.name || 'Sản phẩm mới',
        import_price: Number(body?.importPrice || 0),
        sell_price: null,
        import_date: body?.importDate || new Date().toISOString().slice(0, 10),
        sell_date: null,
        quantity: Number(body?.quantity || 1),
        status: 'available',
        note: body?.note || '',
      };
      state.tradingItems = [created, ...state.tradingItems];
      return { data: created } as T;
    }
    const list = walletId ? state.tradingItems.filter((x) => x.wallet_id === walletId) : state.tradingItems;
    return { data: list } as T;
  }
  if (p.startsWith('/trading/items/')) {
    const id = p.split('/').pop();
    const item = state.tradingItems.find((x) => x.id === id);
    if (m === 'PATCH' && item && body) {
      if (body.sellPrice !== undefined) {
        item.sell_price = Number(body.sellPrice);
        item.sell_date = body.sellDate || new Date().toISOString().slice(0, 10);
        item.status = 'sold';
      }
      if (body.name !== undefined) item.name = body.name;
      if (body.note !== undefined) item.note = body.note;
      return { data: item } as T;
    }
    if (m === 'DELETE') {
      state.tradingItems = state.tradingItems.filter((x) => x.id !== id);
      return { ok: true } as T;
    }
    return { data: item || null } as T;
  }
  if (p === '/trading/stats') {
    const walletId = search.get('walletId');
    const list = walletId ? state.tradingItems.filter((x) => x.wallet_id === walletId) : state.tradingItems;
    const unsold = list.filter((x) => x.status !== 'sold');
    const sold = list.filter((x) => x.status === 'sold');
    return {
      data: {
        unsoldCapital: unsold.reduce((s, x) => s + Number(x.import_price || 0), 0),
        unsoldCount: unsold.length,
        realizedProfit: sold.reduce((s, x) => s + (Number(x.sell_price || 0) - Number(x.import_price || 0)), 0),
        soldCount: sold.length,
      },
    } as T;
  }

  // Bank Config, Payment Channels & SePay
  if (p === '/bank-config') {
    if ((m === 'PUT' || m === 'PATCH') && body) {
      state.bankConfig = {
        ...state.bankConfig,
        ...body,
        ...(body.bankId !== undefined ? { bank_id: body.bankId } : {}),
        ...(body.accountNo !== undefined ? { account_no: body.accountNo } : {}),
        ...(body.accountName !== undefined ? { account_name: body.accountName } : {}),
      };
    }
    return { data: state.bankConfig } as T;
  }
  if (p === '/payment-channels') {
    if (m === 'POST') {
      const created = {
        id: `pc_${Date.now()}`,
        provider: body?.provider || 'sepay',
        displayName: body?.displayName || 'Kênh VietQR mới',
        display_name: body?.displayName || 'Kênh VietQR mới',
        bankId: body?.bankId || 'MB',
        bank_id: body?.bankId || 'MB',
        bankName: body?.bankName || body?.bankId || 'MB Bank',
        accountNo: body?.accountNo || '',
        account_no: body?.accountNo || '',
        accountName: body?.accountName || 'CHU TRO DEMO',
        account_name: body?.accountName || 'CHU TRO DEMO',
        walletId: body?.walletId || 'w2',
        wallet_id: body?.walletId || 'w2',
        autoReconcileEnabled: Boolean(body?.autoReconcileEnabled),
        auto_reconcile_enabled: Boolean(body?.autoReconcileEnabled),
        isDefault: Boolean(body?.isDefault),
        is_default: Boolean(body?.isDefault),
        enabled: true,
      };
      if (created.isDefault) {
        state.paymentChannels.forEach((c) => {
          c.isDefault = false;
          c.is_default = false;
        });
      }
      state.paymentChannels.push(created);
      return { success: true, data: created } as T;
    }
    return { data: state.paymentChannels } as T;
  }
  if (p.startsWith('/payment-channels/')) {
    const id = p.split('/').pop();
    const ch = state.paymentChannels.find((c) => c.id === id);
    if ((m === 'PATCH' || m === 'PUT') && ch && body) {
      Object.assign(ch, body, {
        ...(body.autoReconcileEnabled !== undefined ? { auto_reconcile_enabled: body.autoReconcileEnabled } : {}),
        ...(body.isDefault !== undefined ? { is_default: body.isDefault } : {}),
      });
      if (body.isDefault) {
        state.paymentChannels.forEach((c) => {
          c.isDefault = c.id === id;
          c.is_default = c.id === id;
        });
      }
      return { success: true, data: ch } as T;
    }
    if (m === 'DELETE') {
      if (ch) ch.enabled = false;
      else state.paymentChannels = state.paymentChannels.filter((c) => c.id !== id);
      return { success: true } as T;
    }
  }
  if (p === '/owner/sepay/events') return { data: state.sepayEvents } as T;
  if (p.startsWith('/owner/sepay/events/') && p.endsWith('/reprocess')) {
    return { ok: true, success: true, message: 'Đã đối soát lại (Demo).' } as T;
  }

  // Zalo (Invoices, Deposits & ZCA connection)
  if (p.startsWith('/api/zca/status')) {
    return {
      data: {
        connected: state.zcaConnected,
        accountName: state.zcaConnected ? 'Zalo Demo' : null,
        login: null,
        demo: true,
      },
    } as T;
  }
  const ZALO_DEMO_QR_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPoAAAD6CAIAAAAHjs1qAAAEmUlEQVR42u3dwVEDMQyG0XTAkR6ojP4bgA5y2cj6Jb9vcoVZ5BeGxCb7+pOu6WUEwl3CXcJdwl3CXcJdwl3CXcJdwl3CXbhLuEu4S7hLuEu4S7hLQdxfv9seT/r6/nnzePK1T76zNcIdd9xxxx13o8Qdd6PEHXfccccdd9xxxx133HHHHXfccc/lHrqN3MS97mGNcMfdGuGOO+6444477rjjbpS4426UuOOOO+6444477rjjvpN71yZz5vJnct+3RrjjjjvuuONulLjjbpS444477rjjjjvuuOOOO+6444477rjXjrIOZV2444477kaJO+5GiTvuuOOOO+6444477rjjjjvuuOOOO+7WCPeUUdZ94LU1wh13a4Q77tYId9ytEe64426UuONulLjjbpS444477rjjjvuN3LvK/MDruieDNcIdd9xxxx13o8Qdd6PEHXfccccdd9xxxx133HHHHXfccc/lPvFRxy6T+741wh133HHHHXfcccfdKHHHHXfccccdd9xxxx133HHHHXfcs7jf024EF62jESz71Sjcr/s7Tbjf9ZpEuOOOu5a+lSHcccdduOPOOvG444477hN6vyG/j3vXzY0zb7mMO+6444477rjjjjvuuOOOO+647+Oe/CYp7rjjjjvuuOOOO+64P/2BM0e5j3vdJOv+2bzwpsq444477rjjjnvfMUbccV/I3W933G/h/vELwx33UO4VV4U77onciy4Jd9zjuNddD+64Z3EvvRjcP8Z94gZ12gHg6ideJruRhwhwT4aOO+4p3I/9NYU77s3cT75ywB33Tu6HXyXjjnsb9/PvCOGOew/3lnc/cce9gXvXO/24436ae+OuFu64n+Pevn2L+6FDBJnb1ycPESQcVZi4RiPPzFzOPcE67rif4B5iHXfcy7nnWMcd91ruUdZxx72Qe5p13HGv4h5oHXfcP8/9TLjjjjvuuOOO+2HumRvUPvD6zHZ9pg3ccccdd9xxxx133G/n7kaTuOOOO+6444477rjjjjvuuOOO+6xDBJnt456J0l2zcccdd+KbrOOOO+6444477sSPto477rjjTvxG67hDfwt03Lm/RTnuNmU6m3gco+uacccdd9xxxx133HHHHXfccccdd9xxxx133HHHHXfcccd9EveJxwEmNpF72+rjjjvuuOOOO+6444477rjjjjvuuOOOO+6444477rjjjvsg7l0HAZ58bdc/I0+8nW/obaJxxx133HHHHXfccccdd9xxxx133HHHHXfccccdd9xxxx33Uu6Zm/l17PYdMcAdd9xxxx133HHHHXfccccdd9xxxx133HHHHXfccccdd9xv5J55O1+HCHDHHXfccccdd9xxxx133HHHHXfccccdd9xxxx133HHHvZZO4TbyZbcRznwytK0+7rjjjjvuuOOOO+6444477rjjjjvuuOOOO+6444477rhHcZ/4uI3dxO+MO+6444477rjjjjvuuOOOO+6444477rjjjjvuuOOOO+6TuEuzwl24S7hLuEu4S7hLuEu4S7hLuEu4S7gLdwl3CXcJdwl3CXcJd+nD/QOrHERrOWkskwAAAABJRU5ErkJggg==';
  if (p.startsWith('/api/zca/qr/start') && m === 'POST') {
    return {
      data: {
        sessionId: 'demo-qr-session',
        status: 'qr_ready',
        qrImage: ZALO_DEMO_QR_PNG,
      },
    } as T;
  }
  if (p.startsWith('/api/zca/qr/')) {
    return {
      data: {
        sessionId: 'demo-qr-session',
        status: 'qr_ready',
        qrImage: ZALO_DEMO_QR_PNG,
      },
    } as T;
  }
  if (p.startsWith('/api/zca/disconnect') && m === 'POST') {
    state.zcaConnected = false;
    return { ok: true, connected: false } as T;
  }
  if (p.startsWith('/api/invoices/') && p.endsWith('/zalo-history')) {
    const invId = p.split('/')[3];
    return { data: state.zaloLogs[invId] || [] } as T;
  }
  if (p.startsWith('/api/invoices/') && (p.endsWith('/send-zalo') || p.endsWith('/send-reminder-zalo')) && m === 'POST') {
    const invId = p.split('/')[3];
    const isRem = p.endsWith('/send-reminder-zalo');
    const logItem = {
      id: `zl_${Date.now()}`,
      type: isRem ? 'reminder' : 'invoice',
      status: 'sent',
      phone: body?.phoneNumber || '',
      created_at: new Date().toISOString(),
      message: isRem ? 'Đã gửi tin nhắc nợ (Demo)' : 'Đã gửi ảnh hóa đơn PNG (Demo)',
    };
    state.zaloLogs[invId] = [logItem, ...(state.zaloLogs[invId] || [])];
    return { success: true, ok: true, demo: true } as T;
  }
  if (p === '/api/invoices/send-zalo-bulk' && m === 'POST') {
    const ids: string[] = Array.isArray(body?.invoiceIds) ? body.invoiceIds : [];
    return { success: true, ok: true, sent: ids.length, failed: 0, results: ids.map((id) => ({ invoiceId: id, success: true })), demo: true } as T;
  }
  if (p.startsWith('/api/deposits/') && p.endsWith('/send-zalo') && m === 'POST') {
    return { success: true, ok: true, demo: true } as T;
  }

  // Locations, Audit Logs & Feedback
  if (p === '/locations/provinces') return { data: DEMO_PROVINCES } as T;
  if (p.startsWith('/locations/districts')) {
    const code = search.get('provinceCode') || search.get('province_code') || p.split('/').pop() || '79';
    return { data: DEMO_DISTRICTS[code] || DEMO_DISTRICTS['79'] } as T;
  }
  if (p === '/owner/audit-logs') return { data: state.auditLogs } as T;

  if (p === '/owner/feedback') {
    if (m === 'POST') {
      const item = {
        id: `fb_${Date.now()}`,
        title: body?.title || 'Góp ý Demo',
        description: body?.description || '',
        type: body?.type || 'bug',
        category: body?.category || 'ui',
        priority: body?.priority || 'medium',
        status: 'open',
        related_screen: body?.relatedScreen || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      state.feedbacks = [item, ...state.feedbacks];
      state.feedbackComments[item.id] = [];
      return { data: item } as T;
    }
    return { data: state.feedbacks } as T;
  }
  if (p.startsWith('/owner/feedback/')) {
    const parts = p.split('/');
    const fbId = parts[3];
    const report = state.feedbacks.find((f) => f.id === fbId);
    if (parts[4] === 'comments' && m === 'POST') {
      const nowIso = new Date().toISOString();
      const comment = {
        id: `fbc_${Date.now()}`,
        feedback_id: fbId,
        role: 'owner',
        sender_role: 'OWNER',
        senderName: 'Chủ trọ Demo',
        sender_name: 'Chủ trọ Demo',
        message: body?.message || '',
        createdAt: nowIso,
        created_at: nowIso,
      };
      state.feedbackComments[fbId] = [...(state.feedbackComments[fbId] || []), comment];
      return { data: comment } as T;
    }
    if (parts[4] === 'close' && m === 'POST') {
      if (report) report.status = 'closed';
      return { ok: true, report } as T;
    }
    if (parts[4] === 'reopen' && m === 'POST') {
      if (report) report.status = 'open';
      if (body?.message) {
        state.feedbackComments[fbId] = [
          ...(state.feedbackComments[fbId] || []),
          { id: `fbc_${Date.now()}`, feedback_id: fbId, sender_role: 'OWNER', sender_name: 'Chủ trọ Demo', message: body.message, created_at: new Date().toISOString() },
        ];
      }
      return { ok: true, report } as T;
    }
    return { report: report || null, comments: state.feedbackComments[fbId] || [] } as T;
  }

  // Safe fallback — NEVER touches network
  if (!isGet) return { data: { ok: true, id: `demo_${Date.now()}` }, ok: true, success: true, demo: true } as T;
  return { data: [] } as T;
}
