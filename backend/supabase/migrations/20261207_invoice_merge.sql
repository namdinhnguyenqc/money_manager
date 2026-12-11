-- Gộp hóa đơn: một hóa đơn thu luôn phần nợ của các hóa đơn cũ cùng hợp đồng.
--
-- Ví dụ: T10 chưa trả. Lập T11 có gộp nợ: T11 cộng thêm khoản nợ T10, khách quét
-- một QR trả hết, và khi tiền về thì cả T10 lẫn T11 đều hiện "đã thanh toán".
--
-- Trước đây chỉ gộp được đúng tháng liền trước, vì mỗi hóa đơn chỉ lưu được một
-- liên kết (previous_debt_source_invoice_id nằm trên hóa đơn mới). Cột mới
-- merged_into_invoice_id nằm trên hóa đơn cũ và trỏ tới hóa đơn đã nhận nợ, nên
-- một hóa đơn có thể gộp nhiều hóa đơn cũ (T8, T9, T10 vào T11).
--
-- Chạy lại nhiều lần vẫn an toàn. File này gồm luôn phần của
-- 20261111b_carry_forward_closes_source_invoice.sql cho môi trường chưa chạy nó.

-- 1. Cột ghi số tiền đã chuyển sang hóa đơn sau (từ 20261111b).
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS carried_forward_amount numeric(18,2) NOT NULL DEFAULT 0;

UPDATE public.invoices AS src
SET carried_forward_amount = src.total_amount - src.paid_amount,
    total_amount = src.paid_amount,
    status = 'paid',
    updated_at = now()
WHERE src.total_amount > src.paid_amount
  AND src.carried_forward_amount = 0
  AND EXISTS (
    SELECT 1
    FROM public.invoices AS nxt
    WHERE nxt.previous_debt_source_invoice_id = src.id
      AND nxt.user_id = src.user_id
  );

-- 2. Hóa đơn cũ trỏ tới hóa đơn đã nhận nợ của nó.
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS merged_into_invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS invoices_merged_into_invoice_id_idx
  ON public.invoices (merged_into_invoice_id)
  WHERE merged_into_invoice_id IS NOT NULL;

-- 3. Điền liên kết cho các lần gộp trước đây.
UPDATE public.invoices AS src
SET merged_into_invoice_id = nxt.id
FROM public.invoices AS nxt
WHERE nxt.previous_debt_source_invoice_id = src.id
  AND nxt.user_id = src.user_id
  AND src.merged_into_invoice_id IS NULL
  AND src.carried_forward_amount > 0;

NOTIFY pgrst, 'reload schema';
