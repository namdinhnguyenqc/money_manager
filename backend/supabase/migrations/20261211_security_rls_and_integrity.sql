-- Security Hardening, RLS Coverage, Function Lockdown & Index Optimization Migration
-- Safe to run repeatedly (idempotent across environments).

-- ============================================================================
-- 1. Lock down SECURITY DEFINER RPCs & fix mutable function search_path
-- ============================================================================
CREATE OR REPLACE FUNCTION public.adjust_wallet_balance(
  wallet_id UUID,
  amount NUMERIC,
  is_income BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF amount IS NULL OR amount <= 0 THEN
    RAISE EXCEPTION 'Wallet adjustment amount must be positive';
  END IF;

  UPDATE public.wallets
  SET balance = balance + (CASE WHEN is_income THEN amount ELSE -amount END),
      updated_at = now()
  WHERE id = wallet_id;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_wallet_balance(UUID, NUMERIC, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_wallet_balance(UUID, NUMERIC, BOOLEAN) FROM anon;
REVOKE ALL ON FUNCTION public.adjust_wallet_balance(UUID, NUMERIC, BOOLEAN) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_wallet_balance(UUID, NUMERIC, BOOLEAN) TO service_role;

DO $$
BEGIN
  IF to_regprocedure('public.apply_invoice_payment_atomic(uuid,uuid,text,numeric,text,date,text,text,jsonb)') IS NOT NULL THEN
    ALTER FUNCTION public.apply_invoice_payment_atomic(uuid, uuid, text, numeric, text, date, text, text, jsonb)
      SET search_path = pg_catalog, public;
    REVOKE ALL ON FUNCTION public.apply_invoice_payment_atomic(uuid, uuid, text, numeric, text, date, text, text, jsonb) FROM PUBLIC;
    REVOKE ALL ON FUNCTION public.apply_invoice_payment_atomic(uuid, uuid, text, numeric, text, date, text, text, jsonb) FROM anon;
    REVOKE ALL ON FUNCTION public.apply_invoice_payment_atomic(uuid, uuid, text, numeric, text, date, text, text, jsonb) FROM authenticated;
    GRANT EXECUTE ON FUNCTION public.apply_invoice_payment_atomic(uuid, uuid, text, numeric, text, date, text, text, jsonb) TO service_role;
  END IF;

  IF to_regprocedure('public.handle_new_user()') IS NOT NULL THEN
    ALTER FUNCTION public.handle_new_user() SET search_path = pg_catalog, public;
    REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
    REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
    REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;
  END IF;

  IF to_regprocedure('public.set_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.set_updated_at() SET search_path = pg_catalog, public;
  END IF;

  IF to_regprocedure('public.update_updated_at_column()') IS NOT NULL THEN
    ALTER FUNCTION public.update_updated_at_column() SET search_path = pg_catalog, public;
  END IF;

  IF to_regprocedure('public.admin_touch_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.admin_touch_updated_at() SET search_path = pg_catalog, public;
  END IF;
END $$;

-- ============================================================================
-- 2. Enable Row Level Security (default-deny for anon/authenticated) on every
--    previously unprotected table in `public`. Backend accesses via service_role.
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  tables_to_protect TEXT[] := ARRAY[
    'users',
    'refresh_tokens',
    'social_accounts',
    'user_profiles',
    'login_logs',
    'system_settings',
    'audit_logs',
    'boarding_houses',
    'facility_blocks',
    'room_types',
    'deposits',
    'deposit_refunds',
    'zalo_connections',
    'zalo_message_templates',
    'tenant_accounts',
    'fcm_tokens',
    'notifications',
    'tenant_categories',
    'tenant_transactions',
    'feedback_reports',
    'feedback_comments',
    'feedback_attachments',
    'feedback_status_logs',
    'roles',
    'permissions',
    'role_permissions',
    'user_permissions',
    'admin_notifications',
    'admin_notification_deliveries',
    'admin_system_configs',
    'rental_buildings',
    'rental_building_staff',
    'rental_rooms',
    'rental_room_availability',
    'rental_room_media',
    'rental_leads',
    'rental_bookings',
    'rental_conversations',
    'rental_conversation_participants',
    'rental_messages',
    'rental_utility_meters',
    'rental_meter_records',
    'rental_notifications',
    'rental_outbox_events',
    'rental_idempotency_keys',
    'rental_audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables_to_protect LOOP
    IF to_regclass('public.' || quote_ident(tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 3. Optimize owner RLS policies to use (SELECT auth.uid()) & TO authenticated
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  owner_tables TEXT[] := ARRAY[
    'wallets',
    'categories',
    'transactions',
    'rooms',
    'tenants',
    'contracts',
    'services',
    'contract_services',
    'invoices',
    'invoice_items',
    'bank_config',
    'trading_categories',
    'trading_items',
    'meter_readings',
    'payment_channels',
    'deposits',
    'deposit_refunds',
    'room_services',
    'room_adjustments',
    'service_price_history',
    'web_push_subscriptions'
  ];
BEGIN
  FOREACH tbl IN ARRAY owner_tables LOOP
    IF to_regclass('public.' || quote_ident(tbl)) IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'user_id'
       ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "Users can only access their own %s" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "%s_owner_policy" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "owner_isolation_policy" ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY "owner_isolation_policy" ON public.%I FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id)',
        tbl
      );
    END IF;
  END LOOP;

  -- Webhook event logs remain SELECT-only for authenticated owners (writes only via service_role)
  IF to_regclass('public.sepay_webhook_events') IS NOT NULL THEN
    ALTER TABLE public.sepay_webhook_events ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "sepay_webhook_events_owner_policy" ON public.sepay_webhook_events;
    DROP POLICY IF EXISTS "owner_isolation_policy" ON public.sepay_webhook_events;
    CREATE POLICY "sepay_webhook_events_owner_select"
      ON public.sepay_webhook_events
      FOR SELECT
      TO authenticated
      USING ((SELECT auth.uid()) = user_id);
  END IF;
END $$;

-- ============================================================================
-- 3b. Fix auth_rls_initplan & multiple_permissive_policies on article CMS tables
-- ============================================================================
DO $$
BEGIN
  IF to_regclass('public.articles') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin can do everything on articles" ON public.articles;
    DROP POLICY IF EXISTS "Public can view published articles" ON public.articles;
    DROP POLICY IF EXISTS "articles_select_policy" ON public.articles;
    DROP POLICY IF EXISTS "articles_admin_insert" ON public.articles;
    DROP POLICY IF EXISTS "articles_admin_update" ON public.articles;
    DROP POLICY IF EXISTS "articles_admin_delete" ON public.articles;

    CREATE POLICY "articles_select_policy" ON public.articles
      FOR SELECT TO public
      USING (
        (status)::text = 'published'::text
        OR EXISTS (
          SELECT 1 FROM public.users
          WHERE users.id = (SELECT auth.uid())
            AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')
        )
      );
    CREATE POLICY "articles_admin_insert" ON public.articles
      FOR INSERT TO authenticated
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "articles_admin_update" ON public.articles
      FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "articles_admin_delete" ON public.articles
      FOR DELETE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
  END IF;

  IF to_regclass('public.article_categories') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin all categories" ON public.article_categories;
    DROP POLICY IF EXISTS "Public read active categories" ON public.article_categories;
    DROP POLICY IF EXISTS "article_categories_select_policy" ON public.article_categories;
    DROP POLICY IF EXISTS "article_categories_admin_insert" ON public.article_categories;
    DROP POLICY IF EXISTS "article_categories_admin_update" ON public.article_categories;
    DROP POLICY IF EXISTS "article_categories_admin_delete" ON public.article_categories;

    CREATE POLICY "article_categories_select_policy" ON public.article_categories
      FOR SELECT TO public
      USING (
        is_active = true
        OR EXISTS (
          SELECT 1 FROM public.users
          WHERE users.id = (SELECT auth.uid())
            AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')
        )
      );
    CREATE POLICY "article_categories_admin_insert" ON public.article_categories
      FOR INSERT TO authenticated
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "article_categories_admin_update" ON public.article_categories
      FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "article_categories_admin_delete" ON public.article_categories
      FOR DELETE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
  END IF;

  IF to_regclass('public.article_authors') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin all authors" ON public.article_authors;
    DROP POLICY IF EXISTS "article_authors_admin_insert" ON public.article_authors;
    DROP POLICY IF EXISTS "article_authors_admin_update" ON public.article_authors;
    DROP POLICY IF EXISTS "article_authors_admin_delete" ON public.article_authors;

    CREATE POLICY "article_authors_admin_insert" ON public.article_authors
      FOR INSERT TO authenticated
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "article_authors_admin_update" ON public.article_authors
      FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "article_authors_admin_delete" ON public.article_authors
      FOR DELETE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
  END IF;

  IF to_regclass('public.article_tags') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin all tags" ON public.article_tags;
    DROP POLICY IF EXISTS "article_tags_admin_insert" ON public.article_tags;
    DROP POLICY IF EXISTS "article_tags_admin_update" ON public.article_tags;
    DROP POLICY IF EXISTS "article_tags_admin_delete" ON public.article_tags;

    CREATE POLICY "article_tags_admin_insert" ON public.article_tags
      FOR INSERT TO authenticated
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "article_tags_admin_update" ON public.article_tags
      FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "article_tags_admin_delete" ON public.article_tags
      FOR DELETE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
  END IF;

  IF to_regclass('public.article_tag_map') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admin all tag map" ON public.article_tag_map;
    DROP POLICY IF EXISTS "article_tag_map_admin_insert" ON public.article_tag_map;
    DROP POLICY IF EXISTS "article_tag_map_admin_update" ON public.article_tag_map;
    DROP POLICY IF EXISTS "article_tag_map_admin_delete" ON public.article_tag_map;

    CREATE POLICY "article_tag_map_admin_insert" ON public.article_tag_map
      FOR INSERT TO authenticated
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "article_tag_map_admin_update" ON public.article_tag_map
      FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')))
      WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
    CREATE POLICY "article_tag_map_admin_delete" ON public.article_tag_map
      FOR DELETE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.users WHERE users.id = (SELECT auth.uid()) AND (users.role)::text IN ('ADMIN', 'SUPER_ADMIN')));
  END IF;
END $$;

-- ============================================================================
-- 4. Fix Concrete Schema Bugs Discovered in Audit
-- ============================================================================

-- 4a. tenant_accounts has trg_tenant_accounts_updated_at trigger referencing NEW.updated_at
DO $$
BEGIN
  IF to_regclass('public.tenant_accounts') IS NOT NULL THEN
    ALTER TABLE public.tenant_accounts
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
  END IF;
END $$;

-- 4b. web_push_subscriptions.user_id pointed at auth.users(id) instead of public.users(id)
DO $$
DECLARE
  con_name TEXT;
BEGIN
  IF to_regclass('public.web_push_subscriptions') IS NOT NULL AND to_regclass('public.users') IS NOT NULL THEN
    SELECT tc.constraint_name INTO con_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.constraint_column_usage ccu
      ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'web_push_subscriptions'
      AND tc.constraint_type = 'FOREIGN KEY'
      AND ccu.table_schema = 'auth'
      AND ccu.table_name = 'users'
    LIMIT 1;

    IF con_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.web_push_subscriptions DROP CONSTRAINT %I', con_name);
      DELETE FROM public.web_push_subscriptions w
      WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = w.user_id);
      ALTER TABLE public.web_push_subscriptions
        ADD CONSTRAINT web_push_subscriptions_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
    END IF;
  END IF;
END $$;

-- 4c. Ensure columns referenced by runtime code exist
DO $$
BEGIN
  IF to_regclass('public.invoices') IS NOT NULL THEN
    ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS due_date DATE;
  END IF;
  IF to_regclass('public.tenants') IS NOT NULL THEN
    ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
  END IF;
  IF to_regclass('public.users') IS NOT NULL AND to_regclass('public.roles') IS NOT NULL THEN
    ALTER TABLE public.users ADD COLUMN IF NOT EXISTS role_id UUID REFERENCES public.roles(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ============================================================================
-- 5. Add Missing Composite, Partial, & Foreign-Key Indexes + Drop Duplicates
-- ============================================================================
DROP INDEX IF EXISTS public.permissions_key_uidx;
DROP INDEX IF EXISTS public.users_role_idx;
DROP INDEX IF EXISTS public.users_status_idx;

DO $$
BEGIN
  IF to_regclass('public.invoices') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_invoices_user_year_month
      ON public.invoices (user_id, year DESC, month DESC);

    CREATE INDEX IF NOT EXISTS idx_invoices_user_unpaid_period
      ON public.invoices (user_id, year DESC, month DESC)
      WHERE status <> 'paid';

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'previous_debt_source_invoice_id'
    ) THEN
      CREATE INDEX IF NOT EXISTS idx_invoices_user_prev_debt_source
        ON public.invoices (user_id, previous_debt_source_invoice_id)
        WHERE previous_debt_source_invoice_id IS NOT NULL;
    END IF;
  END IF;

  IF to_regclass('public.transactions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_transactions_user_wallet_date_desc
      ON public.transactions (user_id, wallet_id, date DESC, created_at DESC);

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name = 'invoice_id'
    ) THEN
      CREATE INDEX IF NOT EXISTS idx_transactions_invoice_id
        ON public.transactions (invoice_id)
        WHERE invoice_id IS NOT NULL;
    END IF;
  END IF;

  IF to_regclass('public.rooms') IS NOT NULL AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'boarding_house_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_rooms_user_boarding_house
      ON public.rooms (user_id, boarding_house_id);
  END IF;

  IF to_regclass('public.contracts') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_contracts_user_room_status
      ON public.contracts (user_id, room_id, status);
  END IF;

  IF to_regclass('public.deposits') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_deposits_active_user_created_desc
      ON public.deposits (user_id, created_at DESC)
      WHERE status = 'active';
  END IF;

  IF to_regclass('public.service_price_history') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_price_history_user_pending_effective
      ON public.service_price_history (user_id, effective_date)
      WHERE applied = false;
  END IF;

  IF to_regclass('public.sepay_webhook_events') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_sepay_webhook_events_user_created
      ON public.sepay_webhook_events (user_id, created_at DESC);
  END IF;
END $$;

-- Clean up unescaped legacy helper left in public schema (if present)
DROP FUNCTION IF EXISTS public.add_column_if_not_exists(TEXT, TEXT, TEXT);

NOTIFY pgrst, 'reload schema';
