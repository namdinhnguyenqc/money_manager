import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Resolve the SePay payment channel (with a linked wallet + auto-reconcile enabled)
 * for a given invoice or deposit. Falls back to matching by the inbound bank account
 * number or the owner's default enabled SePay channel.
 *
 * Shared by the webhook handler and the manual reprocess endpoint so the two
 * paths never drift apart.
 */
export async function resolveSepayChannel(
  db: SupabaseClient,
  params: { invoice?: any; deposit?: any; accountNumber?: string | null },
): Promise<any | null> {
  const target = params.invoice ?? params.deposit;
  const { accountNumber } = params;
  if (!target?.user_id) return null;

  let channel: any = null;
  if (target.payment_channel_id) {
    const channelRes = await db
      .from("payment_channels")
      .select("*")
      .eq("id", target.payment_channel_id)
      .eq("user_id", target.user_id)
      .maybeSingle();
    channel = channelRes.data;
  }

  const usable = (ch: any) =>
    ch?.provider === "sepay" &&
    ch?.enabled !== false &&
    Boolean(ch?.wallet_id) &&
    ch?.auto_reconcile_enabled === true;

  if (!usable(channel) && accountNumber) {
    const channelRes = await db
      .from("payment_channels")
      .select("*")
      .eq("user_id", target.user_id)
      .eq("provider", "sepay")
      .eq("account_no", accountNumber)
      .eq("enabled", true)
      .limit(1)
      .maybeSingle();
    if (usable(channelRes.data)) {
      channel = channelRes.data;
    } else {
      const normAcc = String(accountNumber).replace(/[^0-9A-Za-z]/g, "").toUpperCase();
      if (normAcc) {
        const allRes = await db
          .from("payment_channels")
          .select("*")
          .eq("user_id", target.user_id)
          .eq("provider", "sepay")
          .eq("enabled", true);
        const matched = (allRes.data ?? []).find(
          (ch: any) =>
            usable(ch) &&
            String(ch.account_no || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase() === normAcc,
        );
        if (matched) channel = matched;
      }
    }
  }

  if (!usable(channel)) {
    const defaultRes = await db
      .from("payment_channels")
      .select("*")
      .eq("user_id", target.user_id)
      .eq("provider", "sepay")
      .eq("enabled", true)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: true });
    const fallback = (defaultRes.data ?? []).find(usable);
    if (fallback) channel = fallback;
  }

  return usable(channel) ? channel : null;
}
