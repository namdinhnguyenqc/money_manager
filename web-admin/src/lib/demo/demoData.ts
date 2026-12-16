// TrọCare — Demo mode mock data (client-only, never touches DB).
// Served by authFetch when demo mode is active. Shapes mirror the real API
// so every owner page renders without a backend or real account.

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export const DEMO_USER = {
  id: "demo-owner",
  name: "Chủ trọ Demo",
  email: "demo@trocare.app",
  role: "OWNER",
  status: "ACTIVE",
  approvalStatus: "APPROVED",
  isProfileCompleted: true,
  onboardingStep: "DONE",
  avatarUrl: null,
  provider: "demo",
};

const FACILITIES = [
  { id: "f1", name: "Dãy trọ Minh Anh", address: "12 Nguyễn Văn Cừ, Q.5", status: "ACTIVE" },
  { id: "f2", name: "Nhà trọ Bình Minh", address: "88 Lê Lợi, Thủ Đức", status: "ACTIVE" },
  { id: "f3", name: "Khu trọ Hạnh Phúc", address: "214 Xô Viết Nghệ Tĩnh, Bình Thạnh", status: "ACTIVE" },
];

const BLOCKS = [
  { id: "b1", boarding_house_id: "f1", name: "Dãy A · Tầng 1" },
  { id: "b2", boarding_house_id: "f1", name: "Dãy B · Tầng 2" },
  { id: "b3", boarding_house_id: "f2", name: "Khu trước" },
  { id: "b4", boarding_house_id: "f2", name: "Khu sau" },
  { id: "b5", boarding_house_id: "f3", name: "Lầu 1" },
  { id: "b6", boarding_house_id: "f3", name: "Lầu 2" },
];

const ROOMS = [
  { id: "r1", boarding_house_id: "f1", block_id: "b1", name: "P101", price: 3500000, rent_amount: 3500000, deposit: 3500000, area: 22, max_people: 3, num_people: 2, status: "occupied", has_ac: true, tenant_id: "t1", tenant_name: "Nguyễn Văn An", tenant_phone: "0901234567", start_date: iso(2026, 1, 1), end_date: iso(2026, 12, 31), contract_id: "c1" },
  { id: "r2", boarding_house_id: "f1", block_id: "b1", name: "P102", price: 2800000, rent_amount: 2800000, deposit: 2800000, area: 18, max_people: 2, num_people: 2, status: "occupied", has_ac: false, tenant_id: "t2", tenant_name: "Trần Thị Bình", tenant_phone: "0912345678", start_date: iso(2026, 2, 1), end_date: iso(2026, 8, 1), contract_id: "c2" },
  { id: "r3", boarding_house_id: "f1", block_id: "b1", name: "P103", price: 3200000, area: 20, max_people: 2, num_people: 0, status: "reserved", has_ac: true, tenant_name: "Đỗ Thị Em", tenant_phone: "0934567890", contract_id: null, reservation_deposit_id: "d1", reservation_tenant_name: "Đỗ Thị Em", reservation_amount: 500000, reservation_paid_amount: 500000, reservation_target_amount: 3200000, reservation_status: "active" },
  { id: "r4", boarding_house_id: "f1", block_id: "b2", name: "P104", price: 2500000, rent_amount: 2500000, deposit: 2500000, area: 16, max_people: 2, num_people: 1, status: "occupied", has_ac: false, tenant_id: "t3", tenant_name: "Lê Văn Cường", tenant_phone: "0923456789", start_date: iso(2026, 3, 15), end_date: iso(2027, 3, 15), contract_id: "c3" },
  { id: "r5", boarding_house_id: "f1", block_id: "b2", name: "P105", price: 3000000, area: 20, max_people: 3, num_people: 0, status: "vacant", has_ac: true, tenant_name: null, tenant_phone: null, contract_id: null },
  { id: "r6", boarding_house_id: "f2", block_id: "b3", name: "P201", price: 4000000, rent_amount: 4000000, deposit: 4000000, area: 25, max_people: 3, num_people: 3, status: "occupied", has_ac: true, tenant_id: "t4", tenant_name: "Phạm Thị Dung", tenant_phone: "0945678901", start_date: iso(2026, 4, 1), end_date: iso(2027, 4, 1), contract_id: "c4" },
  { id: "r7", boarding_house_id: "f2", block_id: "b3", name: "P202", price: 3500000, area: 22, max_people: 2, num_people: 0, status: "vacant", has_ac: true, tenant_name: null, tenant_phone: null, contract_id: null },
  { id: "r8", boarding_house_id: "f2", block_id: "b4", name: "P203", price: 3000000, area: 20, max_people: 2, num_people: 0, status: "maintenance", has_ac: false, tenant_name: null, tenant_phone: null, contract_id: null },
  { id: "r9", boarding_house_id: "f3", block_id: "b5", name: "P301", price: 3800000, rent_amount: 3800000, deposit: 3800000, area: 24, max_people: 3, num_people: 2, status: "occupied", has_ac: true, tenant_id: "t5", tenant_name: "Ngô Quốc Bảo", tenant_phone: "0961234567", start_date: iso(2026, 2, 1), end_date: iso(2027, 2, 1), contract_id: "c6" },
  { id: "r10", boarding_house_id: "f3", block_id: "b5", name: "P302", price: 3600000, rent_amount: 3600000, deposit: 3600000, area: 22, max_people: 2, num_people: 2, status: "occupied", has_ac: true, tenant_id: "t6", tenant_name: "Hoàng Thị Lan", tenant_phone: "0972345678", start_date: iso(2026, 5, 1), end_date: iso(2027, 5, 1), contract_id: "c7" },
  { id: "r11", boarding_house_id: "f3", block_id: "b6", name: "P303", price: 3500000, area: 22, max_people: 2, num_people: 0, status: "reserved", has_ac: true, tenant_name: "Vũ Minh Khôi", tenant_phone: "0983456789", contract_id: null, reservation_deposit_id: "d2", reservation_tenant_name: "Vũ Minh Khôi", reservation_amount: 500000, reservation_paid_amount: 0, reservation_target_amount: 3500000, reservation_status: "pending" },
  { id: "r12", boarding_house_id: "f3", block_id: "b6", name: "P304", price: 3400000, area: 24, max_people: 3, num_people: 0, status: "vacant", has_ac: true, tenant_name: null, tenant_phone: null, contract_id: null },
];

const PAYMENT_CHANNEL = { provider: "sepay", bank_id: "ACB", account_no: "252369089", account_name: "NGUYEN DINH HA NAM" };

const mkItems = (elec: number, water: number, wifi = 100000, rac = 20000) => [
  { id: "it-e", name: "Tiền điện", detail: "Theo số đo", amount: elec },
  { id: "it-w", name: "Tiền nước", detail: "Theo số đo", amount: water },
  { id: "it-wifi", name: "Wifi / Mạng", detail: "Cố định", amount: wifi },
  { id: "it-rac", name: "Tiền rác", detail: "Theo phòng", amount: rac },
];

const INVOICES = [
  { id: "inv1", room_id: "r1", contract_id: "c1", room_name: "P101", tenant_name: "Nguyễn Văn An", tenant_phone: "0901234567", month: 7, year: 2026, room_fee: 3500000, total_amount: 3920000, paid_amount: 3920000, status: "paid", elec_old: 1200, elec_new: 1280, water_old: 45, water_new: 51, payment_code: "TROP101", payment_channel: PAYMENT_CHANNEL, items: mkItems(280000, 90000) },
  { id: "inv2", room_id: "r2", contract_id: "c2", room_name: "P102", tenant_name: "Trần Thị Bình", tenant_phone: "0912345678", month: 7, year: 2026, room_fee: 2800000, total_amount: 3080000, paid_amount: 0, status: "sent", elec_old: 800, elec_new: 852, water_old: 30, water_new: 34, payment_code: "TROP102", payment_channel: PAYMENT_CHANNEL, items: mkItems(182000, 60000) },
  { id: "inv3", room_id: "r4", contract_id: "c3", room_name: "P104", tenant_name: "Lê Văn Cường", tenant_phone: "0923456789", month: 7, year: 2026, room_fee: 2500000, total_amount: 2900000, paid_amount: 1000000, status: "partial", elec_old: 600, elec_new: 680, water_old: 20, water_new: 26, payment_code: "TROP104", payment_channel: PAYMENT_CHANNEL, items: mkItems(280000, 90000) },
  { id: "inv4", room_id: "r6", contract_id: "c4", room_name: "P201", tenant_name: "Phạm Thị Dung", tenant_phone: "0945678901", month: 7, year: 2026, room_fee: 4000000, total_amount: 4620000, paid_amount: 0, status: "sent", elec_old: 2000, elec_new: 2120, water_old: 60, water_new: 68, payment_code: "TROP201", payment_channel: PAYMENT_CHANNEL, items: mkItems(420000, 120000) },
  { id: "inv5", room_id: "r2", contract_id: "c2", room_name: "P102", tenant_name: "Trần Thị Bình", tenant_phone: "0912345678", month: 6, year: 2026, room_fee: 2800000, total_amount: 3000000, paid_amount: 0, status: "overdue", elec_old: 750, elec_new: 800, water_old: 26, water_new: 30, payment_code: "TROP102J", payment_channel: PAYMENT_CHANNEL, items: mkItems(175000, 45000, 0, 0) },
  { id: "inv6", room_id: "r4", contract_id: "c3", room_name: "P104", tenant_name: "Lê Văn Cường", tenant_phone: "0923456789", month: 6, year: 2026, room_fee: 2500000, total_amount: 2750000, paid_amount: 0, status: "overdue", elec_old: 540, elec_new: 600, water_old: 15, water_new: 20, payment_code: "TROP104J", payment_channel: PAYMENT_CHANNEL, items: mkItems(210000, 75000, 0, 0) },
  { id: "inv7", room_id: "r9", contract_id: "c6", room_name: "P301", tenant_name: "Ngô Quốc Bảo", tenant_phone: "0961234567", month: 7, year: 2026, room_fee: 3800000, total_amount: 4250000, paid_amount: 4250000, status: "paid", elec_old: 910, elec_new: 990, water_old: 30, water_new: 35, payment_code: "TROP301", payment_channel: PAYMENT_CHANNEL, items: mkItems(280000, 75000, 75000, 20000) },
  { id: "inv8", room_id: "r10", contract_id: "c7", room_name: "P302", tenant_name: "Hoàng Thị Lan", tenant_phone: "0972345678", month: 7, year: 2026, room_fee: 3600000, total_amount: 4080000, paid_amount: 0, status: "sent", elec_old: 500, elec_new: 580, water_old: 18, water_new: 24, payment_code: "TROP302", payment_channel: PAYMENT_CHANNEL, items: mkItems(280000, 90000, 90000, 20000) },
];

const WALLETS = [
  { id: "w1", name: "Ví cá nhân", type: "personal", balance: 12500000 },
  { id: "w2", name: "Quỹ nhà trọ", type: "rental", balance: 45800000 },
  { id: "w3", name: "Vốn nhập hàng", type: "trading", balance: 8000000 },
];

const SERVICES = [
  { id: "s1", name: "Tiền điện", type: "metered", unit_price: 3500, unit: "kWh", icon: "⚡", active: true },
  { id: "s2", name: "Tiền nước", type: "metered", unit_price: 15000, unit: "m³", icon: "💧", active: true },
  { id: "s3", name: "Wifi / Mạng", type: "fixed", unit_price: 100000, unit: "tháng", icon: "📶", active: true },
  { id: "s4", name: "Tiền rác", type: "per_room", unit_price: 20000, unit: "phòng", icon: "🗑️", active: true },
];

const CATEGORIES = [
  { id: "cat1", name: "Tiền phòng", icon: "🏠", color: "#2563eb", type: "income", wallet_id: "w2" },
  { id: "cat2", name: "Tiền điện", icon: "⚡", color: "#f59e0b", type: "income", wallet_id: "w2" },
  { id: "cat3", name: "Tiền nước", icon: "💧", color: "#06b6d4", type: "income", wallet_id: "w2" },
  { id: "cat4", name: "Wifi", icon: "📶", color: "#6366f1", type: "income", wallet_id: "w2" },
  { id: "cat5", name: "Sửa chữa", icon: "🔧", color: "#ef4444", type: "expense", wallet_id: "w2" },
  { id: "cat6", name: "Vật tư", icon: "📦", color: "#64748b", type: "expense", wallet_id: "w2" },
  { id: "cat7", name: "Điện đầu nguồn", icon: "⚡", color: "#f59e0b", type: "expense", wallet_id: "w2" },
  { id: "cat8", name: "Nước đầu nguồn", icon: "💧", color: "#06b6d4", type: "expense", wallet_id: "w2" },
  { id: "cat9", name: "Wifi / Internet", icon: "📶", color: "#6366f1", type: "expense", wallet_id: "w2" },
  { id: "cat10", name: "Rác / Vệ sinh", icon: "🗑️", color: "#10b981", type: "expense", wallet_id: "w2" },
  { id: "cat11", name: "Chi phí khác (Công an...)", icon: "🛡️", color: "#ec4899", type: "expense", wallet_id: "w2" },
];

const DEFAULT_APPLIED_SERVICES = [
  { service_id: "s1", name: "Tiền điện", category: "electricity", type: "metered", unit: "kWh", applied_unit_price: 3500, unit_price: 3500 },
  { service_id: "s2", name: "Tiền nước", category: "water", type: "metered", unit: "m³", applied_unit_price: 15000, unit_price: 15000 },
  { service_id: "s3", name: "Wifi / Mạng", category: "other", type: "fixed", unit: "tháng", applied_unit_price: 100000, unit_price: 100000, amount: 100000 },
  { service_id: "s4", name: "Tiền rác", category: "other", type: "per_room", unit: "phòng", applied_unit_price: 20000, unit_price: 20000, amount: 20000 },
];

const CONTRACTS: any[] = [
  {
    id: "c1", room_id: "r1", boarding_house_id: "f1", room_name: "P101", room_price: 3500000, has_ac: true,
    tenant_id: "t1", tenant_name: "Nguyễn Văn An", tenant_phone: "0901234567", tenant_email: "an.nguyen@gmail.com", tenant_id_card: "079096012345",
    start_date: iso(2026, 1, 1), end_date: iso(2026, 12, 31), rent_amount: 3500000, deposit: 3500000, deposit_amount: 3500000, billing_day: 5, num_people: 2, occupant_count: 2, status: "active",
    co_tenants: [
      { id: "ct-p101-1", name: "Lê Minh Khoa", phone: "0908111222", idCard: "079098001122", relationship: "Bạn cùng phòng" },
    ],
    applied_services_snapshot: DEFAULT_APPLIED_SERVICES,
  },
  { id: "c2", room_id: "r2", boarding_house_id: "f1", room_name: "P102", room_price: 2800000, has_ac: false, tenant_id: "t2", tenant_name: "Trần Thị Bình", tenant_phone: "0912345678", tenant_email: "binh.tran@gmail.com", tenant_id_card: "079096054321", start_date: iso(2026, 2, 1), end_date: iso(2026, 8, 1), rent_amount: 2800000, deposit: 2800000, deposit_amount: 2800000, billing_day: 5, num_people: 2, occupant_count: 2, status: "active", applied_services_snapshot: DEFAULT_APPLIED_SERVICES },
  { id: "c3", room_id: "r4", boarding_house_id: "f1", room_name: "P104", room_price: 2500000, has_ac: false, tenant_id: "t3", tenant_name: "Lê Văn Cường", tenant_phone: "0923456789", tenant_email: "cuong.le@gmail.com", tenant_id_card: "079096098765", start_date: iso(2026, 3, 15), end_date: iso(2027, 3, 15), rent_amount: 2500000, deposit: 2500000, deposit_amount: 2500000, billing_day: 10, num_people: 1, occupant_count: 1, status: "active", applied_services_snapshot: DEFAULT_APPLIED_SERVICES },
  {
    id: "c4", room_id: "r6", boarding_house_id: "f2", room_name: "P201", room_price: 4000000, has_ac: true,
    tenant_id: "t4", tenant_name: "Phạm Thị Dung", tenant_phone: "0945678901", tenant_email: "dung.pham@gmail.com", tenant_id_card: "079096088888",
    start_date: iso(2026, 4, 1), end_date: iso(2027, 4, 1), rent_amount: 4000000, deposit: 4000000, deposit_amount: 4000000, billing_day: 5, num_people: 3, occupant_count: 3, status: "active",
    co_tenants: [
      { id: "ct-p201-1", name: "Phạm Minh Tuấn", phone: "0945000111", idCard: "079097003344", relationship: "Em trai" },
      { id: "ct-p201-2", name: "Phạm Ngọc Hân", phone: "0945000222", relationship: "Em gái" },
    ],
    applied_services_snapshot: DEFAULT_APPLIED_SERVICES,
  },
  // Moved in mid-month, to exercise first-month proration of rent and services.
  { id: "c5", room_id: "r5", boarding_house_id: "f1", room_name: "P105", room_price: 3000000, has_ac: true, tenant_name: "Võ Thị Hoa", tenant_phone: "0956789012", start_date: iso(new Date().getFullYear(), new Date().getMonth() + 1, 15), end_date: iso(new Date().getFullYear() + 1, new Date().getMonth() + 1, 14), rent_amount: 3000000, deposit: 3000000, billing_day: 5, num_people: 2, occupant_count: 2, status: "active",
    applied_services_snapshot: [
      { service_id: "s-elec", name: "Điện", category: "electricity", type: "metered", unit: "kWh", applied_unit_price: 3500, unit_price: 3500 },
      { service_id: "s-water", name: "Nước", category: "water", type: "per_person", unit: "người", applied_unit_price: 50000, unit_price: 50000 },
      { service_id: "s-wifi", name: "Wifi", category: "other", type: "per_room", unit: "phòng", applied_unit_price: 70000, unit_price: 70000, amount: 70000 },
      { service_id: "s-trash", name: "Rác", category: "other", type: "per_room", unit: "phòng", applied_unit_price: 36500, unit_price: 36500, amount: 36500 },
    ] },
  { id: "c6", room_id: "r9", boarding_house_id: "f3", room_name: "P301", room_price: 3800000, has_ac: true, tenant_id: "t5", tenant_name: "Ngô Quốc Bảo", tenant_phone: "0961234567", tenant_email: "bao.ngo@gmail.com", tenant_id_card: "079096077777", start_date: iso(2026, 2, 1), end_date: iso(2027, 2, 1), rent_amount: 3800000, deposit: 3800000, deposit_amount: 3800000, billing_day: 5, num_people: 2, occupant_count: 2, status: "active", applied_services_snapshot: DEFAULT_APPLIED_SERVICES },
  { id: "c7", room_id: "r10", boarding_house_id: "f3", room_name: "P302", room_price: 3600000, has_ac: true, tenant_id: "t6", tenant_name: "Hoàng Thị Lan", tenant_phone: "0972345678", tenant_email: "lan.hoang@gmail.com", tenant_id_card: "079096066666", start_date: iso(2026, 5, 1), end_date: iso(2027, 5, 1), rent_amount: 3600000, deposit: 3600000, deposit_amount: 3600000, billing_day: 5, num_people: 2, occupant_count: 2, status: "active", applied_services_snapshot: DEFAULT_APPLIED_SERVICES },
];

const DEPOSITS: any[] = [
  {
    id: "d1",
    room_id: "r3",
    room_name: "P103",
    room_price: 3200000,
    facility_name: "Dãy trọ Minh Anh",
    tenant_name: "Đỗ Thị Em",
    tenant_phone: "0934567890",
    type: "reservation",
    deposit_mode: "partial",
    amount: 500000,
    target_amount: 3200000,
    paid_amount: 500000,
    qr_payable_amount: 0,
    remaining_to_target: 2700000,
    is_fully_funded: false,
    payment_code: "TCDEP3A8F19C2B4",
    hold_until: iso(2026, 7, 5),
    deposit_date: iso(2026, 6, 28),
    status: "holding",
    note: "Cọc giữ chỗ 500k, dọn vào 5/7 đóng đủ 1 tháng (3.2tr)",
    contract_id: null,
  },
  {
    id: "d2",
    room_id: "r11",
    room_name: "P303",
    room_price: 3500000,
    facility_name: "Khu trọ Hạnh Phúc",
    tenant_name: "Vũ Minh Khôi",
    tenant_phone: "0983456789",
    type: "reservation",
    deposit_mode: "partial",
    amount: 500000,
    target_amount: 3500000,
    paid_amount: 0,
    qr_payable_amount: 500000,
    remaining_to_target: 3500000,
    is_fully_funded: false,
    payment_code: "TCDEP9C4A22E8B1",
    hold_until: iso(2026, 12, 22),
    deposit_date: iso(2026, 12, 16),
    status: "pending",
    note: "Chờ khách quét VietQR giữ chỗ 500k cho phòng P303",
    contract_id: null,
  },
];

const TENANTS = [
  { id: "t1", name: "Nguyễn Văn An", phone: "0901234567", email: "an.nguyen@gmail.com", id_card: "079096012345", address: "Quận 1, TP. Hồ Chí Minh", created_at: iso(2026, 1, 1) },
  { id: "t2", name: "Trần Thị Bình", phone: "0912345678", email: "binh.tran@gmail.com", id_card: "079096054321", address: "Quận 3, TP. Hồ Chí Minh", created_at: iso(2026, 2, 1) },
  { id: "t3", name: "Lê Văn Cường", phone: "0923456789", email: "cuong.le@gmail.com", id_card: "079096098765", address: "Bình Thạnh, TP. Hồ Chí Minh", created_at: iso(2026, 3, 15) },
  { id: "t4", name: "Phạm Thị Dung", phone: "0945678901", email: "dung.pham@gmail.com", id_card: "079096088888", address: "Thủ Đức, TP. Hồ Chí Minh", created_at: iso(2026, 4, 1) },
  { id: "t5", name: "Ngô Quốc Bảo", phone: "0961234567", email: "bao.ngo@gmail.com", id_card: "079096077777", address: "Bình Thạnh, TP. Hồ Chí Minh", created_at: iso(2026, 2, 1) },
  { id: "t6", name: "Hoàng Thị Lan", phone: "0972345678", email: "lan.hoang@gmail.com", id_card: "079096066666", address: "Gò Vấp, TP. Hồ Chí Minh", created_at: iso(2026, 5, 1) },
];

// 6-month transactions (income = rent + utilities, some expenses), utility-tagged.
function buildTransactions() {
  const txs: any[] = [];
  let id = 1;
  const months = [2, 3, 4, 5, 6, 7];
  for (const m of months) {
    const scale = 0.8 + (m - 2) * 0.06;
    txs.push({ id: `tx${id++}`, type: "income", amount: Math.round(12800000 * scale), description: "Tiền phòng các phòng", date: iso(2026, m, 6), wallet_id: "w2", wallet_name: "Quỹ nhà trọ", category_name: "Tiền phòng" });
    txs.push({ id: `tx${id++}`, type: "income", amount: Math.round(2100000 * scale), description: "Thu tiền điện", date: iso(2026, m, 6), wallet_id: "w2", wallet_name: "Quỹ nhà trọ", category_name: "Tiền điện" });
    txs.push({ id: `tx${id++}`, type: "income", amount: Math.round(520000 * scale), description: "Thu tiền nước", date: iso(2026, m, 6), wallet_id: "w2", wallet_name: "Quỹ nhà trọ", category_name: "Tiền nước" });
    txs.push({ id: `tx${id++}`, type: "income", amount: 350000, description: "Thu wifi", date: iso(2026, m, 6), wallet_id: "w2", wallet_name: "Quỹ nhà trọ", category_name: "Wifi" });
    txs.push({ id: `tx${id++}`, type: "expense", amount: Math.round(600000 * scale), description: "Chi phí điện nước đầu nguồn", date: iso(2026, m, 8), wallet_id: "w2", wallet_name: "Quỹ nhà trọ", category_name: "Vật tư" });
    if (m % 2 === 0) txs.push({ id: `tx${id++}`, type: "expense", amount: 450000, description: "Sửa chữa phòng", date: iso(2026, m, 12), wallet_id: "w2", wallet_name: "Quỹ nhà trọ", category_name: "Sửa chữa" });
  }
  // Concrete invoice payment transactions so /payments and invoice receipts reflect live collections
  txs.push({
    id: "tx_pay_p101_6",
    type: "income",
    amount: 3850000,
    description: "Thu tiền phòng P101 6/2026 · SePay tự đối soát",
    date: iso(2026, 6, 5),
    wallet_id: "w2",
    wallet_name: "Quỹ nhà trọ",
    category_name: "Tiền phòng",
    contract_id: "c1",
    source: "sepay",
  });
  txs.push({
    id: "tx_pay_p104_7",
    type: "income",
    amount: 1000000,
    description: "Thu tiền phòng P104 7/2026 · Chuyển khoản (1 phần)",
    date: iso(2026, 7, 4),
    wallet_id: "w2",
    wallet_name: "Quỹ nhà trọ",
    category_name: "Tiền phòng",
    contract_id: "c3",
    invoice_id: "inv3",
  });
  txs.push({
    id: "tx_pay_p101_7",
    type: "income",
    amount: 3920000,
    description: "Thu tiền phòng P101 7/2026 · SePay tự đối soát",
    date: iso(2026, 7, 5),
    wallet_id: "w2",
    wallet_name: "Quỹ nhà trọ",
    category_name: "Tiền phòng",
    contract_id: "c1",
    invoice_id: "inv1",
    source: "sepay",
  });
  txs.push({
    id: "tx_pay_p301_7",
    type: "income",
    amount: 4250000,
    description: "Thu tiền phòng P301 7/2026 · SePay tự đối soát",
    date: iso(2026, 7, 5),
    wallet_id: "w2",
    wallet_name: "Quỹ nhà trọ",
    category_name: "Tiền phòng",
    contract_id: "c6",
    invoice_id: "inv7",
    source: "sepay",
  });
  return txs.reverse();
}
const TRANSACTIONS = buildTransactions();

const DEMO_SETTINGS_STORAGE_KEY = "trocare.demoSettings";
const DEMO_TXS_STORAGE_KEY = "trocare.demoExtraTxs";
const DEMO_CONTRACTS_PATCH_KEY = "trocare.demoContractsPatch";

function readDemoContractsPatch(): Record<string, any> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(DEMO_CONTRACTS_PATCH_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeDemoContractPatch(id: string, patch: any) {
  if (typeof window === "undefined") return;
  try {
    const current = readDemoContractsPatch();
    current[id] = { ...(current[id] || {}), ...patch };
    localStorage.setItem(DEMO_CONTRACTS_PATCH_KEY, JSON.stringify(current));
  } catch {}
}

function getAllContracts() {
  const patches = readDemoContractsPatch();
  const existingIds = new Set(CONTRACTS.map((c) => c.id));
  const merged = CONTRACTS.map((c) => (patches[c.id] ? { ...c, ...patches[c.id] } : c));
  Object.entries(patches).forEach(([id, data]) => {
    if (!existingIds.has(id) && data?.id) merged.unshift(data);
  });
  return merged;
}

const DEFAULT_SETTINGS: Array<{ key: string; value: any; type?: string; category?: string }> = [
  { key: "bank_name_1", value: "ACB", type: "string", category: "payment" },
  { key: "bank_account_1", value: "252369089", type: "string", category: "payment" },
  { key: "bank_owner_1", value: "NGUYEN DINH HA NAM", type: "string", category: "payment" },
  { key: "bank_qr_static_url", value: "", type: "string", category: "payment" },
  { key: "invoice_due_day", value: 5, type: "number", category: "overdue" },
  { key: "monthly_cost_reminder_enabled", value: true, type: "boolean", category: "monthly_costs" },
  { key: "monthly_cost_reminder_day", value: 5, type: "number", category: "monthly_costs" },
  { key: "monthly_cost_lock_enabled", value: true, type: "boolean", category: "monthly_costs" },
  { key: "monthly_cost_ping_sound", value: false, type: "boolean", category: "monthly_costs" },
  { key: "monthly_cost_completed_periods", value: JSON.stringify(["2026-11"]), type: "string", category: "monthly_costs" },
  {
    key: "monthly_cost_fixed_items",
    value: JSON.stringify([
      { id: "fixed-wifi", name: "Phí Internet / Wifi", kind: "wifi", amount: 350000, enabled: true },
      { id: "fixed-trash", name: "Phí Rác / Vệ sinh môi trường", kind: "trash", amount: 120000, enabled: true },
      { id: "fixed-police", name: "Phí công an / tạm trú", kind: "police", amount: 400000, enabled: true },
    ]),
    type: "string",
    category: "monthly_costs",
  },
];

function getDemoSettingsList() {
  const merged = new Map<string, { key: string; value: any; type?: string; category?: string }>();
  DEFAULT_SETTINGS.forEach((s) => merged.set(s.key, { ...s }));
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(DEMO_SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((item: any) => {
            if (item?.key) merged.set(item.key, item);
          });
        }
      }
    } catch {}
  }
  return Array.from(merged.values());
}

function saveDemoSettingsList(updates: Array<{ key: string; value: any; type?: string; category?: string }>) {
  const current = new Map<string, any>();
  getDemoSettingsList().forEach((s) => current.set(s.key, s));
  updates.forEach((u) => {
    if (u?.key) {
      current.set(u.key, { ...(current.get(u.key) || {}), ...u });
    }
  });
  const next = Array.from(current.values());
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(DEMO_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
}

function getAllTransactions() {
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(DEMO_TXS_STORAGE_KEY);
      if (raw) {
        const extra = JSON.parse(raw);
        if (Array.isArray(extra) && extra.length > 0) {
          return [...extra, ...TRANSACTIONS];
        }
      }
    } catch {}
  }
  return TRANSACTIONS;
}

function appendDemoTransaction(tx: any) {
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(DEMO_TXS_STORAGE_KEY);
      const prev = raw ? JSON.parse(raw) : [];
      const next = [tx, ...(Array.isArray(prev) ? prev : [])];
      localStorage.setItem(DEMO_TXS_STORAGE_KEY, JSON.stringify(next));
      return;
    } catch {}
  }
  TRANSACTIONS.unshift(tx);
}

const BANK_CONFIG = { bank_id: "ACB", account_no: "252369089", account_name: "NGUYEN DINH HA NAM", qr_uri: null };

const ALL_PERMISSIONS = [
  "invoice.view", "invoice.create", "invoice.delete", "payment.create",
  "room.view", "room.manage", "tenant.view", "contract.view", "contract.manage",
  "transaction.view", "transaction.create", "report.view", "feedback.view", "settings.manage",
];

function dashboardInit() {
  return {
    boardingHouses: FACILITIES,
    rooms: ROOMS,
    wallets: WALLETS,
    transactions: getAllTransactions(),
    invoices: INVOICES,
    settings: Object.fromEntries(getDemoSettingsList().map((s) => [s.key, s.value])),
  };
}

// Derived from the same mock rows the other screens use, so the dashboard tells
// the same story as the invoice and room lists instead of showing stray numbers.
function dashboardSummary(search: URLSearchParams) {
  const month = Number(search.get("month")) || new Date().getMonth() + 1;
  const year = Number(search.get("year")) || new Date().getFullYear();
  const facilityId = search.get("facilityId");

  const rooms = facilityId ? ROOMS.filter((r) => r.boarding_house_id === facilityId) : ROOMS;
  const roomIds = new Set(rooms.map((r) => r.id));
  const invoices = INVOICES.filter((i) => roomIds.has(i.room_id));

  const billed = invoices.reduce((sum, i) => sum + Number(i.total_amount || 0), 0);
  const collected = invoices.reduce((sum, i) => sum + Number(i.paid_amount || 0), 0);
  const receivable = Math.max(0, billed - collected);
  const overdueInvoices = invoices.filter((i) => i.status !== "paid");
  const overdue = overdueInvoices.reduce(
    (sum, i) => sum + Math.max(0, Number(i.total_amount || 0) - Number(i.paid_amount || 0)),
    0,
  );
  const allTxs = getAllTransactions();
  const expense = allTxs.filter((t) => t.type === "expense").reduce(
    (sum, t) => sum + Number(t.amount || 0),
    0,
  );
  const profit = collected - expense;

  const occupied = rooms.filter((r) => r.status === "occupied").length;
  const maintenance = rooms.filter((r) => r.status === "maintenance").length;
  const reserved = rooms.filter((r) => r.status === "reserved").length;
  const vacant = rooms.filter((r) => r.status === "vacant").length;
  const expiringContracts = CONTRACTS.filter((c) => {
    if (!roomIds.has(c.room_id) || !c.end_date) return false;
    const days = Math.ceil((new Date(c.end_date).getTime() - Date.now()) / 86400000);
    return days >= 0 && days <= 30;
  }).length;

  return {
    period: { month, year },
    facilities: FACILITIES.map((f) => ({ id: f.id, name: f.name })),
    scope: { facilityId: facilityId || null },
    totals: {
      billed,
      collected,
      receivable,
      overdue,
      notDue: Math.max(0, receivable - overdue),
      expense,
      overdueCount: overdueInvoices.length,
      averageOverdueDays: overdueInvoices.length > 0 ? 14 : 0,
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
    facilitiesPerformance: FACILITIES.map((f) => {
      const fRooms = ROOMS.filter((r) => r.boarding_house_id === f.id);
      const fRoomIds = new Set(fRooms.map((r) => r.id));
      const fInvoices = INVOICES.filter((i) => fRoomIds.has(i.room_id));
      const fBilled = fInvoices.reduce((s, i) => s + Number(i.total_amount || 0), 0);
      const fCollected = fInvoices.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
      const fOccupied = fRooms.filter((r) => r.status === "occupied").length;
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
      allTxs
        .filter((t: any) => t.type === "expense")
        .forEach((t: any) => {
          const name = t.category_name || "Chi phí khác";
          grouped.set(name, (grouped.get(name) || 0) + Number(t.amount || 0));
        });
      const rows = Array.from(grouped.entries()).map(([name, amount]) => ({ name, amount }));
      return rows.length > 0 ? rows : [{ name: "Điện nước", amount: Math.round(expense * 0.45) }];
    })(),
  };
}

function cashflowSummary(search: URLSearchParams) {
  const months = Math.min(18, Math.max(1, Number(search.get("months")) || 12));
  const now = new Date();
  // Mirror the real endpoint: the window ends at the requested period, not at
  // today, so navigating the dashboard back in time behaves the same in demo.
  const endMonth = Number(search.get("endMonth"));
  const endYear = Number(search.get("endYear"));
  const endMonthIndex = endMonth >= 1 && endMonth <= 12 ? endMonth - 1 : now.getMonth();
  const endFullYear = endYear >= 2000 ? endYear : now.getFullYear();
  const allTxs = getAllTransactions();
  const result = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(endFullYear, endMonthIndex - i, 1);
    const income = allTxs.filter(
      (t) =>
        t.type === "income" &&
        new Date(t.date).getMonth() === d.getMonth() &&
        new Date(t.date).getFullYear() === d.getFullYear(),
    ).reduce((s, t) => s + Number(t.amount || 0), 0);
    const expense = allTxs.filter(
      (t) =>
        t.type === "expense" &&
        new Date(t.date).getMonth() === d.getMonth() &&
        new Date(t.date).getFullYear() === d.getFullYear(),
    ).reduce((s, t) => s + Number(t.amount || 0), 0);
    result.push({
      month: d.getMonth() + 1,
      year: d.getFullYear(),
      income,
      expense,
      profit: income - expense,
    });
  }
  return { months: result };
}

let PAYMENT_CHANNELS: any[] = [
  {
    id: "pc1",
    displayName: "VietQR MB Bank (Mặc định)",
    display_name: "VietQR MB Bank (Mặc định)",
    bankName: "MB Bank",
    accountNo: "1234567890",
    accountName: "NGUYEN DINH HA NAM",
    isDefault: true,
    is_default: true,
    enabled: true,
  }
];

// Resolve a mock JSON payload for a given API path. Returns null if unhandled
// (caller falls back to an empty { data: [] }).
export function resolveDemoPayload(pathname: string, method: string, search: URLSearchParams, body?: any): any {
  const p = pathname;
  const isGet = method === "GET";

  if (p === "/auth/me") return DEMO_USER;
  if (p === "/owner/permissions") return { permissions: ALL_PERMISSIONS };
  if (p === "/owner/dashboard-init") return dashboardInit();
  if (p === "/owner/dashboard-summary") return dashboardSummary(search);
  if (p === "/owner/cashflow-summary") return cashflowSummary(search);
  if (p === "/owner/boarding-houses") return { data: FACILITIES };
  if (p.startsWith("/owner/boarding-houses/") && p.includes("/blocks")) {
    const parts = p.split("/");
    const bhId = parts[3];
    if (isGet) return { data: BLOCKS.filter((b) => b.boarding_house_id === bhId) };
    if (method === "POST") {
      const created = { id: `b_${Date.now()}`, boarding_house_id: bhId, name: body?.name || "Dãy mới" };
      BLOCKS.push(created);
      return { data: created };
    }
    return { data: { ok: true } };
  }
  if (p.startsWith("/owner/boarding-houses/") && p.endsWith("/rooms")) {
    const parts = p.split("/");
    const bhId = parts[3];
    const rooms = bhId ? ROOMS.filter((r) => r.boarding_house_id === bhId) : ROOMS;
    return { data: rooms };
  }
  if (p === "/owner/rooms" || p === "/rental/rooms") {
    const bh = search.get("buildingId") || search.get("boardingHouseId") || search.get("facility_id") || search.get("facilityId");
    const rooms = bh ? ROOMS.filter((r) => r.boarding_house_id === bh) : ROOMS;
    return { data: rooms };
  }
  if (p === "/rental/services") return { data: SERVICES };
  if (p === "/wallets") return { data: WALLETS };
  if (p === "/categories") return { data: CATEGORIES };
  if (p === "/rental/contracts") {
    if (method === "POST") {
      const room = ROOMS.find((r) => r.id === body?.roomId);
      const tenant = TENANTS.find((t) => t.id === body?.tenantId);
      const created = {
        id: `c_demo_${Date.now()}`,
        room_id: body?.roomId || "r5",
        boarding_house_id: room?.boarding_house_id || "f1",
        room_name: room?.name || "P105",
        room_price: room?.price || Number(body?.rentAmount || 3000000),
        has_ac: Boolean(room?.has_ac),
        tenant_id: body?.tenantId || "t1",
        tenant_name: tenant?.name || "Khách thuê mới",
        tenant_phone: tenant?.phone || "",
        tenant_email: tenant?.email || "",
        tenant_id_card: tenant?.id_card || "",
        start_date: body?.startDate || new Date().toISOString().slice(0, 10),
        end_date: body?.endDate || null,
        rent_amount: Number(body?.rentAmount || room?.price || 3000000),
        deposit: Number(body?.deposit || 0),
        deposit_amount: Number(body?.deposit || 0),
        billing_day: Number(body?.billingDay || 5),
        num_people: Number(body?.occupantCount || 1),
        occupant_count: Number(body?.occupantCount || 1),
        co_tenants: Array.isArray(body?.coTenants) ? body.coTenants : [],
        note: body?.note || "",
        status: "active",
        applied_services_snapshot: DEFAULT_APPLIED_SERVICES,
      };
      writeDemoContractPatch(created.id, created);
      return { data: created };
    }
    return { data: getAllContracts() };
  }
  if (p.startsWith("/rental/contracts/") && p.endsWith("/settlement-preview")) {
    const contract: any = getAllContracts().find((c) => c.id === p.split("/")[3]);
    const moveOutDate = search.get("endDate") || new Date().toISOString().slice(0, 10);
    const [year, month, day] = moveOutDate.split("-").map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const monthlyRent = Number(contract?.rent_amount || 3500000);
    return {
      data: {
        moveOutDate,
        deposit: Number(contract?.deposit_amount ?? contract?.deposit ?? monthlyRent),
        rent: { alreadyInvoiced: true, monthlyRent, daysInMonth, stayedDays: day, fromDate: `${moveOutDate.slice(0, 8)}01`, proratedAmount: Math.round((monthlyRent / daysInMonth) * day), invoicedAmount: monthlyRent },
        meters: {
          electricity: { name: "Tiền điện", unit: "kWh", unitPrice: 3500, lastReading: 1284 },
          water: { name: "Tiền nước", unit: "m³", unitPrice: 15000, lastReading: 312 },
        },
        services: [
          { key: "wifi", name: "Wifi", type: "per_room", monthlyAmount: 100000, proratedAmount: Math.round((100000 / daysInMonth) * day), invoicedAmount: 100000 },
          { key: "rac", name: "Rác", type: "per_room", monthlyAmount: 36500, proratedAmount: Math.round((36500 / daysInMonth) * day), invoicedAmount: 0 },
          { key: "nuoc", name: "Nước", type: "per_person", monthlyAmount: 100000, proratedAmount: Math.round((100000 / daysInMonth) * day), invoicedAmount: 0 },
        ],
        unpaidInvoices: [{ id: "demo-unpaid", month, year, remaining: monthlyRent + 100000 }],
        periodInvoice: { id: "demo-unpaid", month, year },
      },
    };
  }
  if (p.startsWith("/rental/contracts/") && p.endsWith("/terminate")) return { ok: true, message: "Trả phòng thành công" };
  if (p.startsWith("/rental/contracts/")) {
    const id = p.split("/").pop() || "";
    const existing = getAllContracts().find((c) => c.id === id);
    if (method === "PATCH" && existing) {
      const updated = {
        ...existing,
        ...(body?.tenantName !== undefined ? { tenant_name: body.tenantName } : {}),
        ...(body?.tenantPhone !== undefined ? { tenant_phone: body.tenantPhone } : {}),
        ...(body?.tenantEmail !== undefined ? { tenant_email: body.tenantEmail } : {}),
        ...(body?.tenantIdCard !== undefined ? { tenant_id_card: body.tenantIdCard } : {}),
        ...(body?.startDate !== undefined ? { start_date: body.startDate } : {}),
        ...(body?.endDate !== undefined ? { end_date: body.endDate } : {}),
        ...(body?.deposit !== undefined ? { deposit: Number(body.deposit), deposit_amount: Number(body.deposit) } : {}),
        ...(body?.occupantCount !== undefined ? { occupant_count: Number(body.occupantCount), num_people: Number(body.occupantCount) } : {}),
        ...(body?.note !== undefined ? { note: body.note } : {}),
        ...(body?.coTenants !== undefined ? { co_tenants: body.coTenants } : {}),
      };
      writeDemoContractPatch(id, updated);
      const room = ROOMS.find((r) => r.id === updated.room_id);
      if (room && body?.occupantCount !== undefined) {
        (room as any).num_people = Number(body.occupantCount);
      }
      return { data: updated };
    }
    return { data: existing || null };
  }
  if (p === "/rental/deposits") {
    if (isGet) return { data: DEPOSITS };
    if (method === "POST") {
      const room = ROOMS.find((r) => r.id === body?.roomId);
      const amount = Number(body?.amount || 500000);
      const depositMode = body?.depositMode || "full";
      const targetAmount = depositMode === "partial" ? Math.max(amount, Number(body?.targetAmount || room?.price || amount)) : amount;
      const collectNow = Boolean(body?.collectNow);
      const paidAmount = collectNow ? amount : 0;
      const code = `TCDEP${Math.random().toString(16).slice(2, 12).toUpperCase()}`;
      const qrPayable = Math.max(0, amount - paidAmount);
      const newDep = {
        id: `d_${Date.now()}`,
        room_id: body?.roomId || "r5",
        room_name: room?.name || "P105",
        room_price: room?.price || 3000000,
        facility_name: FACILITIES.find((f) => f.id === room?.boarding_house_id)?.name || "Dãy trọ Minh Anh",
        tenant_name: body?.tenantName || "Khách đặt cọc",
        tenant_phone: body?.tenantPhone || "",
        type: "reservation",
        deposit_mode: depositMode,
        amount,
        target_amount: targetAmount,
        paid_amount: paidAmount,
        qr_payable_amount: qrPayable,
        remaining_to_target: Math.max(0, targetAmount - paidAmount),
        is_fully_funded: paidAmount >= targetAmount,
        payment_code: code,
        hold_until: body?.holdUntil || null,
        deposit_date: body?.depositDate || new Date().toISOString().slice(0, 10),
        status: collectNow ? "holding" : "pending",
        note: body?.note || "",
        contract_id: null,
        payment: {
          account: { bankId: "ACB", accountNo: "252369089", accountName: "NGUYEN DINH HA NAM", provider: "sepay", staticQrUrl: null },
          amount: qrPayable,
          content: code,
          qrUrl:
            qrPayable > 0
              ? `https://img.vietqr.io/image/ACB-252369089-compact2.png?amount=${qrPayable}&addInfo=${code}&accountName=NGUYEN+DINH+HA+NAM`
              : null,
        },
        payment_channel: { bankId: "ACB", accountNo: "252369089", accountName: "NGUYEN DINH HA NAM", provider: "sepay" },
        transactions: collectNow
          ? [{ id: `tx_dep_${Date.now()}`, amount, date: body?.depositDate || new Date().toISOString().slice(0, 10), description: "Thu tiền cọc giữ chỗ", wallet_name: "Quỹ nhà trọ" }]
          : [],
      };
      DEPOSITS.unshift(newDep);
      if (room) {
        (room as any).status = "reserved";
        (room as any).reservation_deposit_id = newDep.id;
        (room as any).reservation_tenant_name = newDep.tenant_name;
        (room as any).reservation_amount = amount;
        (room as any).reservation_paid_amount = paidAmount;
        (room as any).reservation_target_amount = targetAmount;
        (room as any).reservation_status = collectNow ? "active" : "pending";
      }
      return { data: newDep };
    }
  }
  if (p.startsWith("/rental/deposits/")) {
    const parts = p.split("/");
    const depId = parts[3];
    const dep = DEPOSITS.find((d) => d.id === depId);
    if (!dep) return { data: null };
    const attachDemoPayment = (d: any) => {
      const qrPayable =
        d.status === "cancelled" || d.status === "forfeited" || d.status === "transferred" || d.status === "refunded"
          ? 0
          : Math.max(0, Number(d.amount || 0) - Number(d.paid_amount || 0));
      const code = d.payment_code || "TCDEP3A8F19C2B4";
      return {
        ...d,
        qr_payable_amount: qrPayable,
        remaining_to_target: Math.max(0, Number(d.target_amount || d.amount || 0) - Number(d.paid_amount || 0)),
        is_fully_funded: Number(d.paid_amount || 0) >= Number(d.target_amount || d.amount || 0),
        payment: {
          account: { bankId: "ACB", accountNo: "252369089", accountName: "NGUYEN DINH HA NAM", provider: "sepay", staticQrUrl: null },
          amount: qrPayable,
          content: code,
          qrUrl:
            qrPayable > 0
              ? `https://img.vietqr.io/image/ACB-252369089-compact2.png?amount=${qrPayable}&addInfo=${code}&accountName=NGUYEN+DINH+HA+NAM`
              : null,
        },
        payment_channel: { bankId: "ACB", accountNo: "252369089", accountName: "NGUYEN DINH HA NAM", provider: "sepay" },
        transactions: d.transactions || (Number(d.paid_amount || 0) > 0 ? [{ id: "tx_demo_dep", amount: d.paid_amount, date: d.deposit_date, description: "Thu tiền cọc giữ chỗ · SePay", wallet_name: "Quỹ nhà trọ" }] : []),
      };
    };
    if (isGet) return { data: attachDemoPayment(dep) };
    if (p.endsWith("/request-topup") && method === "POST") {
      dep.amount = Number(dep.target_amount || dep.room_price || dep.amount);
      dep.payment_code = dep.payment_code || `TCDEP${Math.random().toString(16).slice(2, 12).toUpperCase()}`;
      return { data: attachDemoPayment(dep) };
    }
    if (p.endsWith("/pay") && method === "POST") {
      const add = Number(body?.amount || Math.max(0, dep.amount - (dep.paid_amount || 0)));
      dep.paid_amount = Number(dep.paid_amount || 0) + add;
      dep.status = "holding";
      const room = ROOMS.find((r) => r.id === dep.room_id);
      if (room) {
        (room as any).reservation_paid_amount = dep.paid_amount;
        (room as any).reservation_status = "active";
      }
      return { data: attachDemoPayment(dep) };
    }
    if (p.endsWith("/forfeit") && method === "POST") {
      dep.status = Number(dep.paid_amount || 0) > 0 ? "forfeited" : "cancelled";
      const room = ROOMS.find((r) => r.id === dep.room_id);
      if (room) {
        (room as any).status = "vacant";
        (room as any).reservation_deposit_id = null;
      }
      return { data: attachDemoPayment(dep), message: "Đã ghi nhận khách bỏ cọc." };
    }
    if (method === "PATCH") {
      if (body?.status) dep.status = body.status;
      if (body?.note !== undefined) dep.note = body.note;
      return { data: attachDemoPayment(dep) };
    }
  }
  if (p === "/rental/tenants") return { data: TENANTS };
  if (p === "/bank-config") return { data: BANK_CONFIG };
  if (p === "/bank-config/static-qr" && method === "POST") {
    // Demo keeps the image locally as a data URL instead of uploading it.
    const url = String(body?.fileUrl || "");
    saveDemoSettingsList([{ key: "static_qr_image_url", value: url, type: "string", category: "payment" }]);
    return { data: { url } };
  }

  // Payment channels route handlers
  if (p === "/payment-channels") {
    if (method === "GET") {
      return { data: PAYMENT_CHANNELS };
    }
    if (method === "POST") {
      const newChan = {
        id: `pc_${Date.now()}`,
        displayName: body?.displayName || "Kênh thanh toán mới",
        display_name: body?.displayName || "Kênh thanh toán mới",
        bankName: body?.bankName || "MB Bank",
        accountNo: body?.accountNo || "",
        accountName: body?.accountName || "",
        isDefault: body?.isDefault || false,
        is_default: body?.isDefault || false,
        enabled: true,
      };
      if (newChan.isDefault) {
        PAYMENT_CHANNELS.forEach(c => {
          c.isDefault = false;
          c.is_default = false;
        });
      }
      PAYMENT_CHANNELS.push(newChan);
      return { success: true, data: newChan };
    }
  }

  if (p.startsWith("/payment-channels/")) {
    const id = p.split("/").pop();
    if (method === "PATCH" || method === "PUT") {
      const channel = PAYMENT_CHANNELS.find(c => c.id === id);
      if (channel) {
        Object.assign(channel, body);
        if (body.isDefault) {
          PAYMENT_CHANNELS.forEach(c => {
            if (c.id !== id) {
              c.isDefault = false;
              c.is_default = false;
            } else {
              c.isDefault = true;
              c.is_default = true;
            }
          });
        }
        return { success: true, data: channel };
      }
    }
    if (method === "DELETE") {
      PAYMENT_CHANNELS = PAYMENT_CHANNELS.filter(c => c.id !== id);
      return { success: true };
    }
  }

  if (p === "/owner/settings") {
    if (method === "POST" && Array.isArray(body?.settings)) {
      const updated = saveDemoSettingsList(body.settings);
      return { ok: true, data: updated };
    }
    return { data: getDemoSettingsList() };
  }
  if (p === "/owner/utilities") {
    const year = Number(search.get("year")) || new Date().getFullYear();
    const facilityId = search.get("facilityId") || null;
    const extraUtilityBills = getAllTransactions()
      .filter((t: any) => t.type === "expense" && (t.metadata?.utility === "electricity" || t.metadata?.utility === "water"))
      .filter((t: any) => Number(t.metadata?.year || new Date(t.date).getFullYear()) === year)
      .filter((t: any) => !facilityId || !t.metadata?.facilityId || t.metadata.facilityId === facilityId)
      .map((t: any) => ({
        id: t.id,
        utility: t.metadata.utility,
        month: Number(t.metadata.month || new Date(t.date).getMonth() + 1),
        year: Number(t.metadata.year || year),
        amount: Number(t.amount || 0),
        usage: t.metadata.usage ?? null,
        date: t.date,
        description: t.description,
        walletId: t.wallet_id,
        walletName: t.wallet_name || "Quỹ nhà trọ",
        facilityId: t.metadata.facilityId || null,
        source: "recorded",
      }));
    const months = [5, 6, 7].map((m) => {
      const elecRev = m === 7 ? 1162000 : m === 6 ? 980000 : 910000;
      const elecUsage = Math.round(elecRev / 3500);
      const elecExp = m === 7 ? 995000 : m === 6 ? 860000 : 810000;
      const elecExpUsage = Math.round(elecUsage * 1.03);
      const waterRev = m === 7 ? 360000 : m === 6 ? 300000 : 285000;
      const waterUsage = Math.round(waterRev / 15000);
      const waterExp = m === 7 ? 290000 : m === 6 ? 255000 : 240000;
      const waterExpUsage = waterUsage;
      return {
        month: m,
        electricity: { revenue: elecRev, usage: elecUsage, invoices: 4, expense: elecExp, expenseUsage: elecExpUsage, profit: elecRev - elecExp },
        water: { revenue: waterRev, usage: waterUsage, invoices: 4, expense: waterExp, expenseUsage: waterExpUsage, profit: waterRev - waterExp },
        profit: elecRev - elecExp + (waterRev - waterExp),
      };
    });
    // Merge newly recorded utility months (e.g. current month 12) into the P&L table
    for (const bill of extraUtilityBills) {
      let row = months.find((r) => r.month === bill.month);
      if (!row) {
        row = {
          month: bill.month,
          electricity: { revenue: 0, usage: 0, invoices: 0, expense: 0, expenseUsage: 0, profit: 0 },
          water: { revenue: 0, usage: 0, invoices: 0, expense: 0, expenseUsage: 0, profit: 0 },
          profit: 0,
        };
        months.push(row);
      }
      const bucket = bill.utility === "electricity" ? row.electricity : row.water;
      bucket.expense += bill.amount;
      bucket.expenseUsage += Number(bill.usage || 0);
      bucket.profit = bucket.revenue - bucket.expense;
      row.profit = row.electricity.profit + row.water.profit;
    }
    months.sort((a, b) => b.month - a.month);
    const sumFig = (kind: "electricity" | "water") =>
      months.reduce(
        (acc, row) => ({
          revenue: acc.revenue + row[kind].revenue,
          usage: acc.usage + row[kind].usage,
          invoices: acc.invoices + row[kind].invoices,
          expense: acc.expense + row[kind].expense,
          expenseUsage: acc.expenseUsage + row[kind].expenseUsage,
          profit: acc.profit + row[kind].profit,
        }),
        { revenue: 0, usage: 0, invoices: 0, expense: 0, expenseUsage: 0, profit: 0 },
      );
    const elecTotal = sumFig("electricity");
    const waterTotal = sumFig("water");
    return {
      data: {
        year,
        facilityId,
        months,
        totals: { electricity: elecTotal, water: waterTotal, profit: elecTotal.profit + waterTotal.profit },
        bills: [
          ...extraUtilityBills,
          { id: "ub1", utility: "electricity", month: 7, year, amount: 995000, usage: 342, date: iso(year, 7, 10), description: `Tiền điện tháng 7/${year} – EVN`, walletId: "w2", walletName: "Quỹ nhà trọ", facilityId: "f1", source: "recorded" },
          { id: "ub2", utility: "water", month: 7, year, amount: 290000, usage: 24, date: iso(year, 7, 11), description: `Tiền nước tháng 7/${year} – SAWACO`, walletId: "w2", walletName: "Quỹ nhà trọ", facilityId: "f1", source: "recorded" },
          { id: "ub3", utility: "electricity", month: 6, year, amount: 860000, usage: 288, date: iso(year, 6, 10), description: `Tiền điện tháng 6/${year} – EVN`, walletId: "w2", walletName: "Quỹ nhà trọ", facilityId: "f1", source: "matched" },
          { id: "ub4", utility: "water", month: 6, year, amount: 255000, usage: 20, date: iso(year, 6, 11), description: `Tiền nước tháng 6/${year} – SAWACO`, walletId: "w2", walletName: "Quỹ nhà trọ", facilityId: "f1", source: "recorded" },
          { id: "ub5", utility: "electricity", month: 5, year, amount: 810000, usage: 268, date: iso(year, 5, 10), description: `Tiền điện tháng 5/${year} – EVN`, walletId: "w2", walletName: "Quỹ nhà trọ", facilityId: "f1", source: "recorded" },
          { id: "ub6", utility: "water", month: 5, year, amount: 240000, usage: 19, date: iso(year, 5, 11), description: `Tiền nước tháng 5/${year} – SAWACO`, walletId: "w2", walletName: "Quỹ nhà trọ", facilityId: "f1", source: "recorded" },
        ],
      },
    };
  }
  if (p === "/owner/feedback") return { data: [] };
  if (p === "/owner/simulate-upgrade") return { success: true };
  if (p === "/me/profile") return { success: true, user: DEMO_USER, profile: null };
  if (p === "/invoices") {
    if (method === "POST") {
      const contract = CONTRACTS.find((c) => c.id === body?.contractId) || CONTRACTS[0];
      const created = {
        id: `inv_demo_${Date.now()}`,
        room_id: contract.room_id,
        contract_id: contract.id,
        room_name: contract.room_name,
        tenant_name: contract.tenant_name,
        tenant_phone: contract.tenant_phone,
        month: body?.month || 7,
        year: body?.year || 2026,
        room_fee: contract.rent_amount,
        total_amount: contract.rent_amount + 490000,
        paid_amount: 0,
        status: "sent",
        elec_old: body?.elecOld ?? 1280,
        elec_new: body?.elecNew ?? 1360,
        water_old: body?.waterOld ?? 51,
        water_new: body?.waterNew ?? 57,
        payment_code: `TCINV${contract.room_name}`,
        payment_channel: PAYMENT_CHANNEL,
        items: mkItems(280000, 90000),
      };
      INVOICES.unshift(created);
      return { data: created };
    }
    const month = Number(search.get("month"));
    const year = Number(search.get("year"));
    let list = INVOICES;
    if (month && year) {
      list = INVOICES.filter((i) => (i.month === month && i.year === year) || (i.paid_amount < i.total_amount && (i.year < year || (i.year === year && i.month < month))));
    }
    return { data: list };
  }
  if (p === "/invoices/previous-debt") {
    return { data: 0, sources: [] };
  }
  if (p === "/invoices/preview" || p === "/invoices/preview-bulk") {
    const buildDraft = (inp: any) => {
      const contract: any = CONTRACTS.find((c) => c.id === inp?.contractId) || CONTRACTS[0];
      const lastInv = INVOICES.find((i) => i.contract_id === contract.id);
      const elecOld = inp?.elecOld ?? lastInv?.elec_new ?? 1280;
      const elecNew = inp?.elecNew ?? elecOld + 75;
      const waterOld = inp?.waterOld ?? lastInv?.water_new ?? 51;
      const waterNew = inp?.waterNew ?? waterOld + 6;
      const elecUsage = Math.max(0, Number(elecNew) - Number(elecOld));
      const waterUsage = Math.max(0, Number(waterNew) - Number(waterOld));
      const excluded = new Set<string>(Array.isArray(inp?.excludeServiceIds) ? inp.excludeServiceIds : []);
      const skipRent = Boolean(inp?.skipRent);
      const rentAmount = skipRent ? 0 : Number(contract.rent_amount || 3500000);

      const lines: any[] = [
        {
          key: "svc-s1",
          kind: "electricity",
          serviceId: "s1",
          name: "Tiền điện",
          detail: `${elecUsage} kWh × 3.500 ₫`,
          amount: excluded.has("s1") ? 0 : elecUsage * 3500,
          fullAmount: elecUsage * 3500,
          skipped: excluded.has("s1"),
          metered: true,
          unitPrice: 3500,
          quantity: elecUsage,
          startReading: Number(elecOld),
          endReading: Number(elecNew),
          usageValue: elecUsage,
          unit: "kWh",
        },
        {
          key: "svc-s2",
          kind: "water",
          serviceId: "s2",
          name: "Tiền nước",
          detail: `${waterUsage} m³ × 15.000 ₫`,
          amount: excluded.has("s2") ? 0 : waterUsage * 15000,
          fullAmount: waterUsage * 15000,
          skipped: excluded.has("s2"),
          metered: true,
          unitPrice: 15000,
          quantity: waterUsage,
          startReading: Number(waterOld),
          endReading: Number(waterNew),
          usageValue: waterUsage,
          unit: "m³",
        },
        {
          key: "svc-s3",
          kind: "service",
          serviceId: "s3",
          name: "Wifi / Mạng",
          detail: "Cố định hàng tháng",
          amount: excluded.has("s3") ? 0 : 100000,
          fullAmount: 100000,
          skipped: excluded.has("s3"),
          metered: false,
          unitPrice: 100000,
          quantity: 1,
          startReading: null,
          endReading: null,
          usageValue: null,
          unit: "tháng",
        },
        {
          key: "svc-s4",
          kind: "service",
          serviceId: "s4",
          name: "Tiền rác",
          detail: "Theo phòng",
          amount: excluded.has("s4") ? 0 : 20000,
          fullAmount: 20000,
          skipped: excluded.has("s4"),
          metered: false,
          unitPrice: 20000,
          quantity: 1,
          startReading: null,
          endReading: null,
          usageValue: null,
          unit: "phòng",
        },
      ];
      const extras = Array.isArray(inp?.extraItems) ? inp.extraItems : [];
      extras.forEach((ex: any, idx: number) => {
        const amt = Number(ex?.amount || 0);
        lines.push({
          key: `extra-${idx}`,
          kind: "extra",
          serviceId: null,
          name: ex?.name || "Phí phát sinh",
          detail: ex?.detail || "",
          amount: amt,
          fullAmount: amt,
          skipped: false,
          metered: false,
          unitPrice: amt,
          quantity: 1,
          startReading: null,
          endReading: null,
          usageValue: null,
          unit: null,
        });
      });

      const serviceTotal = lines.reduce((sum, l) => sum + (l.skipped ? 0 : l.amount), 0);
      const chargesTotal = rentAmount + serviceTotal;
      return {
        month: Number(inp?.month) || new Date().getMonth() + 1,
        year: Number(inp?.year) || new Date().getFullYear(),
        rent: {
          monthly: Number(contract.rent_amount || 3500000),
          fullAmount: Number(contract.rent_amount || 3500000),
          amount: rentAmount,
          skipped: skipRent,
          proration: null,
        },
        lines,
        serviceTotal,
        chargesTotal,
        previousDebt: 0,
        previousCredit: 0,
        creditLeftover: 0,
        total: chargesTotal,
        mergeSources: [],
        mergeApplied: false,
        readings: { elecOld: Number(elecOld), elecNew: Number(elecNew), waterOld: Number(waterOld), waterNew: Number(waterNew) },
        electricity: { configured: true, metered: true },
        water: { configured: true, metered: true },
      };
    };
    if (p === "/invoices/preview-bulk") {
      const list = Array.isArray(body?.invoices) ? body.invoices : [];
      return { data: list.map((inp: any) => ({ contractId: inp.contractId ?? null, roomId: inp.roomId ?? null, draft: buildDraft(inp) })) };
    }
    return { data: buildDraft(body) };
  }
  if (p.startsWith("/invoices/history/")) {
    const cid = p.split("/").pop();
    return { data: INVOICES.filter((i) => i.contract_id === cid) };
  }
  if (p.startsWith("/invoices/")) {
    const id = p.split("/").pop();
    return { data: INVOICES.find((i) => i.id === id) || null };
  }
  if (p === "/transactions") {
    if (method === "POST") {
      const wallet = WALLETS.find((w) => w.id === body?.walletId) || WALLETS[1] || WALLETS[0];
      const cat = CATEGORIES.find((c) => c.id === body?.categoryId);
      const inferredCategoryName =
        cat?.name ||
        (body?.metadata?.utility === "electricity"
          ? "Điện đầu nguồn"
          : body?.metadata?.utility === "water"
          ? "Nước đầu nguồn"
          : body?.metadata?.costKind === "wifi"
          ? "Wifi / Internet"
          : body?.metadata?.costKind === "trash"
          ? "Rác / Vệ sinh"
          : body?.metadata?.costKind === "police" || body?.metadata?.costKind === "other"
          ? "Chi phí khác (Công an...)"
          : body?.type === "expense"
          ? "Chi phí vận hành"
          : "Tiền phòng");
      const created = {
        id: `tx_demo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: body?.type || "expense",
        amount: Number(body?.amount || 0),
        description: body?.description || "Giao dịch chi phí",
        date: body?.date || new Date().toISOString().slice(0, 10),
        wallet_id: wallet?.id || "w2",
        wallet_name: wallet?.name || "Quỹ nhà trọ",
        category_id: cat?.id || body?.categoryId || null,
        category_name: inferredCategoryName,
        metadata: body?.metadata || {},
        source: "manual",
      };
      appendDemoTransaction(created);
      return { data: created };
    }
    const contractId = search.get("contractId");
    if (contractId) {
      const c = CONTRACTS.find((item) => item.id === contractId);
      const invs = INVOICES.filter((i) => i.contract_id === contractId && i.paid_amount > 0);
      return {
        data: invs.map((inv, idx) => ({
          id: `ctx_${inv.id}_${idx}`,
          type: "income",
          amount: inv.paid_amount,
          description: `Thu tiền phòng ${c?.room_name || inv.room_name} kỳ T${inv.month}/${inv.year}`,
          date: iso(inv.year, inv.month, 6),
          wallet_id: "w2",
          wallet_name: "Quỹ nhà trọ",
          category_name: "Tiền phòng",
        })),
      };
    }
    return { data: getAllTransactions() };
  }

  // Mutations in demo: acknowledge without persisting.
  if (!isGet) return { data: { ok: true, id: `demo-${Date.now()}` }, demo: true };

  return null;
}
