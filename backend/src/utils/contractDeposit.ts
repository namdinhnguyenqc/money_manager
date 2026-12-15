// Tiền cọc của một hợp đồng: one number everywhere.
//
// The deposit used to live in two places that never updated each other:
//   - contracts.deposit, the figure typed on the contract;
//   - the deposits ledger (rows of type "contract" linked to the contract),
//     which records the money actually received, cancelled or refunded.
// Editing the contract left the ledger alone, and cancelling a deposit in the
// ledger left the contract alone, so the move-out screen (which read the
// contract) could refund money that was never held, or too little.
//
// The ledger is the truth: it is what was really collected. The contract's
// figure is only used for contracts that have no ledger row at all (older
// data, or a contract signed with no deposit).

type Db = { from: (table: string) => any };

export type DepositLedgerRow = {
  id?: string;
  contract_id?: string | null;
  type?: string | null;
  status?: string | null;
  amount?: number | string | null;
  paid_amount?: number | string | null;
  created_at?: string | null;
};

export type HeldDeposit = {
  /** The deposit the owner holds for this contract now. */
  held: number;
  /** What contracts.deposit says. */
  contractDeposit: number;
  source: "ledger" | "contract";
  /** The contract's figure disagrees with the ledger. */
  mismatch: boolean;
};

const num = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
};

/** Statuses of a ledger row whose money the owner no longer holds. */
const CLOSED = new Set(["cancelled", "refunded", "forfeited", "transferred", "converted"]);

export function heldDeposit(contract: { deposit?: unknown }, rows: DepositLedgerRow[]): HeldDeposit {
  const contractDeposit = num(contract.deposit);
  const ledger = (rows ?? []).filter((row) => String(row.type || "contract") === "contract");
  if (ledger.length === 0) return { held: contractDeposit, contractDeposit, source: "contract", mismatch: false };
  const held = ledger
    .filter((row) => !CLOSED.has(String(row.status || "").toLowerCase()))
    .reduce((sum, row) => sum + num(row.paid_amount ?? row.amount), 0);
  return { held, contractDeposit, source: "ledger", mismatch: held !== contractDeposit };
}

/** Held deposit for each contract, read in one query. */
export async function loadHeldDeposits(db: Db, userId: string, contracts: Array<{ id: string; deposit?: unknown }>) {
  const ids = [...new Set(contracts.map((c) => String(c.id)).filter(Boolean))];
  const result = new Map<string, HeldDeposit>();
  if (ids.length === 0) return result;
  const res = await db
    .from("deposits")
    .select("id,contract_id,type,status,amount,paid_amount,created_at")
    .eq("user_id", userId)
    .in("contract_id", ids);
  if (res.error) console.error("[contract-deposit] ledger read failed:", res.error.message);
  const rows: DepositLedgerRow[] = res.error ? [] : res.data ?? [];
  for (const contract of contracts) {
    result.set(String(contract.id), heldDeposit(contract, rows.filter((row) => String(row.contract_id) === String(contract.id))));
  }
  return result;
}

/**
 * The owner changed the deposit on the contract: the ledger follows, so the
 * deposits page and the move-out screen show the same figure.
 */
export async function setContractDepositInLedger(
  db: Db,
  userId: string,
  contract: { id: string; room_id?: string | null; start_date?: string | null },
  deposit: number,
  extra: { tenantName?: string | null; tenantPhone?: string | null; roomName?: string | null } = {},
) {
  const amount = Math.max(0, num(deposit));
  const res = await db
    .from("deposits")
    .select("id,contract_id,type,status,amount,paid_amount,created_at")
    .eq("user_id", userId)
    .eq("contract_id", contract.id)
    .eq("type", "contract");
  if (res.error) {
    console.error("[contract-deposit] ledger read failed:", res.error.message);
    return;
  }
  const open = ((res.data ?? []) as DepositLedgerRow[])
    .filter((row) => !CLOSED.has(String(row.status || "").toLowerCase()))
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const now = new Date().toISOString();

  if (open.length > 0) {
    // One open row carries the whole deposit; any other open row is folded into it.
    const [keep, ...rest] = open;
    // A row still waiting for its QR payment keeps what was actually paid.
    const waiting = String(keep.status || "").toLowerCase() === "pending";
    const upd = await db
      .from("deposits")
      .update(
        waiting
          ? { amount, target_amount: amount, updated_at: now }
          : { amount, target_amount: amount, paid_amount: amount, status: amount > 0 ? "active" : "cancelled", updated_at: now },
      )
      .eq("id", keep.id)
      .eq("user_id", userId);
    if (upd.error) console.error("[contract-deposit] ledger update failed:", upd.error.message);
    if (rest.length > 0) {
      await db
        .from("deposits")
        .update({ status: "cancelled", note: "Gộp vào phiếu cọc hợp đồng khi sửa tiền cọc", updated_at: now })
        .in("id", rest.map((row) => row.id))
        .eq("user_id", userId);
    }
    return;
  }
  if (amount <= 0) return;
  const ins = await db.from("deposits").insert({
    user_id: userId,
    room_id: contract.room_id ?? null,
    contract_id: contract.id,
    tenant_name: extra.tenantName || "Khách thuê",
    tenant_phone: extra.tenantPhone || "",
    deposit_mode: "full",
    amount,
    target_amount: amount,
    paid_amount: amount,
    type: "contract",
    status: "active",
    recorded_at: String(contract.start_date || now).slice(0, 10),
    note: `Tiền cọc hợp đồng${extra.roomName ? ` phòng ${extra.roomName}` : ""}`,
  });
  if (ins.error) console.error("[contract-deposit] ledger insert failed:", ins.error.message);
}

/**
 * A ledger row of an active contract changed (cancelled, refunded, paid):
 * the contract's figure follows the ledger.
 */
export async function syncContractDepositFromLedger(db: Db, userId: string, contractId: string | null | undefined) {
  if (!contractId) return;
  const cRes = await db.from("contracts").select("id,deposit,status").eq("id", contractId).eq("user_id", userId).maybeSingle();
  if (cRes.error || !cRes.data || String(cRes.data.status) !== "active") return;
  const held = (await loadHeldDeposits(db, userId, [cRes.data])).get(String(contractId));
  if (!held || held.source !== "ledger" || !held.mismatch) return;
  const upd = await db
    .from("contracts")
    .update({ deposit: held.held, updated_at: new Date().toISOString() })
    .eq("id", contractId)
    .eq("user_id", userId);
  if (upd.error) console.error("[contract-deposit] contract sync failed:", upd.error.message);
}
