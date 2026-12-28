-- Add email/password authentication support for owner accounts
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS password_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_users_lower_email
  ON public.users (lower(email));
