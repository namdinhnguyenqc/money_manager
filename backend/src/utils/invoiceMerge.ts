// Gộp hóa đơn: one bill collects what earlier bills of the same contract still owe.
//
// Example: October's bill is unpaid. November's bill takes over October's
// remainder, so the tenant scans one QR for the whole amount, and once that
// transfer arrives both bills read "paid".
//
// The money has exactly one home at a time:
//   - the later bill (the "target") adds the remainder to previous_debt and to
//     its total, so one QR / one transfer pays everything;
//   - each earlier bill (a "source") moves its remainder off total_amount into
//     carried_forward_amount and points at the target (merged_into_invoice_id),
//     so nothing that sums "total − paid" counts the debt twice.
//
// Money paid on the target goes to the merged debts first, oldest bill first,
// then to the target's own charges. Whether a source is paid is worked out from
// that, never stored separately, so it cannot drift from the real payments.

import { carryForwardUpdate, invoiceStatusFor, reopenCarriedUpdate } from "./billing.js";

type Db = { from: (table: string) => any };

const money = (value: unknown) => Math.round(Number(value || 0) * 100) / 100;
const period = (row: { month?: unknown; year?: unknown }) => Number(row.year || 0) * 12 + Number(row.month || 0);
export const invoiceRemainingAmount = (row: { total_amount?: unknown; paid_amount?: unknown }) =>
  Math.max(0, money(money(row.total_amount) - money(row.paid_amount)));

export type MergeRow = {
  id: string;
  user_id?: string | null;
  contract_id?: string | null;
  month: number;
  year: number;
  total_amount?: number | string | null;
  paid_amount?: number | string | null;
  previous_debt?: number | string | null;
  carried_forward_amount?: number | string | null;
  merged_into_invoice_id?: string | null;
  previous_debt_source_invoice_id?: string | null;
  payment_code?: string | null;
  payment_channel_id?: string | null;
  created_at?: string | null;
};

export type MergeState = "pending" | "partial" | "paid";
export type InvoiceRef = { id: string; month: number; year: number };

export type MergedInto = InvoiceRef & {
  /** Amount this bill moved onto the target. */
  amount: number;
  /** How much of that amount the target has collected so far. */
  settledAmount: number;
  state: MergeState;
  /** The bill that collects the money now (the end of the chain if the target was merged again). */
  payVia: InvoiceRef & { paymentCode: string | null };
};

export type MergedFrom = InvoiceRef & { amount: number; settledAmount: number; state: MergeState };

export type MergeInfo = {
  mergedInto: MergedInto | null;
  mergedFrom: MergedFrom[];
  /** For a bill that still owes money: the later bill it can be merged into. */
  mergeCandidate: InvoiceRef | null;
  /** For a merged bill: whether it can be split back out, and why not. */
  unmerge: { allowed: boolean; reason: string | null } | null;
};

export type MergeSource = InvoiceRef & { amount: number };

const ref = (row: MergeRow): InvoiceRef => ({ id: String(row.id), month: Number(row.month), year: Number(row.year) });
const label = (row: { month: unknown; year: unknown }) => `T${row.month}/${row.year}`;
const stateFor = (amount: number, settled: number): MergeState =>
  settled >= amount - 0.5 ? "paid" : settled > 0 ? "partial" : "pending";

/**
 * Which bill each merged bill went into. Uses merged_into_invoice_id, and the
 * older single link (the target's previous_debt_source_invoice_id) for bills
 * merged before that column existed. A bill only counts as merged once its
 * remainder actually moved (carried_forward_amount > 0).
 */
export function targetsOf(rows: MergeRow[]): Map<string, string> {
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const targets = new Map<string, string>();
  for (const row of rows) {
    if (row.merged_into_invoice_id && byId.has(String(row.merged_into_invoice_id)) && money(row.carried_forward_amount) > 0) {
      targets.set(String(row.id), String(row.merged_into_invoice_id));
    }
  }
  for (const row of rows) {
    const sourceId = row.previous_debt_source_invoice_id ? String(row.previous_debt_source_invoice_id) : "";
    const source = sourceId ? byId.get(sourceId) : undefined;
    if (!source || targets.has(sourceId) || source.merged_into_invoice_id) continue;
    if (money(source.carried_forward_amount) > 0) targets.set(sourceId, String(row.id));
  }
  return targets;
}

/**
 * Works out merge status for every bill in `rows` (all bills of the contracts
 * involved). Pure: the same rows always give the same answer.
 */
export function buildMergeInfo(rows: MergeRow[]): Map<string, MergeInfo> {
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const targets = targetsOf(rows);
  const sourcesOf = new Map<string, MergeRow[]>();
  for (const [sourceId, targetId] of targets) {
    const list = sourcesOf.get(targetId) ?? [];
    list.push(byId.get(sourceId)!);
    sourcesOf.set(targetId, list);
  }
  for (const list of sourcesOf.values()) {
    list.sort((a, b) => period(a) - period(b) || String(a.created_at || "").localeCompare(String(b.created_at || "")));
  }

  // settled(id) = money that reached this bill: its own payments plus, if it was
  // merged on, the part of its carried amount the next bill has collected.
  const settledMemo = new Map<string, number>();
  const shareMemo = new Map<string, Map<string, number>>();
  const settledToward = (id: string, depth: number): number => {
    if (settledMemo.has(id)) return settledMemo.get(id)!;
    const row = byId.get(id);
    if (!row) return 0;
    let total = money(row.paid_amount);
    const targetId = targets.get(id);
    if (targetId && depth < 24) total += sharesFor(targetId, depth + 1).get(id) ?? 0;
    settledMemo.set(id, total);
    return total;
  };
  // Splits what reached a target over its merged bills, oldest first. Contract
  // credit that offset the old debt when the target was made counts as paid.
  const sharesFor = (targetId: string, depth: number): Map<string, number> => {
    if (shareMemo.has(targetId)) return shareMemo.get(targetId)!;
    const target = byId.get(targetId)!;
    const sources = sourcesOf.get(targetId) ?? [];
    const merged = sources.reduce((sum, s) => sum + money(s.carried_forward_amount), 0);
    let pool = Math.max(0, merged - money(target.previous_debt)) + settledToward(targetId, depth);
    const shares = new Map<string, number>();
    for (const source of sources) {
      const amount = money(source.carried_forward_amount);
      const settled = Math.min(amount, Math.max(0, pool));
      shares.set(String(source.id), money(settled));
      pool -= settled;
    }
    shareMemo.set(targetId, shares);
    return shares;
  };

  const payViaOf = (targetId: string) => {
    let current = byId.get(targetId)!;
    for (let hop = 0; hop < 24; hop += 1) {
      const next = targets.get(String(current.id));
      if (!next) break;
      current = byId.get(next)!;
    }
    return { ...ref(current), paymentCode: current.payment_code ?? null };
  };

  // Later bills that can still take on debt: not merged away themselves.
  const openTargetsByContract = new Map<string, MergeRow[]>();
  for (const row of rows) {
    if (targets.has(String(row.id)) || money(row.carried_forward_amount) > 0) continue;
    const key = String(row.contract_id ?? "");
    const list = openTargetsByContract.get(key) ?? [];
    list.push(row);
    openTargetsByContract.set(key, list);
  }

  const info = new Map<string, MergeInfo>();
  for (const row of rows) {
    const id = String(row.id);
    const targetId = targets.get(id);
    let mergedInto: MergedInto | null = null;
    let unmerge: MergeInfo["unmerge"] = null;
    if (targetId) {
      const target = byId.get(targetId)!;
      const amount = money(row.carried_forward_amount);
      const settledAmount = sharesFor(targetId, 0).get(id) ?? 0;
      mergedInto = { ...ref(target), amount, settledAmount, state: stateFor(amount, settledAmount), payVia: payViaOf(targetId) };
      let reason: string | null = null;
      if (targets.has(targetId)) reason = `Hóa đơn ${label(target)} đã được gộp tiếp vào hóa đơn sau. Hãy tách hóa đơn ${label(target)} trước.`;
      else if (settledAmount > 0) reason = `Hóa đơn ${label(target)} đã thu tiền cho khoản này, không thể tách.`;
      else if (money(target.previous_debt) + 0.5 < amount) reason = "Khoản nợ này đã được trừ bằng tiền dư của khách, không thể tách.";
      else if (money(target.total_amount) - amount + 0.5 < money(target.paid_amount)) reason = `Hóa đơn ${label(target)} đã thu nhiều hơn phần còn lại sau khi tách.`;
      unmerge = { allowed: reason === null, reason };
    }

    const mergedFrom = (sourcesOf.get(id) ?? []).map((source) => {
      const amount = money(source.carried_forward_amount);
      const settledAmount = sharesFor(id, 0).get(String(source.id)) ?? 0;
      return { ...ref(source), amount, settledAmount, state: stateFor(amount, settledAmount) };
    });

    let mergeCandidate: InvoiceRef | null = null;
    if (!targetId && invoiceRemainingAmount(row) > 0 && money(row.carried_forward_amount) <= 0) {
      const later = (openTargetsByContract.get(String(row.contract_id ?? "")) ?? [])
        .filter((candidate) => String(candidate.id) !== id && period(candidate) > period(row))
        .sort((a, b) => period(b) - period(a));
      if (later[0]) mergeCandidate = ref(later[0]);
    }

    info.set(id, { mergedInto, mergedFrom, mergeCandidate, unmerge });
  }
  return info;
}

/**
 * Earlier bills of a contract whose unpaid remainder a bill for `month/year`
 * would merge, oldest first. Bills already merged elsewhere are left out.
 * Before the 20261111b migration a merged bill kept its remainder, so a bill
 * that some later bill already points at is skipped too.
 */
export function findMergeableDebts(rows: MergeRow[], target: { month: number; year: number; excludeId?: string | null }): MergeSource[] {
  const referenced = new Set(rows.map((row) => row.previous_debt_source_invoice_id).filter(Boolean).map(String));
  return rows
    .filter((row) => String(row.id) !== String(target.excludeId ?? ""))
    .filter((row) => period(row) < period(target))
    .filter((row) => !row.merged_into_invoice_id && money(row.carried_forward_amount) <= 0 && !referenced.has(String(row.id)))
    .map((row) => ({ ...ref(row), amount: invoiceRemainingAmount(row) }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
}

// ── Database ────────────────────────────────────────────────────────────────

const isMissingColumn = (error: any, column: string) =>
  error?.code === "42703" || error?.code === "PGRST204" || new RegExp(column).test(String(error?.message || ""));

let mergeColumnCache: { value: boolean; at: number } | null = null;

/**
 * Whether migration 20261207_invoice_merge has run. Without its column only one
 * bill can be merged per target (the old single link), and manual merge is off.
 * A "no" is re-checked every few minutes so running the migration needs no redeploy.
 */
export async function hasMergeColumn(db: Db): Promise<boolean> {
  if (mergeColumnCache && (mergeColumnCache.value || Date.now() - mergeColumnCache.at < 5 * 60_000)) return mergeColumnCache.value;
  const res = await db.from("invoices").select("merged_into_invoice_id").limit(1);
  const value = !res.error;
  if (res.error && !isMissingColumn(res.error, "merged_into_invoice_id")) {
    console.error("[invoice-merge] column probe failed:", res.error.message);
    return false;
  }
  mergeColumnCache = { value, at: Date.now() };
  return value;
}

/** Test hook. */
export const resetMergeColumnCache = () => {
  mergeColumnCache = null;
};

export async function loadContractInvoices(db: Db, userId: string, contractIds: string[]): Promise<MergeRow[]> {
  const ids = [...new Set(contractIds.filter(Boolean).map(String))];
  if (ids.length === 0) return [];
  const res = await db.from("invoices").select("*").eq("user_id", userId).in("contract_id", ids);
  if (res.error) {
    console.error("[invoice-merge] load invoices failed:", res.error.message);
    return [];
  }
  return (res.data ?? []) as MergeRow[];
}

const involved = (row: any) =>
  money(row?.carried_forward_amount) > 0 || money(row?.previous_debt) > 0 || Boolean(row?.merged_into_invoice_id);

/** Merge status for a page of invoices; reads only contracts that have merged bills. */
export async function loadMergeInfo(db: Db, userId: string, invoices: any[], opts: { all?: boolean } = {}) {
  const contractIds = invoices.filter((row) => opts.all || involved(row)).map((row) => String(row.contract_id ?? ""));
  const rows = await loadContractInvoices(db, userId, contractIds);
  return { info: buildMergeInfo(rows), rows };
}

/**
 * Moves each source's remainder onto the target bill: closes the source (its
 * remainder goes to carried_forward_amount) and links it to the target.
 */
export async function closeMergedSources(db: Db, userId: string, targetId: string, sourceIds: Array<string | null | undefined>) {
  const ids = [...new Set(sourceIds.filter(Boolean).map(String))];
  if (ids.length === 0) return;
  const withLink = await hasMergeColumn(db);
  await Promise.all(ids.map(async (sourceId) => {
    const srcRes = await db
      .from("invoices")
      .select("id,total_amount,paid_amount,carried_forward_amount")
      .eq("id", sourceId)
      .eq("user_id", userId)
      .maybeSingle();
    if (srcRes.error) {
      if (!isMissingColumn(srcRes.error, "carried_forward_amount")) console.error("[invoice-merge] read source failed:", srcRes.error.message);
      return;
    }
    const update = srcRes.data ? carryForwardUpdate(srcRes.data) : null;
    if (!update) return;
    const res = await db
      .from("invoices")
      .update({ ...update, ...(withLink ? { merged_into_invoice_id: targetId } : {}), updated_at: new Date().toISOString() })
      .eq("id", sourceId)
      .eq("user_id", userId);
    if (res.error) console.error("[invoice-merge] close source failed:", res.error.message);
  }));
}

/** Finds every earlier bill merged into `target` (must be called BEFORE deleting `target` because FK is ON DELETE SET NULL). */
export async function findMergedSourceIds(
  db: Db,
  userId: string,
  target: { id: string; previous_debt_source_invoice_id?: string | null },
): Promise<string[]> {
  const ids = new Set<string>();
  if (target.previous_debt_source_invoice_id) ids.add(String(target.previous_debt_source_invoice_id));
  if (await hasMergeColumn(db)) {
    const res = await db.from("invoices").select("id").eq("user_id", userId).eq("merged_into_invoice_id", target.id);
    for (const row of res.data ?? []) ids.add(String(row.id));
  }
  return [...ids];
}

/** Gives every bill merged into `target` its remainder back (the target is being deleted). */
export async function reopenMergedSources(
  db: Db,
  userId: string,
  target: { id: string; previous_debt_source_invoice_id?: string | null },
  preloadedSourceIds?: string[],
) {
  const ids = new Set<string>(preloadedSourceIds ?? []);
  if (ids.size === 0) {
    for (const id of await findMergedSourceIds(db, userId, target)) ids.add(id);
  } else if (target.previous_debt_source_invoice_id) {
    ids.add(String(target.previous_debt_source_invoice_id));
  }
  const withLink = await hasMergeColumn(db);
  await Promise.all([...ids].map(async (sourceId) => {
    const srcRes = await db
      .from("invoices")
      .select("id,total_amount,paid_amount,carried_forward_amount")
      .eq("id", sourceId)
      .eq("user_id", userId)
      .maybeSingle();
    if (srcRes.error || !srcRes.data) return;
    const update = reopenCarriedUpdate(srcRes.data);
    if (!update) return;
    const res = await db
      .from("invoices")
      .update({ ...update, ...(withLink ? { merged_into_invoice_id: null } : {}), updated_at: new Date().toISOString() })
      .eq("id", sourceId)
      .eq("user_id", userId);
    if (res.error) console.error("[invoice-merge] reopen source failed:", res.error.message);
  }));
}

/** Narrows an update to the row as we read it, so a payment landing meanwhile is not overwritten. */
const unchanged = (query: any, row: MergeRow) => {
  let q = query;
  for (const column of ["total_amount", "paid_amount"] as const) {
    const value = row[column];
    q = value === null || value === undefined ? q.is(column, null) : q.eq(column, value);
  }
  return q;
};

export class MergeError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 | 500 = 409) {
    super(message);
  }
}

/** Merges an existing unpaid bill into a later bill of the same contract. */
export async function mergeInvoiceInto(db: Db, userId: string, sourceId: string, targetId?: string | null) {
  if (!(await hasMergeColumn(db))) {
    throw new MergeError("Cơ sở dữ liệu chưa cập nhật tính năng gộp hóa đơn (migration 20261207_invoice_merge).", 400);
  }
  const srcRes = await db.from("invoices").select("*").eq("id", sourceId).eq("user_id", userId).maybeSingle();
  if (srcRes.error || !srcRes.data) throw new MergeError("Không tìm thấy hóa đơn.", 404);
  const rows = await loadContractInvoices(db, userId, [String(srcRes.data.contract_id)]);
  const info = buildMergeInfo(rows).get(String(sourceId));
  const source = rows.find((row) => String(row.id) === String(sourceId)) ?? srcRes.data;

  if (info?.mergedInto) throw new MergeError(`Hóa đơn này đã được gộp vào hóa đơn ${label(info.mergedInto)}.`);
  const amount = invoiceRemainingAmount(source);
  if (amount <= 0) throw new MergeError("Hóa đơn này không còn tiền phải thu.");

  const target = targetId
    ? rows.find((row) => String(row.id) === String(targetId))
    : rows.find((row) => String(row.id) === info?.mergeCandidate?.id);
  if (!target) throw new MergeError(targetId ? "Không tìm thấy hóa đơn nhận gộp trong cùng hợp đồng." : "Chưa có hóa đơn kỳ sau để gộp vào. Hãy lập hóa đơn kỳ mới.", targetId ? 404 : 409);
  if (String(target.id) === String(source.id)) throw new MergeError("Không thể gộp hóa đơn vào chính nó.", 400);
  if (period(target) <= period(source)) throw new MergeError("Chỉ gộp được vào hóa đơn của kỳ sau.", 400);
  if (targetsOf(rows).has(String(target.id)) || money(target.carried_forward_amount) > 0) {
    throw new MergeError(`Hóa đơn ${label(target)} đã được gộp vào hóa đơn khác.`);
  }

  const oldTotal = money(target.total_amount);
  const newTotal = money(oldTotal + amount);
  const targetUpdate: Record<string, unknown> = {
    previous_debt: money(money(target.previous_debt) + amount),
    total_amount: newTotal,
    status: invoiceStatusFor(newTotal, money(target.paid_amount)),
    updated_at: new Date().toISOString(),
  };
  if (!target.previous_debt_source_invoice_id) targetUpdate.previous_debt_source_invoice_id = source.id;
  const tRes = await unchanged(db.from("invoices").update(targetUpdate).eq("id", target.id).eq("user_id", userId), target).select("id");
  if (tRes.error) throw new MergeError(tRes.error.message, 400);
  if (!tRes.data?.length) throw new MergeError("Hóa đơn vừa thay đổi, vui lòng tải lại và thử lại.");

  const closeUpdate = carryForwardUpdate(source)!;
  const sRes = await unchanged(
    db
      .from("invoices")
      .update({ ...closeUpdate, merged_into_invoice_id: target.id, updated_at: new Date().toISOString() })
      .eq("id", source.id)
      .eq("user_id", userId),
    source,
  ).select("id");
  if (sRes.error || !sRes.data?.length) {
    // Undo the target only if it has not been concurrently modified (e.g. paid by SePay).
    await unchanged(
      db
        .from("invoices")
        .update({
          previous_debt: target.previous_debt ?? 0,
          total_amount: target.total_amount,
          status: invoiceStatusFor(oldTotal, money(target.paid_amount)),
          previous_debt_source_invoice_id: target.previous_debt_source_invoice_id ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", target.id)
        .eq("user_id", userId),
      { ...target, total_amount: newTotal },
    );
    throw new MergeError(sRes.error?.message || "Hóa đơn vừa thay đổi, vui lòng tải lại và thử lại.");
  }
  return { sourceId: String(source.id), target: ref(target), amount };
}

/** Splits a merged bill back out of its target, when nothing has been collected for it yet. */
export async function unmergeInvoice(db: Db, userId: string, sourceId: string) {
  const srcRes = await db.from("invoices").select("*").eq("id", sourceId).eq("user_id", userId).maybeSingle();
  if (srcRes.error || !srcRes.data) throw new MergeError("Không tìm thấy hóa đơn.", 404);
  const rows = await loadContractInvoices(db, userId, [String(srcRes.data.contract_id)]);
  const allInfo = buildMergeInfo(rows);
  const info = allInfo.get(String(sourceId));
  if (!info?.mergedInto || !info.unmerge) throw new MergeError("Hóa đơn này chưa được gộp vào hóa đơn nào.", 400);
  if (!info.unmerge.allowed) throw new MergeError(info.unmerge.reason || "Không thể tách hóa đơn này.");

  const source = rows.find((row) => String(row.id) === String(sourceId))!;
  const target = rows.find((row) => String(row.id) === info.mergedInto!.id)!;
  const amount = money(source.carried_forward_amount);
  const newTotal = money(money(target.total_amount) - amount);
  const otherSource = rows.find(
    (row) => String(row.id) !== String(source.id) && allInfo.get(String(row.id))?.mergedInto?.id === String(target.id),
  );
  const targetUpdate: Record<string, unknown> = {
    previous_debt: Math.max(0, money(money(target.previous_debt) - amount)),
    total_amount: newTotal,
    status: invoiceStatusFor(newTotal, money(target.paid_amount)),
    updated_at: new Date().toISOString(),
  };
  if (String(target.previous_debt_source_invoice_id ?? "") === String(source.id)) {
    targetUpdate.previous_debt_source_invoice_id = otherSource?.id ?? null;
  }
  const tRes = await unchanged(db.from("invoices").update(targetUpdate).eq("id", target.id).eq("user_id", userId), target).select("id");
  if (tRes.error) throw new MergeError(tRes.error.message, 400);
  if (!tRes.data?.length) throw new MergeError("Hóa đơn vừa thay đổi, vui lòng tải lại và thử lại.");

  const reopen = reopenCarriedUpdate(source)!;
  const withLink = await hasMergeColumn(db);
  const sRes = await db
    .from("invoices")
    .update({ ...reopen, ...(withLink ? { merged_into_invoice_id: null } : {}), updated_at: new Date().toISOString() })
    .eq("id", source.id)
    .eq("user_id", userId);
  if (sRes.error) {
    console.error("[invoice-merge] reopen on unmerge failed, rolling back target:", sRes.error.message);
    await unchanged(
      db
        .from("invoices")
        .update({
          previous_debt: target.previous_debt ?? 0,
          total_amount: target.total_amount,
          status: invoiceStatusFor(money(target.total_amount), money(target.paid_amount)),
          previous_debt_source_invoice_id: target.previous_debt_source_invoice_id ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", target.id)
        .eq("user_id", userId),
      { ...target, total_amount: newTotal },
    );
    throw new MergeError("Không thể tách hóa đơn lúc này, vui lòng thử lại.", 500);
  }
  return { sourceId: String(source.id), target: ref(target), amount };
}

export type CarryoverResult = {
  previousDebt: number;
  previousCredit: number;
  /** The most recent merged bill (kept in previous_debt_source_invoice_id for older clients). */
  sourceInvoiceId: string | null;
  /** Every earlier bill this invoice would merge, oldest first. */
  sources: MergeSource[];
  /** Credit left after offsetting the merged debt. */
  availableCreditAfterDebt: number;
  /** The untouched credit, for when the owner declines the merge. */
  creditBalance: number;
};

/**
 * What a new bill for `month/year` takes over: the unpaid remainder of every
 * earlier bill of the contract that has not been merged yet, less any credit
 * the tenant has on the contract. Without the merge column only the latest
 * such bill is taken, since only one link can be recorded.
 */
export async function computeCarryover(
  db: Db,
  input: { userId: string; contractId: string; month: number; year: number; excludeInvoiceId?: string | null },
): Promise<CarryoverResult> {
  const [rows, contractRes, multi] = await Promise.all([
    loadContractInvoices(db, input.userId, [input.contractId]),
    db.from("contracts").select("credit_balance").eq("id", input.contractId).eq("user_id", input.userId).maybeSingle(),
    hasMergeColumn(db),
  ]);
  const all = findMergeableDebts(rows, { month: input.month, year: input.year, excludeId: input.excludeInvoiceId });
  const sources = multi ? all : all.slice(-1);
  const owed = money(sources.reduce((sum, source) => sum + source.amount, 0));
  const creditBalance = Math.max(0, money(contractRes?.data?.credit_balance));
  const appliedCredit = Math.min(owed, creditBalance);
  return {
    previousDebt: money(owed - appliedCredit),
    previousCredit: 0,
    sourceInvoiceId: sources.length ? sources[sources.length - 1].id : null,
    sources,
    availableCreditAfterDebt: money(creditBalance - appliedCredit),
    creditBalance,
  };
}
