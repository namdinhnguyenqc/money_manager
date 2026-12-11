import { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cập nhật số dư ví dựa trên giao dịch mới
 * @param db Supabase Client
 * @param walletId ID của ví
 * @param amount Số tiền (luôn là số dương)
 * @param type Loại giao dịch: 'income' (thu) hoặc 'expense' (chi)
 */
export async function updateWalletBalance(
  db: SupabaseClient,
  walletId: string | number,
  amount: number,
  type: 'income' | 'expense',
  userId?: string,
) {
  if (!Number.isFinite(amount) || amount <= 0) return;
  try {
    const isIncome = type === 'income';
    const { error } = await db.rpc('adjust_wallet_balance', {
      wallet_id: walletId,
      amount: amount,
      is_income: isIncome
    });

    if (error) {
      console.error(`[Wallet] Lỗi rpc adjust_wallet_balance cho ví ${walletId}:`, error.message);
      await fallbackUpdateWalletBalance(db, walletId, amount, type, userId);
    }
  } catch (err) {
    console.error(`[Wallet] Lỗi hệ thống khi cập nhật số dư ví ${walletId}:`, err);
  }
}

async function fallbackUpdateWalletBalance(
  db: SupabaseClient,
  walletId: string | number,
  amount: number,
  type: 'income' | 'expense',
  userId?: string,
) {
  let selectQuery = db.from('wallets').select('balance').eq('id', walletId);
  if (userId) selectQuery = selectQuery.eq('user_id', userId);
  const { data: wallet, error: fetchError } = await selectQuery.single();

  if (fetchError || !wallet) {
    console.error(`[Wallet] Fallback: Không tìm thấy ví ${walletId}:`, fetchError?.message);
    return;
  }

  const currentBalance = Number(wallet.balance || 0);
  const newBalance = type === 'income' ? currentBalance + amount : currentBalance - amount;

  let updateQuery = db
    .from('wallets')
    .update({ balance: newBalance, updated_at: new Date().toISOString() })
    .eq('id', walletId)
    .eq('balance', wallet.balance);
  if (userId) updateQuery = updateQuery.eq('user_id', userId);
  const { error: updateError } = await updateQuery;

  if (updateError) {
    console.error(`[Wallet] Fallback: Lỗi cập nhật số dư ví ${walletId}:`, updateError.message);
  }
}
