// Cân đối điện nước: what tenants were billed for electricity and water each
// month, against what the owner paid the utility (EVN, water company).
//
// Revenue comes from invoice lines. Cost comes from expense transactions: the
// ones recorded from the "Điện nước" screen carry metadata.utility, and older
// ones are recognised by a category or description naming điện / nước.

import { serviceCategory } from "./invoiceDraft.js";

export type Utility = "electricity" | "water";

export type UtilityItem = {
  invoice_id?: string | null;
  service_id?: string | null;
  name?: string | null;
  unit?: string | null;
  amount?: number | string | null;
  calculation_type?: string | null;
  usage_value?: number | string | null;
  start_reading?: number | string | null;
  end_reading?: number | string | null;
  service_snapshot?: { category?: string | null; unit?: string | null } | null;
};

export type UtilityExpenseTx = {
  id: string | number;
  amount?: number | string | null;
  date?: string | null;
  description?: string | null;
  metadata?: Record<string, any> | null;
  categories?: { name?: string | null } | null;
  wallets?: { name?: string | null } | null;
};

export type UtilityFigures = {
  /** Billed to tenants. */
  revenue: number;
  /** kWh / m³ billed to tenants (metered lines only). */
  usage: number;
  invoices: number;
  /** Paid to the utility. */
  expense: number;
  /** kWh / m³ on the utility's bill, when the owner entered it. */
  expenseUsage: number;
  profit: number;
};

export type UtilityBill = {
  id: string;
  utility: Utility;
  month: number;
  year: number;
  amount: number;
  usage: number | null;
  facilityId: string | null;
  description: string;
  date: string;
  walletName: string;
  /** Recorded from the Điện nước screen, or only recognised by its name. */
  source: "bill" | "matched";
};

const num = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const round = (value: number) => Math.round(value * 100) / 100;
const isMetered = (type: unknown) => ["metered", "meter"].includes(String(type || "").toLowerCase());

const foldName = (text: unknown) =>
  String(text ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").trim();

/** "Tiền điện", "Điện", "Điện tiêu thụ", "Nước sinh hoạt"... — but not "Sửa ổ điện". */
function utilityByName(name: unknown): Utility | null {
  const n = foldName(name);
  if (/^(tien\s+)?dien\b/.test(n)) return "electricity";
  if (/^(tien\s+)?nuoc\b/.test(n)) return "water";
  return null;
}

function utilityByUnit(unit: unknown): Utility | null {
  const u = String(unit ?? "").toLowerCase().trim();
  if (u === "kwh") return "electricity";
  if (u === "m³" || u === "m3" || u === "khối" || u === "khoi") return "water";
  return null;
}

/** Electricity, water, or neither for one invoice line. */
export function utilityOfItem(item: UtilityItem): Utility | null {
  const snapshot = item.service_snapshot ?? {};
  const explicit = String(snapshot.category || "").toLowerCase();
  if (explicit === "electricity" || explicit === "water") return explicit;
  // Older services carry no category, or the default "other": fall back to the
  // unit (kWh / m³) and the line's name ("Tiền điện"). One-off lines typed by
  // hand ("Sửa ổ điện", "Tiền điện bù") stay out unless they carry a kWh / m³ unit.
  const unit = item.unit ?? snapshot.unit;
  const byUnit = utilityByUnit(unit);
  if (byUnit && (item.service_id || isMetered(item.calculation_type) || utilityByName(item.name) === byUnit)) return byUnit;
  const byName = utilityByName(item.name);
  if (byName && (item.service_id || isMetered(item.calculation_type))) return byName;
  if (!item.service_id && !isMetered(item.calculation_type) && !explicit) return null;
  const category = serviceCategory({ category: explicit === "other" ? "" : snapshot.category, unit, name: item.name });
  return category === "other" ? null : category;
}

export function usageOfItem(item: UtilityItem) {
  if (!isMetered(item.calculation_type)) return 0;
  if (item.usage_value !== null && item.usage_value !== undefined && item.usage_value !== "") return Math.max(0, num(item.usage_value));
  return Math.max(0, num(item.end_reading) - num(item.start_reading));
}

const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

const OTHER_SERVICE = /\b(rac|wifi|internet|mang|fpt|viettel|vnpt|truyen hinh|ve sinh|gui xe|thang may)\b/;

/** Electricity, water, or neither for one expense transaction. */
export function utilityOfExpense(tx: UtilityExpenseTx): { utility: Utility; source: "bill" | "matched" } | null {
  const tagged = String(tx.metadata?.utility || "");
  if (tagged === "electricity" || tagged === "water") return { utility: tagged, source: "bill" };
  const description = fold(tx.description || "");
  // The description names another service ("Rác" filed under Tiền điện): not the utility.
  if (OTHER_SERVICE.test(description) && !/\b(dien|nuoc|evn)\b/.test(description)) return null;
  const text = fold(`${tx.categories?.name || ""} ${tx.description || ""}`);
  const elec = /\b(tien dien|dien nuoc|evn)\b/.test(text) || /^dien\b/.test(fold(tx.categories?.name || ""));
  const water = /\b(tien nuoc|cap nuoc|nuoc may)\b/.test(text) || /^nuoc\b/.test(fold(tx.categories?.name || ""));
  // "Tiền điện nước" in one payment cannot be split, so it counts as electricity.
  if (elec) return { utility: "electricity", source: "matched" };
  if (water) return { utility: "water", source: "matched" };
  return null;
}

/**
 * The billing month an expense belongs to: the one chosen on the screen, else
 * the month named in its description ("Tiền điện tháng 7" paid on 2 August is
 * July's bill), else the month it was paid.
 */
export function periodOfExpense(tx: UtilityExpenseTx) {
  const month = Number(tx.metadata?.month);
  const year = Number(tx.metadata?.year);
  if (month >= 1 && month <= 12 && year >= 2000) return { month, year };
  const date = String(tx.date || "");
  const paidMonth = Number(date.slice(5, 7)) || 1;
  const paidYear = Number(date.slice(0, 4)) || 0;
  const named = fold(tx.description || "").match(/\bthang\s*(\d{1,2})(?:\s*[/.-]\s*(\d{4}))?/);
  const namedMonth = named ? Number(named[1]) : 0;
  if (namedMonth >= 1 && namedMonth <= 12) {
    if (named![2]) return { month: namedMonth, year: Number(named![2]) };
    // "Tháng 12" paid in January is last year's December.
    return { month: namedMonth, year: namedMonth > paidMonth + 1 ? paidYear - 1 : paidYear };
  }
  return { month: paidMonth, year: paidYear };
}

const empty = (): UtilityFigures => ({ revenue: 0, usage: 0, invoices: 0, expense: 0, expenseUsage: 0, profit: 0 });

export function buildUtilityBalance(input: {
  year: number;
  facilityId?: string | null;
  invoices: Array<{ id: string; month: number; year: number; room_id?: string | null; status?: string | null; cancelled_at?: string | null }>;
  items: UtilityItem[];
  /** room_id -> facility id, used to filter revenue by facility. */
  roomFacility: Map<string, string | null>;
  expenses: UtilityExpenseTx[];
}) {
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, electricity: empty(), water: empty(), profit: 0 }));
  const facilityId = input.facilityId || null;

  const invoiceById = new Map(
    input.invoices
      .filter((inv) => Number(inv.year) === input.year)
      .filter((inv) => !inv.cancelled_at && !["draft", "cancelled", "void"].includes(String(inv.status || "")))
      .filter((inv) => !facilityId || input.roomFacility.get(String(inv.room_id)) === facilityId)
      .map((inv) => [String(inv.id), inv]),
  );
  const counted = new Set<string>();
  for (const item of input.items) {
    const invoice = invoiceById.get(String(item.invoice_id));
    if (!invoice) continue;
    const utility = utilityOfItem(item);
    if (!utility) continue;
    const bucket = months[Number(invoice.month) - 1]?.[utility];
    if (!bucket) continue;
    bucket.revenue += num(item.amount);
    bucket.usage += usageOfItem(item);
    const key = `${utility}:${invoice.id}`;
    if (!counted.has(key)) {
      counted.add(key);
      bucket.invoices += 1;
    }
  }

  const bills: UtilityBill[] = [];
  for (const tx of input.expenses) {
    const kind = utilityOfExpense(tx);
    if (!kind) continue;
    const period = periodOfExpense(tx);
    if (period.year !== input.year) continue;
    const txFacility = tx.metadata?.facilityId ? String(tx.metadata.facilityId) : null;
    // A bill for one building is left out of another building's figures; a bill
    // with no building only shows in the all-buildings view.
    if (facilityId && txFacility !== facilityId) continue;
    const usage = tx.metadata?.usage !== undefined && tx.metadata?.usage !== null && tx.metadata?.usage !== "" ? num(tx.metadata.usage) : null;
    const bucket = months[period.month - 1][kind.utility];
    bucket.expense += num(tx.amount);
    bucket.expenseUsage += usage ?? 0;
    bills.push({
      id: String(tx.id),
      utility: kind.utility,
      month: period.month,
      year: period.year,
      amount: num(tx.amount),
      usage,
      facilityId: txFacility,
      description: String(tx.description || ""),
      date: String(tx.date || ""),
      walletName: String(tx.wallets?.name || ""),
      source: kind.source,
    });
  }

  const totals = { electricity: empty(), water: empty(), profit: 0 };
  for (const row of months) {
    for (const utility of ["electricity", "water"] as const) {
      const f = row[utility];
      f.revenue = round(f.revenue);
      f.usage = round(f.usage);
      f.expense = round(f.expense);
      f.expenseUsage = round(f.expenseUsage);
      f.profit = round(f.revenue - f.expense);
      const t = totals[utility];
      t.revenue += f.revenue;
      t.usage += f.usage;
      t.invoices += f.invoices;
      t.expense += f.expense;
      t.expenseUsage += f.expenseUsage;
    }
    row.profit = round(row.electricity.profit + row.water.profit);
  }
  for (const utility of ["electricity", "water"] as const) {
    const t = totals[utility];
    t.revenue = round(t.revenue);
    t.usage = round(t.usage);
    t.expense = round(t.expense);
    t.expenseUsage = round(t.expenseUsage);
    t.profit = round(t.revenue - t.expense);
  }
  totals.profit = round(totals.electricity.profit + totals.water.profit);

  bills.sort((a, b) => b.month - a.month || b.date.localeCompare(a.date));
  return { year: input.year, facilityId, months, totals, bills };
}
