import { describe, expect, it } from "vitest";
import { buildUtilityBalance, periodOfExpense, utilityOfExpense, utilityOfItem } from "../src/utils/utilityBalance.js";

const rooms = new Map<string, string | null>([["r1", "h1"], ["r2", "h2"]]);

const invoices = [
  { id: "i1", month: 11, year: 2026, room_id: "r1" },
  { id: "i2", month: 11, year: 2026, room_id: "r2" },
  { id: "i3", month: 12, year: 2026, room_id: "r1" },
];

const items = [
  { invoice_id: "i1", service_id: "s-e", name: "Tiền điện", unit: "kWh", calculation_type: "metered", amount: 350_000, usage_value: 100 },
  { invoice_id: "i1", service_id: "s-w", name: "Tiền nước", unit: "m³", calculation_type: "metered", amount: 100_000, start_reading: 10, end_reading: 15 },
  { invoice_id: "i1", service_id: "s-wifi", name: "Wifi", unit: "tháng", calculation_type: "fixed", amount: 50_000 },
  { invoice_id: "i1", service_id: null, name: "Sửa ổ điện", calculation_type: null, amount: 80_000 },
  { invoice_id: "i2", service_id: "s-e", name: "Tiền điện", unit: "kWh", calculation_type: "metered", amount: 700_000, usage_value: 200 },
  // Water charged per person: counted as water, no m³.
  { invoice_id: "i2", service_id: "s-wp", name: "Nước", unit: "người", calculation_type: "per_person", amount: 200_000 },
  { invoice_id: "i3", service_id: "s-e", name: "Tiền điện", unit: "kWh", calculation_type: "metered", amount: 175_000, usage_value: 50 },
];

const expenses = [
  { id: 1, amount: 800_000, date: "2026-12-05", description: "Tiền điện EVN tháng 11", metadata: { utility: "electricity", month: 11, year: 2026, usage: 320, facilityId: "h1" } },
  { id: 2, amount: 150_000, date: "2026-11-20", description: "Trả tiền nước", categories: { name: "Tiền nước" }, metadata: {} },
  { id: 3, amount: 90_000, date: "2026-11-21", description: "Mua bóng đèn", metadata: {} },
];

describe("cân đối điện nước", () => {
  it("sums what tenants were billed per month, skipping one-off lines", () => {
    const r = buildUtilityBalance({ year: 2026, invoices, items, roomFacility: rooms, expenses: [] });
    expect(r.months[10].electricity).toMatchObject({ revenue: 1_050_000, usage: 300, invoices: 2 });
    expect(r.months[10].water).toMatchObject({ revenue: 300_000, usage: 5, invoices: 2 });
    expect(r.months[11].electricity.revenue).toBe(175_000);
  });

  it("puts a bill in the month it was entered for, and computes profit or loss", () => {
    const r = buildUtilityBalance({ year: 2026, invoices, items, roomFacility: rooms, expenses });
    const nov = r.months[10];
    expect(nov.electricity).toMatchObject({ expense: 800_000, expenseUsage: 320, profit: 250_000 });
    expect(nov.water).toMatchObject({ expense: 150_000, profit: 150_000 });
    expect(nov.profit).toBe(400_000);
    expect(r.months[11].electricity.profit).toBe(175_000);
    expect(r.totals.profit).toBe(575_000);
    expect(r.bills.map((b) => b.id)).toEqual(["1", "2"]);
  });

  it("filters both sides by building", () => {
    const r = buildUtilityBalance({ year: 2026, facilityId: "h2", invoices, items, roomFacility: rooms, expenses });
    expect(r.months[10].electricity).toMatchObject({ revenue: 700_000, expense: 0 });
    expect(r.bills).toHaveLength(0);
  });

  it("recognises older expenses by name", () => {
    expect(utilityOfExpense({ id: 1, description: "Trả tiền điện tháng 6" })?.utility).toBe("electricity");
    expect(utilityOfExpense({ id: 1, categories: { name: "Điện" } })?.utility).toBe("electricity");
    expect(utilityOfExpense({ id: 1, description: "Thanh toán nước máy" })?.utility).toBe("water");
    expect(utilityOfExpense({ id: 1, description: "Sửa điện phòng 102" })).toBeNull();
    expect(utilityOfItem({ service_id: null, name: "Tiền điện bù", calculation_type: null })).toBeNull();
  });

  it("does not count another service filed under the electricity category", () => {
    expect(utilityOfExpense({ id: 1, description: "Rác", categories: { name: "Tiền điện" } })).toBeNull();
    expect(utilityOfExpense({ id: 1, description: "Chi Tiền điện tháng 6/2026", categories: { name: "Tiền điện" } })?.utility).toBe("electricity");
  });

  it("files a payment under the month its description names", () => {
    expect(periodOfExpense({ id: 1, date: "2026-08-02", description: "Tiền điện tháng 7" })).toEqual({ month: 7, year: 2026 });
    expect(periodOfExpense({ id: 1, date: "2027-01-05", description: "Tiền nước tháng 12" })).toEqual({ month: 12, year: 2026 });
    expect(periodOfExpense({ id: 1, date: "2026-06-30", description: "Chi Tiền điện tháng 6/2026" })).toEqual({ month: 6, year: 2026 });
    expect(periodOfExpense({ id: 1, date: "2026-06-30", description: "Trả EVN" })).toEqual({ month: 6, year: 2026 });
  });

  it("counts electricity / water lines whose service has no category or the default \"other\"", () => {
    expect(utilityOfItem({ service_id: "s1", name: "Tiền điện", unit: "kWh", calculation_type: "metered", service_snapshot: { category: "other" } })).toBe("electricity");
    expect(utilityOfItem({ service_id: "s2", name: "Nước sinh hoạt", unit: "người", calculation_type: "per_person", service_snapshot: { category: "other" } })).toBe("water");
    expect(utilityOfItem({ service_id: null, name: "Điện tháng 5", unit: "kWh", calculation_type: null })).toBe("electricity");
    // Not the utility: hand-typed repairs and other services.
    expect(utilityOfItem({ service_id: null, name: "Sửa ổ điện", calculation_type: null })).toBeNull();
    expect(utilityOfItem({ service_id: "s3", name: "Wifi", unit: "tháng", calculation_type: "fixed", service_snapshot: { category: "other" } })).toBeNull();
    expect(utilityOfItem({ service_id: "s4", name: "Rác", unit: "phòng", calculation_type: "fixed", service_snapshot: { category: "other" } })).toBeNull();
  });

  it("leaves cancelled invoices out", () => {
    const r = buildUtilityBalance({
      year: 2026,
      invoices: [{ id: "i1", month: 11, year: 2026, room_id: "r1", cancelled_at: "2026-11-20" }],
      items: [items[0]],
      roomFacility: rooms,
      expenses: [],
    });
    expect(r.months[10].electricity.revenue).toBe(0);
  });
});
