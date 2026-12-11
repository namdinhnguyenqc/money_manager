import { beforeEach, describe, expect, it } from "vitest";
import {
  buildMergeInfo,
  computeCarryover,
  findMergeableDebts,
  findMergedSourceIds,
  mergeInvoiceInto,
  reopenMergedSources,
  resetMergeColumnCache,
  unmergeInvoice,
  type MergeRow,
} from "../src/utils/invoiceMerge.js";

const bill = (row: Partial<MergeRow> & { id: string; month: number; year?: number }): MergeRow => ({
  contract_id: "c1",
  user_id: "u1",
  year: 2026,
  total_amount: 0,
  paid_amount: 0,
  previous_debt: 0,
  carried_forward_amount: 0,
  merged_into_invoice_id: null,
  previous_debt_source_invoice_id: null,
  payment_code: `PAY${row.id}`,
  ...row,
});

// The owner's case: October's rent (2.000.000) is unpaid; November's bill
// (2.100.000 of its own) takes it over, so November asks for 4.100.000.
const october = bill({ id: "oct", month: 10, total_amount: 0, carried_forward_amount: 2_000_000, merged_into_invoice_id: "nov" });
const november = (paid: number) =>
  bill({ id: "nov", month: 11, total_amount: 4_100_000, paid_amount: paid, previous_debt: 2_000_000, previous_debt_source_invoice_id: "oct" });

describe("buildMergeInfo — one QR pays both bills", () => {
  it("October waits on November until the money arrives", () => {
    const info = buildMergeInfo([october, november(0)]);
    expect(info.get("oct")!.mergedInto).toMatchObject({ id: "nov", amount: 2_000_000, settledAmount: 0, state: "pending" });
    expect(info.get("oct")!.mergedInto!.payVia).toEqual({ id: "nov", month: 11, year: 2026, paymentCode: "PAYnov" });
    expect(info.get("nov")!.mergedFrom).toEqual([{ id: "oct", month: 10, year: 2026, amount: 2_000_000, settledAmount: 0, state: "pending" }]);
  });

  it("paying November in full marks both bills paid", () => {
    const info = buildMergeInfo([october, november(4_100_000)]);
    expect(info.get("oct")!.mergedInto!.state).toBe("paid");
    expect(info.get("nov")!.mergedFrom[0].state).toBe("paid");
  });

  it("a part payment covers the old debt first", () => {
    const info = buildMergeInfo([october, november(1_500_000)]);
    expect(info.get("oct")!.mergedInto).toMatchObject({ settledAmount: 1_500_000, state: "partial" });
    const paidOld = buildMergeInfo([october, november(2_000_000)]);
    expect(paidOld.get("oct")!.mergedInto!.state).toBe("paid");
  });

  it("splits a payment over several merged bills, oldest first", () => {
    const rows = [
      bill({ id: "aug", month: 8, carried_forward_amount: 500_000, merged_into_invoice_id: "nov" }),
      bill({ id: "sep", month: 9, carried_forward_amount: 300_000, merged_into_invoice_id: "nov" }),
      bill({ id: "nov", month: 11, total_amount: 2_800_000, paid_amount: 600_000, previous_debt: 800_000 }),
    ];
    const info = buildMergeInfo(rows);
    expect(info.get("aug")!.mergedInto).toMatchObject({ settledAmount: 500_000, state: "paid" });
    expect(info.get("sep")!.mergedInto).toMatchObject({ settledAmount: 100_000, state: "partial" });
    expect(info.get("nov")!.mergedFrom.map((m) => m.id)).toEqual(["aug", "sep"]);
  });

  it("follows a chain: September → October → November", () => {
    const rows = [
      bill({ id: "sep", month: 9, carried_forward_amount: 1_000_000, merged_into_invoice_id: "oct" }),
      // October billed 1.000.000 + September's 1.000.000, then moved all of it on.
      bill({ id: "oct", month: 10, total_amount: 0, previous_debt: 1_000_000, carried_forward_amount: 2_000_000, merged_into_invoice_id: "nov" }),
      bill({ id: "nov", month: 11, total_amount: 3_000_000, paid_amount: 0, previous_debt: 2_000_000 }),
    ];
    let info = buildMergeInfo(rows);
    expect(info.get("sep")!.mergedInto!.payVia.id).toBe("nov");
    expect(info.get("sep")!.mergedInto!.state).toBe("pending");

    rows[2] = { ...rows[2], paid_amount: 1_500_000 };
    info = buildMergeInfo(rows);
    // 1.500.000 reaches October's 2.000.000, which pays September's part first.
    expect(info.get("oct")!.mergedInto).toMatchObject({ settledAmount: 1_500_000, state: "partial" });
    expect(info.get("sep")!.mergedInto).toMatchObject({ settledAmount: 1_000_000, state: "paid" });

    rows[2] = { ...rows[2], paid_amount: 3_000_000 };
    info = buildMergeInfo(rows);
    expect(info.get("oct")!.mergedInto!.state).toBe("paid");
    expect(info.get("sep")!.mergedInto!.state).toBe("paid");
  });

  it("counts contract credit that offset the old debt as paid", () => {
    const rows = [
      bill({ id: "oct", month: 10, carried_forward_amount: 200_000, merged_into_invoice_id: "nov" }),
      bill({ id: "nov", month: 11, total_amount: 2_150_000, previous_debt: 150_000 }),
    ];
    expect(buildMergeInfo(rows).get("oct")!.mergedInto).toMatchObject({ settledAmount: 50_000, state: "partial" });
  });

  it("reads bills merged before the merged_into column existed", () => {
    const legacy = { ...october, merged_into_invoice_id: null };
    expect(buildMergeInfo([legacy, november(0)]).get("oct")!.mergedInto!.id).toBe("nov");
  });

  it("offers the latest later bill as merge target for an unpaid bill", () => {
    const rows = [
      bill({ id: "oct", month: 10, total_amount: 2_000_000 }),
      bill({ id: "nov", month: 11, total_amount: 2_100_000 }),
      bill({ id: "dec", month: 12, total_amount: 2_100_000 }),
    ];
    const info = buildMergeInfo(rows);
    expect(info.get("oct")!.mergeCandidate).toEqual({ id: "dec", month: 12, year: 2026 });
    expect(info.get("dec")!.mergeCandidate).toBeNull();
  });

  it("allows splitting only while nothing was collected for the merged debt", () => {
    expect(buildMergeInfo([october, november(0)]).get("oct")!.unmerge).toEqual({ allowed: true, reason: null });
    expect(buildMergeInfo([october, november(100_000)]).get("oct")!.unmerge!.allowed).toBe(false);
  });
});

describe("findMergeableDebts", () => {
  it("takes every earlier unpaid bill, oldest first, and nothing else", () => {
    const rows = [
      bill({ id: "jul", month: 7, total_amount: 2_000_000, paid_amount: 2_000_000 }), // paid
      bill({ id: "aug", month: 8, total_amount: 2_000_000, paid_amount: 1_500_000 }), // 500k left
      bill({ id: "sep", month: 9, total_amount: 0, carried_forward_amount: 300_000, merged_into_invoice_id: "x" }), // merged already
      bill({ id: "oct", month: 10, total_amount: 2_000_000 }),
      bill({ id: "nov", month: 11, total_amount: 2_000_000 }), // same period as the new bill
    ];
    expect(findMergeableDebts(rows, { month: 11, year: 2026 })).toEqual([
      { id: "aug", month: 8, year: 2026, amount: 500_000 },
      { id: "oct", month: 10, year: 2026, amount: 2_000_000 },
    ]);
  });

  it("skips a bill a later bill already took over before the 20261111b migration", () => {
    const rows = [
      bill({ id: "sep", month: 9, total_amount: 1_000_000 }), // never closed, but October holds its debt
      bill({ id: "oct", month: 10, total_amount: 3_000_000, previous_debt: 1_000_000, previous_debt_source_invoice_id: "sep" }),
    ];
    expect(findMergeableDebts(rows, { month: 11, year: 2026 }).map((r) => r.id)).toEqual(["oct"]);
  });
});

// ── In-memory stand-in for the Supabase query builder ──────────────────────
function memoryDb(tables: Record<string, any[]>, opts: { mergeColumn?: boolean } = {}) {
  const same = (a: unknown, b: unknown) =>
    a === b || (a !== null && b !== null && a !== undefined && b !== undefined && a !== "" && b !== "" && Number(a) === Number(b) && !Number.isNaN(Number(a)));
  return {
    from(table: string) {
      const rows = tables[table] ?? (tables[table] = []);
      const filters: Array<(row: any) => boolean> = [];
      let patch: Record<string, unknown> | null = null;
      let selected: string | null = null;
      let limit = Infinity;
      const run = async () => {
        if (!opts.mergeColumn && (selected?.includes("merged_into_invoice_id") || (patch && "merged_into_invoice_id" in patch))) {
          return { data: null, error: { code: "42703", message: 'column "merged_into_invoice_id" does not exist' } };
        }
        const hit = rows.filter((row) => filters.every((f) => f(row))).slice(0, limit);
        if (patch) for (const row of hit) Object.assign(row, patch);
        return { data: hit.map((row) => ({ ...row })), error: null };
      };
      const builder: any = {
        select: (cols?: string) => { if (!patch) selected = cols ?? "*"; return builder; },
        update: (values: Record<string, unknown>) => { patch = values; return builder; },
        eq: (col: string, value: unknown) => { filters.push((row) => same(row[col], value)); return builder; },
        is: (col: string, value: unknown) => { filters.push((row) => (row[col] ?? null) === value); return builder; },
        in: (col: string, values: unknown[]) => { filters.push((row) => values.some((v) => same(row[col], v))); return builder; },
        order: () => builder,
        limit: (n: number) => { limit = n; return builder; },
        maybeSingle: async () => { const res = await run(); return { data: res.data?.[0] ?? null, error: res.error }; },
        single: async () => { const res = await run(); return { data: res.data?.[0] ?? null, error: res.error }; },
        then: (resolve: any, reject: any) => run().then(resolve, reject),
      };
      return builder;
    },
  };
}

describe("computeCarryover", () => {
  beforeEach(() => resetMergeColumnCache());

  const tables = () => ({
    invoices: [
      bill({ id: "aug", month: 8, total_amount: 2_000_000, paid_amount: 1_500_000 }),
      bill({ id: "oct", month: 10, total_amount: 2_000_000 }),
    ],
    contracts: [{ id: "c1", user_id: "u1", credit_balance: 100_000 }],
  });

  it("merges every unpaid bill, less the tenant's credit", async () => {
    const result = await computeCarryover(memoryDb(tables(), { mergeColumn: true }), { userId: "u1", contractId: "c1", month: 11, year: 2026 });
    expect(result.sources.map((s) => s.id)).toEqual(["aug", "oct"]);
    expect(result.previousDebt).toBe(2_400_000);
    expect(result.sourceInvoiceId).toBe("oct");
    expect(result.availableCreditAfterDebt).toBe(0);
  });

  it("merges only the latest bill until the migration runs", async () => {
    const result = await computeCarryover(memoryDb(tables(), { mergeColumn: false }), { userId: "u1", contractId: "c1", month: 11, year: 2026 });
    expect(result.sources.map((s) => s.id)).toEqual(["oct"]);
    expect(result.previousDebt).toBe(1_900_000);
  });
});

describe("mergeInvoiceInto / unmergeInvoice", () => {
  beforeEach(() => resetMergeColumnCache());

  const setup = () => {
    const tables = {
      invoices: [
        bill({ id: "oct", month: 10, total_amount: 2_000_000, paid_amount: 0, status: "unpaid" } as any),
        bill({ id: "nov", month: 11, total_amount: 2_100_000, paid_amount: 0, status: "unpaid" } as any),
      ],
    };
    return { tables, db: memoryDb(tables, { mergeColumn: true }) };
  };
  const row = (tables: any, id: string) => tables.invoices.find((r: any) => r.id === id);

  it("moves October's debt onto November and back again", async () => {
    const { tables, db } = setup();
    const merged = await mergeInvoiceInto(db, "u1", "oct");
    expect(merged).toEqual({ sourceId: "oct", target: { id: "nov", month: 11, year: 2026 }, amount: 2_000_000 });
    expect(row(tables, "nov")).toMatchObject({ total_amount: 4_100_000, previous_debt: 2_000_000, previous_debt_source_invoice_id: "oct" });
    expect(row(tables, "oct")).toMatchObject({ total_amount: 0, carried_forward_amount: 2_000_000, merged_into_invoice_id: "nov", status: "paid" });

    await unmergeInvoice(db, "u1", "oct");
    expect(row(tables, "nov")).toMatchObject({ total_amount: 2_100_000, previous_debt: 0, previous_debt_source_invoice_id: null });
    expect(row(tables, "oct")).toMatchObject({ total_amount: 2_000_000, carried_forward_amount: 0, merged_into_invoice_id: null, status: "unpaid" });
  });

  it("refuses to split once November collected money for it", async () => {
    const { tables, db } = setup();
    await mergeInvoiceInto(db, "u1", "oct");
    row(tables, "nov").paid_amount = 500_000;
    await expect(unmergeInvoice(db, "u1", "oct")).rejects.toThrow(/đã thu tiền/);
  });

  it("refuses to merge into an earlier bill or twice", async () => {
    const { db } = setup();
    await expect(mergeInvoiceInto(db, "u1", "nov", "oct")).rejects.toThrow(/kỳ sau/);
    await mergeInvoiceInto(db, "u1", "oct");
    await expect(mergeInvoiceInto(db, "u1", "oct")).rejects.toThrow(/đã được gộp/);
  });

  it("asks for the migration before merging by hand", async () => {
    const tables = { invoices: [bill({ id: "oct", month: 10, total_amount: 1 })] };
    await expect(mergeInvoiceInto(memoryDb(tables, { mergeColumn: false }), "u1", "oct")).rejects.toThrow(/migration/);
  });

  it("reopens ALL merged source bills even when ON DELETE SET NULL clears merged_into_invoice_id before reopen", async () => {
    resetMergeColumnCache();
    const tables = {
      invoices: [
        bill({ id: "aug", month: 8, total_amount: 1_000_000, paid_amount: 0 }),
        bill({ id: "sep", month: 9, total_amount: 1_500_000, paid_amount: 0 }),
        bill({ id: "oct", month: 10, total_amount: 2_000_000, paid_amount: 0 }),
      ],
    };
    const db = memoryDb(tables, { mergeColumn: true });
    await mergeInvoiceInto(db, "u1", "aug", "oct");
    await mergeInvoiceInto(db, "u1", "sep", "oct");

    // Preload sources BEFORE deleting target (as DELETE /invoices/:id must do)
    const target = row(tables, "oct");
    const preloadedIds = await findMergedSourceIds(db, "u1", target);
    expect(preloadedIds.sort()).toEqual(["aug", "sep"]);

    // Simulate Postgres FK ON DELETE SET NULL clearing merged_into_invoice_id when target is deleted
    tables.invoices = tables.invoices.filter((r) => r.id !== "oct");
    for (const r of tables.invoices) {
      if (r.merged_into_invoice_id === "oct") r.merged_into_invoice_id = null;
    }

    await reopenMergedSources(db, "u1", target, preloadedIds);

    expect(row(tables, "aug")).toMatchObject({ total_amount: 1_000_000, carried_forward_amount: 0, merged_into_invoice_id: null });
    expect(row(tables, "sep")).toMatchObject({ total_amount: 1_500_000, carried_forward_amount: 0, merged_into_invoice_id: null });
  });
});
