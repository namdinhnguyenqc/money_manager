import { describe, expect, it } from "vitest";
import {
  buildInvoiceQrUrl,
  describeServiceType,
  formatMoney,
  formatMoneyOrFree,
  getFloorFromRoomName,
  getInvoiceRemainingAmount,
  getRoomArea,
  getServiceCategory,
  getServiceUnitLabel,
  invoicePaymentView,
  isContractSoonEnding,
  mergeStateLabel,
  normalizeAppliedServicesSnapshot,
  normalizeInvoiceStatus,
  normalizeRoomStatus,
  type Invoice,
  type RentalRoom,
} from "@/lib/rentalOps";

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-1",
    room_id: "room-1",
    contract_id: "ct-1",
    month: 12,
    year: 2026,
    total_amount: 3_500_000,
    paid_amount: 0,
    status: "unpaid",
    payment_code: "TRO101T12",
    ...overrides,
  };
}

function makeRoom(overrides: Partial<RentalRoom> = {}): RentalRoom {
  return {
    id: "room-1",
    name: "P201",
    price: 3_000_000,
    status: "occupied",
    ...overrides,
  };
}

describe("rentalOps formatting & financial helpers", () => {
  it("formats VND money and rounds decimals", () => {
    expect(formatMoney(3_500_000)).toBe("3.500.000 ₫");
    expect(formatMoney(1234.6)).toBe("1.235 ₫");
    expect(formatMoney(null)).toBe("0 ₫");
  });

  it("labels zero/negative prices as Miễn phí via formatMoneyOrFree", () => {
    expect(formatMoneyOrFree(0)).toBe("Miễn phí");
    expect(formatMoneyOrFree(null)).toBe("Miễn phí");
    expect(formatMoneyOrFree(150_000)).toBe("150.000 ₫");
  });

  it("computes remaining invoice amount and clamps overpayments to 0", () => {
    expect(getInvoiceRemainingAmount(null)).toBe(0);
    expect(getInvoiceRemainingAmount(makeInvoice({ total_amount: 4_000_000, paid_amount: 1_500_000 }))).toBe(2_500_000);
    expect(getInvoiceRemainingAmount(makeInvoice({ total_amount: 4_000_000, paid_amount: 4_500_000 }))).toBe(0);
  });

  it("builds VietQR URL using remaining balance and prefers server payment.qrUrl", () => {
    const serverQr = makeInvoice({
      payment: {
        account: {
          source: "channel",
          channelId: "ch-1",
          provider: "sepay",
          displayName: "SePay",
          bankId: "970436",
          accountNo: "0123456789",
          accountName: "NGUYEN VAN A",
          staticQrUrl: null,
        },
        amount: 2_000_000,
        content: "TRO101T12",
        qrUrl: "https://img.vietqr.io/image/server-qr.png",
      },
    });
    expect(buildInvoiceQrUrl(serverQr)).toBe("https://img.vietqr.io/image/server-qr.png");

    const fallbackInv = makeInvoice({ total_amount: 3_500_000, paid_amount: 1_000_000 });
    expect(buildInvoiceQrUrl(fallbackInv, { bankId: "970436", accountNo: "9988 7766" })).toBe(
      "https://img.vietqr.io/image/970436-99887766-compact2.png?amount=2500000&addInfo=TRO101T12"
    );

    const paidInv = makeInvoice({ total_amount: 3_500_000, paid_amount: 3_500_000 });
    expect(buildInvoiceQrUrl(paidInv, { bankId: "970436", accountNo: "99887766" })).toBe("");
  });

  it("resolves invoicePaymentView staticQrUrl only when dynamic QR is absent and amount > 0", () => {
    const withStaticOnly = invoicePaymentView(
      makeInvoice({
        payment: {
          account: {
            source: "bank_config",
            channelId: null,
            provider: null,
            displayName: null,
            bankId: "",
            accountNo: "",
            accountName: "CHU TRO",
            staticQrUrl: "https://cdn.trocare.vn/qr.png",
          },
          amount: 1_200_000,
          content: "TRO101T12",
          qrUrl: null,
        },
      })
    );
    expect(withStaticOnly.staticQrUrl).toBe("https://cdn.trocare.vn/qr.png");
    expect(withStaticOnly.hasAccount).toBe(false);

    const withDynamicQr = invoicePaymentView(
      makeInvoice({
        payment: {
          account: {
            source: "channel",
            channelId: "ch-1",
            provider: "sepay",
            displayName: "SePay",
            bankId: "970422",
            accountNo: "123456",
            accountName: "CHU TRO",
            staticQrUrl: "https://cdn.trocare.vn/qr.png",
          },
          amount: 1_200_000,
          content: "TRO101T12",
          qrUrl: "https://img.vietqr.io/image/dynamic.png",
        },
      })
    );
    expect(withDynamicQr.qrUrl).toBe("https://img.vietqr.io/image/dynamic.png");
    expect(withDynamicQr.staticQrUrl).toBeNull();
    expect(withDynamicQr.hasAccount).toBe(true);
  });

  it("normalizes invoice statuses including carried-forward zero bills, partial, overdue, and draft", () => {
    expect(normalizeInvoiceStatus(null)).toBe("draft");
    expect(normalizeInvoiceStatus(makeInvoice({ total_amount: 3_000_000, paid_amount: 3_000_000 }))).toBe("paid");
    expect(normalizeInvoiceStatus(makeInvoice({ total_amount: 0, paid_amount: 0, status: "paid" }))).toBe("paid");
    expect(normalizeInvoiceStatus(makeInvoice({ total_amount: 3_000_000, paid_amount: 1_000_000 }))).toBe("partial");
    expect(normalizeInvoiceStatus(makeInvoice({ status: "overdue" }))).toBe("overdue");
    expect(normalizeInvoiceStatus(makeInvoice({ status: "draft" }))).toBe("draft");
    expect(normalizeInvoiceStatus(makeInvoice({ status: "unpaid" }))).toBe("sent");
  });

  it("normalizes room statuses and detects soon-ending contracts within 30 days", () => {
    const in10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    const in60Days = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

    expect(normalizeRoomStatus(makeRoom({ is_expired: true }))).toBe("expired");
    expect(isContractSoonEnding(makeRoom({ end_date: in10Days }))).toBe(true);
    expect(isContractSoonEnding(makeRoom({ end_date: in60Days }))).toBe(false);
    expect(normalizeRoomStatus(makeRoom({ end_date: in10Days }))).toBe("expiring_soon");
    expect(normalizeRoomStatus(makeRoom({ status: "reserved" }))).toBe("reserved");
    expect(normalizeRoomStatus(makeRoom({ status: "maintenance" }))).toBe("maintenance");
    expect(normalizeRoomStatus(makeRoom({ status: "vacant" }))).toBe("vacant");
  });

  it("extracts floor from room name and estimates room area when absent", () => {
    expect(getFloorFromRoomName("P302")).toBe("Tầng 3");
    expect(getFloorFromRoomName("Kiot A")).toBe("Chưa rõ");
    expect(getRoomArea(makeRoom({ area: 28 }))).toBe(28);
    expect(getRoomArea(makeRoom({ area: undefined, num_people: 3 }))).toBe(24);
  });

  it("classifies services, units, types, and normalizes applied snapshots", () => {
    expect(getServiceCategory({ name: "Tiền điện sinh hoạt" })).toBe("electricity");
    expect(getServiceCategory({ name: "Nước máy" })).toBe("water");
    expect(getServiceCategory({ name: "Wifi tầng 2" })).toBe("wifi");
    expect(getServiceCategory({ name: "Rác thải" })).toBe("trash");
    expect(getServiceCategory({ name: "Gửi xe máy" })).toBe("parking");

    expect(getServiceUnitLabel({ name: "Nước", type: "metered" })).toBe("/m³");
    expect(getServiceUnitLabel({ name: "Điện", type: "metered" })).toBe("/kWh");
    expect(getServiceUnitLabel({ name: "Rác", type: "per_person" })).toBe("/người");
    expect(describeServiceType({ name: "Wifi", type: "per_room" })).toBe("Theo phòng");

    const normalized = normalizeAppliedServicesSnapshot([
      { id: "s1", name: "Tiền điện", calculation_type: "METERED", price: 3800 },
      { serviceId: "s2", name: "Tiền nước", type: "per_person", unitPrice: 100000, monthlyAmount: 200000 },
    ]);
    expect(normalized).toHaveLength(2);
    expect(normalized?.[0]).toMatchObject({
      service_id: "s1",
      category: "electricity",
      type: "metered",
      unit_price: 3800,
      applied_unit_price: 3800,
    });
    expect(normalized?.[1]).toMatchObject({
      service_id: "s2",
      category: "water",
      amount: 200000,
    });
    expect(normalizeAppliedServicesSnapshot(null)).toBeNull();
  });

  it("formats invoice merge state labels accurately", () => {
    expect(mergeStateLabel({ state: "paid", month: 12, year: 2026 })).toContain("Đã thanh toán");
    expect(mergeStateLabel({ state: "partial", month: 12, year: 2026 })).toContain("trả một phần");
    expect(mergeStateLabel({ state: "pending", month: 12, year: 2026 })).toContain("chờ thanh toán");
  });
});
