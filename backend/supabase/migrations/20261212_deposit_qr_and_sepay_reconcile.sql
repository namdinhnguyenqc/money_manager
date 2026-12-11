-- Migration: Deposit QR Billing, Partial vs Full Deposit Lifecycle & SePay Auto-Reconciliation
-- 1. Extend public.deposits for QR billing, partial holding vs full target deposit, and auto-reconcile

ALTER TABLE public.deposits
  ADD COLUMN IF NOT EXISTS deposit_mode text NOT NULL DEFAULT 'full',
  ADD COLUMN IF NOT EXISTS target_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_code text,
  ADD COLUMN IF NOT EXISTS payment_channel_id uuid REFERENCES public.payment_channels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS wallet_id uuid REFERENCES public.wallets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS hold_until date,
  ADD COLUMN IF NOT EXISTS transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.deposits'::regclass
      AND conname = 'deposits_deposit_mode_check'
  ) THEN
    ALTER TABLE public.deposits
      ADD CONSTRAINT deposits_deposit_mode_check
      CHECK (deposit_mode IN ('partial', 'full'));
  END IF;
END $$;

-- Backfill existing deposit rows (all legacy rows were already collected upfront)
UPDATE public.deposits
SET
  target_amount = CASE WHEN COALESCE(target_amount, 0) <= 0 THEN COALESCE(amount, 0) ELSE target_amount END,
  paid_amount = CASE
    WHEN COALESCE(paid_amount, 0) <= 0 AND status IN ('active', 'transferred', 'forfeited', 'refunded')
      THEN COALESCE(amount, 0)
    ELSE COALESCE(paid_amount, 0)
  END
WHERE COALESCE(target_amount, 0) <= 0
   OR (COALESCE(paid_amount, 0) <= 0 AND status IN ('active', 'transferred', 'forfeited', 'refunded'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_payment_code_unique
  ON public.deposits (payment_code)
  WHERE payment_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_deposits_payment_channel_id
  ON public.deposits (payment_channel_id)
  WHERE payment_channel_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_deposits_wallet_id
  ON public.deposits (wallet_id)
  WHERE wallet_id IS NOT NULL;

-- 2. Link public.sepay_webhook_events to deposits
ALTER TABLE public.sepay_webhook_events
  ADD COLUMN IF NOT EXISTS deposit_id uuid REFERENCES public.deposits(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sepay_webhook_events_deposit_id
  ON public.sepay_webhook_events (deposit_id)
  WHERE deposit_id IS NOT NULL;

-- 3. Atomic Deposit Payment & SePay Reconciliation RPC
CREATE OR REPLACE FUNCTION public.apply_deposit_payment_atomic(
  p_deposit_id uuid,
  p_user_id uuid,
  p_wallet_id text,
  p_amount numeric,
  p_source text,
  p_date date,
  p_description text,
  p_external_ref text DEFAULT NULL::text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_deposit       public.deposits%ROWTYPE;
  v_existing_tx   public.transactions%ROWTYPE;
  v_requested     numeric;
  v_target        numeric;
  v_current_paid  numeric;
  v_max_remaining numeric;
  v_allocated     numeric;
  v_overpaid      numeric;
  v_next_paid     numeric;
  v_next_amount   numeric;
  v_next_status   text;
  v_tx_id         uuid;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Not authorized to apply deposit payment for this user';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Số tiền thanh toán cọc không hợp lệ.');
  END IF;

  SELECT * INTO v_deposit
  FROM public.deposits
  WHERE id = p_deposit_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Không tìm thấy phiếu đặt cọc.');
  END IF;

  IF v_deposit.status IN ('cancelled', 'refunded', 'forfeited', 'transferred') THEN
    RETURN jsonb_build_object('error', 'Phiếu đặt cọc này đã đóng hoặc đã chuyển vào hợp đồng.');
  END IF;

  PERFORM 1
  FROM public.wallets
  WHERE id = p_wallet_id::uuid AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Ví nhận tiền cọc không tồn tại hoặc không thuộc tài khoản chủ trọ.');
  END IF;

  IF p_external_ref IS NOT NULL THEN
    SELECT * INTO v_existing_tx
    FROM public.transactions
    WHERE user_id = p_user_id AND external_ref = p_external_ref
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'ok', true,
        'idempotent', true,
        'transaction_id', v_existing_tx.id,
        'allocated_amount', COALESCE((v_existing_tx.metadata->>'allocated_amount')::numeric, 0),
        'overpaid_amount', COALESCE((v_existing_tx.metadata->>'overpaid_amount')::numeric, 0),
        'status', v_deposit.status,
        'next_paid', COALESCE(v_deposit.paid_amount, 0),
        'target_amount', GREATEST(COALESCE(v_deposit.target_amount, 0), COALESCE(v_deposit.amount, 0))
      );
    END IF;
  END IF;

  v_requested     := GREATEST(COALESCE(v_deposit.amount, 0), 0);
  v_target        := GREATEST(COALESCE(v_deposit.target_amount, v_requested), v_requested);
  v_current_paid  := GREATEST(COALESCE(v_deposit.paid_amount, 0), 0);
  v_max_remaining := GREATEST(0, v_target - v_current_paid);

  IF v_max_remaining <= 0 THEN
    RETURN jsonb_build_object('error', 'Phiếu đặt cọc này đã được thanh toán đầy đủ.');
  END IF;

  v_allocated   := LEAST(p_amount, v_max_remaining);
  v_overpaid    := GREATEST(0, p_amount - v_max_remaining);
  v_next_paid   := v_current_paid + v_allocated;
  v_next_amount := GREATEST(v_requested, v_next_paid);
  v_next_status := CASE
    WHEN v_next_paid >= v_requested THEN 'active'
    WHEN v_deposit.status = 'active' THEN 'active'
    ELSE 'pending'
  END;

  UPDATE public.rooms
  SET status = 'reserved',
      updated_at = now()
  WHERE id = v_deposit.room_id
    AND user_id = p_user_id
    AND lower(COALESCE(status, '')) IN ('vacant', 'available', 'reserved', '');

  INSERT INTO public.transactions (
    user_id, type, amount, description, category_id,
    wallet_id, image_uri, date, invoice_id, contract_id,
    source, external_ref, metadata, created_at, updated_at
  )
  VALUES (
    p_user_id, 'income', p_amount, p_description, NULL,
    p_wallet_id::uuid, NULL, p_date, NULL, v_deposit.contract_id,
    p_source, p_external_ref,
    p_metadata || jsonb_build_object(
      'is_deposit', true,
      'deposit_id', p_deposit_id,
      'allocated_amount', v_allocated,
      'overpaid_amount', v_overpaid,
      'payment_code', v_deposit.payment_code
    ),
    now(), now()
  )
  RETURNING id INTO v_tx_id;

  UPDATE public.deposits
  SET paid_amount = v_next_paid,
      amount = v_next_amount,
      status = v_next_status,
      wallet_id = p_wallet_id::uuid,
      transaction_id = v_tx_id,
      updated_at = now()
  WHERE id = p_deposit_id AND user_id = p_user_id;

  UPDATE public.wallets
  SET balance = COALESCE(balance, 0) + p_amount,
      updated_at = now()
  WHERE id = p_wallet_id::uuid AND user_id = p_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'transaction_id', v_tx_id,
    'allocated_amount', v_allocated,
    'overpaid_amount', v_overpaid,
    'status', v_next_status,
    'next_paid', v_next_paid,
    'target_amount', v_target,
    'is_fully_funded', (v_next_paid >= v_target)
  );
EXCEPTION
  WHEN unique_violation THEN
    IF p_external_ref IS NOT NULL THEN
      SELECT * INTO v_existing_tx
      FROM public.transactions
      WHERE user_id = p_user_id AND external_ref = p_external_ref
      LIMIT 1;

      IF FOUND THEN
        RETURN jsonb_build_object(
          'ok', true,
          'idempotent', true,
          'transaction_id', v_existing_tx.id,
          'allocated_amount', COALESCE((v_existing_tx.metadata->>'allocated_amount')::numeric, 0),
          'overpaid_amount', COALESCE((v_existing_tx.metadata->>'overpaid_amount')::numeric, 0),
          'status', v_deposit.status,
          'next_paid', COALESCE(v_deposit.paid_amount, 0),
          'target_amount', v_target
        );
      END IF;
    END IF;
    RAISE;
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_deposit_payment_atomic(uuid, uuid, text, numeric, text, date, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_deposit_payment_atomic(uuid, uuid, text, numeric, text, date, text, text, jsonb) TO service_role;
