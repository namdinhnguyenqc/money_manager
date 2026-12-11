import type { SupabaseClient } from "@supabase/supabase-js";

export type ApplyDepositPaymentInput = {
  deposit: any;
  amount: number;
  walletId: string;
  source: "manual" | "sepay" | "bank_transfer" | "cash";
  date?: string | null;
  note?: string;
  externalRef?: string | null;
  metadata?: Record<string, unknown>;
  roomName?: string | null;
};

export type ApplyDepositPaymentResult = {
  deposit: any;
  transaction: any;
  allocatedAmount: number;
  overpaidAmount: number;
  status: "active" | "pending";
  nextPaid: number;
  targetAmount: number;
  isFullyFunded: boolean;
  idempotent: boolean;
};

const toDateOnly = (value?: string | null): string => {
  if (!value) return new Date().toISOString().split("T")[0];
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().split("T")[0];
  return String(value).slice(0, 10);
};

export async function applyDepositPayment(
  db: SupabaseClient,
  input: ApplyDepositPaymentInput,
): Promise<{ data?: ApplyDepositPaymentResult; error?: string }> {
  const deposit = input.deposit;
  if (!deposit?.id) return { error: "Deposit is required." };
  if ((input.amount ?? 0) <= 0) return { error: "Số tiền thanh toán cọc không hợp lệ." };

  const sourceLabel =
    input.source === "sepay"
      ? "SePay"
      : input.source === "bank_transfer"
      ? "Chuyển khoản"
      : input.source === "cash"
      ? "Tiền mặt"
      : "Thủ công";

  const wasAlreadyPaidSome = Number(deposit.paid_amount || 0) > 0;
  const stageLabel = wasAlreadyPaidSome ? "Thu tiền cọc bổ sung" : "Thu tiền cọc giữ chỗ";

  // Keep "tiền cọc" in description + metadata.is_deposit=true so cashflow reports
  // strictly exclude deposit funds from operating revenue/fees.
  const description = [
    `${stageLabel} Phòng ${input.roomName || deposit.room_name || deposit.room_id} - ${deposit.tenant_name || "Khách thuê"}`,
    sourceLabel,
    input.note,
  ]
    .filter(Boolean)
    .join(" · ");

  const { data: rpcResult, error: rpcError } = await db.rpc("apply_deposit_payment_atomic", {
    p_deposit_id: deposit.id,
    p_user_id: deposit.user_id,
    p_wallet_id: String(input.walletId),
    p_amount: input.amount,
    p_source: input.source,
    p_date: toDateOnly(input.date),
    p_description: description,
    p_external_ref: input.externalRef ?? null,
    p_metadata: {
      ...(input.metadata ?? {}),
      is_deposit: true,
      deposit_id: deposit.id,
    },
  });

  if (rpcError) {
    return { error: rpcError.message };
  }

  const result = (rpcResult || {}) as Record<string, any>;
  if (result.error) {
    return { error: String(result.error) };
  }

  const { data: updatedDeposit, error: depError } = await db
    .from("deposits")
    .select("*")
    .eq("id", deposit.id)
    .eq("user_id", deposit.user_id)
    .single();

  if (depError) {
    return { error: depError.message || "Không tải lại được phiếu đặt cọc." };
  }

  const { data: newTx, error: txError } = await db
    .from("transactions")
    .select("*")
    .eq("id", result.transaction_id)
    .single();

  if (txError) {
    return { error: txError.message || "Không tải được giao dịch thu tiền cọc." };
  }

  const nextPaid = Number(result.next_paid ?? updatedDeposit.paid_amount ?? 0);
  const targetAmount = Number(result.target_amount ?? updatedDeposit.target_amount ?? updatedDeposit.amount ?? 0);

  return {
    data: {
      deposit: updatedDeposit,
      transaction: newTx,
      allocatedAmount: Number(result.allocated_amount || 0),
      overpaidAmount: Number(result.overpaid_amount || 0),
      status: (result.status || updatedDeposit.status) as "active" | "pending",
      nextPaid,
      targetAmount,
      isFullyFunded: Boolean(result.is_fully_funded ?? (targetAmount > 0 && nextPaid >= targetAmount)),
      idempotent: result.idempotent === true,
    },
  };
}
