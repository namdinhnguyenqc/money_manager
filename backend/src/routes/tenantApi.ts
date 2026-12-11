import { Hono } from "hono";
import { refreshActiveContractSnapshot } from "../utils/billing.js";
import { loadMergeInfo } from "../utils/invoiceMerge.js";
import { buildInvoicePayment, publicAccountFields, resolvePaymentAccount } from "../utils/paymentAccount.js";
import { z } from "zod";
import { supabaseAdmin } from "../lib/supabase.js";
import { requireAuth, requireTenant } from "../middleware/auth.js";
import { registerFcmToken, unregisterFcmToken } from "../services/firebaseService.js";
import { parseJson, toId } from "../utils/validation.js";
import type { AppEnv } from "../types.js";

const tenantApiRoutes = new Hono<AppEnv>();

// Protect all routes under this file
tenantApiRoutes.use("*", requireAuth, requireTenant);

// ─────────────────────────────────────────────────────────
// Zod schemas
// ─────────────────────────────────────────────────────────
const transactionSchema = z.object({
  categoryId: z.string().nullable().optional(),
  type: z.enum(["income", "expense"]),
  amount: z.coerce.number().positive("Số tiền phải lớn hơn 0"),
  description: z.string().nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Định dạng ngày yyyy-mm-dd"),
  source: z.string().optional().default("manual"),
});

const categorySchema = z.object({
  name: z.string().min(1, "Tên danh mục không được để trống"),
  type: z.enum(["income", "expense"]),
  icon: z.string().nullable().optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Mã màu Hex không hợp lệ").nullable().optional(),
});

const registerFcmSchema = z.object({
  token: z.string().min(10, "Token không hợp lệ"),
  deviceType: z.enum(["ios", "android", "web"]),
  deviceName: z.string().optional(),
});

// ─────────────────────────────────────────────────────────
// Profile & Room Info
// ─────────────────────────────────────────────────────────
tenantApiRoutes.get("/me", async (c) => {
  const user = c.get("user");

  try {
    // 1. Fetch tenant_accounts first using indexed user_id (extremely fast lookup)
    const { data: tenantAccount, error: taError } = await supabaseAdmin
      .from("tenant_accounts")
      .select("tenant_id, linked_at")
      .eq("user_id", user.id)
      .maybeSingle();

    if (taError) return c.json({ error: taError.message }, 500);
    if (!tenantAccount) {
      return c.json({ error: "Không tìm thấy hồ sơ người thuê liên kết." }, 404);
    }

    const tenantId = tenantAccount.tenant_id;

    // 2. Fetch tenant profile and contracts in parallel for maximum performance
    const [tenantRes, contractsRes] = await Promise.all([
      supabaseAdmin
        .from("tenants")
        .select("id, name, phone, id_card, address")
        .eq("id", tenantId)
        .maybeSingle(),
      supabaseAdmin
        .from("contracts")
        .select("id, user_id, start_date, end_date, deposit, rent_amount, status, occupant_count, applied_services_snapshot, room_id")
        .eq("tenant_id", tenantId)
    ]);

    if (tenantRes.error) return c.json({ error: tenantRes.error.message }, 500);
    if (!tenantRes.data) {
      return c.json({ error: "Không tìm thấy hồ sơ người thuê." }, 404);
    }

    const tenant = tenantRes.data;
    const allContracts = contractsRes.data || [];
    const activeContracts = allContracts.filter((ctr: any) => ctr.status === "active");
    
    // Sort and get the primary active contract (prefer the one with highest rent_amount if multiple exist)
    const activeContract = activeContracts.sort((a: any, b: any) => 
      Number(b.rent_amount || 0) - Number(a.rent_amount || 0)
    )[0] || null;

    // The tenant sees the same current prices the owner bills, and the real
    // landlord on the printed contract (it used to be hard-coded).
    let landlord: { name: string | null; phone: string | null } | null = null;
    if (activeContract) {
      const ownerId = String(activeContract.user_id);
      const [snapshot, ownerRes, profileRes] = await Promise.all([
        refreshActiveContractSnapshot(supabaseAdmin, ownerId, activeContract),
        supabaseAdmin.from("users").select("name").eq("id", ownerId).maybeSingle(),
        supabaseAdmin.from("user_profiles").select("full_name,phone").eq("user_id", ownerId).maybeSingle(),
      ]);
      activeContract.applied_services_snapshot = snapshot;
      landlord = {
        name: profileRes.data?.full_name || ownerRes.data?.name || null,
        phone: profileRes.data?.phone || null,
      };
    }

    let roomWithBh = null;
    if (activeContract && activeContract.room_id) {
      // 3. Fetch room and boarding house details using primary keys (fastest possible query)
      const { data: room, error: roomError } = await supabaseAdmin
        .from("rooms")
        .select("id, name, price, has_ac, boarding_house_id")
        .eq("id", activeContract.room_id)
        .maybeSingle();

      if (roomError) return c.json({ error: roomError.message }, 500);

      if (room) {
        let boardingHouse = null;
        if (room.boarding_house_id) {
          const { data: bh, error: bhError } = await supabaseAdmin
            .from("boarding_houses")
            .select("id, name, address")
            .eq("id", room.boarding_house_id)
            .maybeSingle();

          if (bhError) return c.json({ error: bhError.message }, 500);
          boardingHouse = bh;
        }

        roomWithBh = {
          id: room.id,
          name: room.name,
          price: room.price,
          has_ac: room.has_ac,
          boarding_houses: boardingHouse,
        };
      }
    }

    return c.json({
      data: {
        userId: user.id,
        tenantId: tenant.id,
        name: tenant.name,
        phone: tenant.phone || user.phone,
        idCard: tenant.id_card,
        address: tenant.address,
        linkedAt: tenantAccount.linked_at,
        activeContractsCount: activeContracts.length,
        contract: activeContract ? {
          id: activeContract.id,
          startDate: activeContract.start_date,
          endDate: activeContract.end_date,
          deposit: activeContract.deposit,
          rentAmount: activeContract.rent_amount,
          status: activeContract.status,
          appliedServices: activeContract.applied_services_snapshot,
          landlord,
          room: roomWithBh ? {
            id: roomWithBh.id,
            name: roomWithBh.name,
            price: roomWithBh.price,
            hasAc: roomWithBh.has_ac,
            boardingHouse: roomWithBh.boarding_houses ? {
              id: roomWithBh.boarding_houses.id,
              name: roomWithBh.boarding_houses.name,
              address: roomWithBh.boarding_houses.address,
            } : null,
          } : null,
        } : null,
      },
    });
  } catch (err: any) {
    console.error("[/tenant/me] Error:", err.message, err);
    return c.json({ error: err.message }, 500);
  }
});

// ─────────────────────────────────────────────────────────
// Dashboard Info
// ─────────────────────────────────────────────────────────
tenantApiRoutes.get("/dashboard", async (c) => {
  const user = c.get("user");

  try {
    // Get tenant account first
    const { data: tenantAccount } = await supabaseAdmin
      .from("tenant_accounts")
      .select("tenant_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!tenantAccount) {
      return c.json({ error: "Renter profile not linked." }, 404);
    }

    const tenantId = tenantAccount.tenant_id;

    // 1. Fetch ALL active contracts for tenant
    const { data: allContracts } = await supabaseAdmin
      .from("contracts")
      .select("id, room_id, rent_amount")
      .eq("tenant_id", tenantId)
      .eq("status", "active");

    let unpaidInvoiceCount = 0;
    let unpaidInvoiceAmount = 0;
    let latestInvoice = null;

    const activeContracts = allContracts || [];
    const primaryContract = activeContracts.sort((a: any, b: any) => 
      Number(b.rent_amount || 0) - Number(a.rent_amount || 0)
    )[0] || null;

    if (allContracts && allContracts.length > 0) {
      const allContractIds = allContracts.map((c) => c.id);

      // Fetch all unpaid invoices across all contracts
      const { data: unpaidInvoices } = await supabaseAdmin
        .from("invoices")
        .select("id, total_amount, paid_amount, month, year, contract_id")
        .in("contract_id", allContractIds)
        .neq("status", "paid");

      if (unpaidInvoices) {
        unpaidInvoiceCount = unpaidInvoices.length;
        unpaidInvoiceAmount = unpaidInvoices.reduce(
          (sum, inv) => sum + (Number(inv.total_amount || 0) - Number(inv.paid_amount || 0)),
          0
        );
      }

      // Fetch latest invoice of the primary active contract (for dashboard preview)
      const targetContractIds = primaryContract ? [primaryContract.id] : allContractIds;
      const { data: latest } = await supabaseAdmin
        .from("invoices")
        .select("*, rooms(name)")
        .in("contract_id", targetContractIds)
        .order("year", { ascending: false })
        .order("month", { ascending: false })
        .limit(1)
        .maybeSingle();

      latestInvoice = latest || null;
    }

    // 2. Fetch current month personal expenses (excluding auto room-invoice payments)
    const now = new Date();
    const startOfMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;

    const { data: txs } = await supabaseAdmin
      .from("tenant_transactions")
      .select("amount")
      .eq("user_id", user.id)
      .eq("type", "expense")
      .neq("source", "auto_invoice")
      .gte("date", startOfMonthStr);

    const monthlyPersonalExpense = txs ? txs.reduce((sum, t) => sum + Number(t.amount || 0), 0) : 0;

    return c.json({
      data: {
        unpaidInvoiceCount,
        unpaidInvoiceAmount,
        monthlyPersonalExpense,
        latestInvoice,
        activeContractsCount: allContracts?.length || 0,
      },
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// ─────────────────────────────────────────────────────────
// Invoices List & Details
// ─────────────────────────────────────────────────────────
tenantApiRoutes.get("/invoices", async (c) => {
  const user = c.get("user");

  try {
    const { data: tenantAccount } = await supabaseAdmin
      .from("tenant_accounts")
      .select("tenant_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!tenantAccount) return c.json({ data: [] });

    const { data: invoices, error } = await supabaseAdmin
      .from("invoices")
      .select(`
        id, user_id, month, year, status, total_amount, paid_amount,
        room_fee, previous_debt,
        payment_code, payment_channel_id, due_date,
        elec_old, elec_new, water_old, water_new,
        created_at, updated_at, contract_id,
        contracts!inner ( tenant_id ),
        rooms ( id, name, boarding_houses ( name, address ) ),
        invoice_items ( id, name, amount, quantity, unit_price )
      `)
      .eq("contracts.tenant_id", tenantAccount.tenant_id)
      .order("year", { ascending: false })
      .order("month", { ascending: false });

    if (error) return c.json({ error: error.message }, 500);

    // Merged bills: which bill each one went into and whether it is paid yet.
    const list = invoices || [];
    const owners = [...new Set(list.map((inv: any) => String(inv.user_id)))];
    const infos = await Promise.all(owners.map((owner) => loadMergeInfo(supabaseAdmin, owner, list.filter((inv: any) => String(inv.user_id) === owner))));
    const info = new Map(infos.flatMap((result) => [...result.info.entries()]));
    return c.json({
      data: list.map((inv: any) => ({
        ...inv,
        mergedInto: info.get(String(inv.id))?.mergedInto ?? null,
        mergedFrom: info.get(String(inv.id))?.mergedFrom ?? [],
      })),
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

tenantApiRoutes.get("/invoices/:id", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "ID hóa đơn không hợp lệ" }, 400);

  try {
    const { data: tenantAccount } = await supabaseAdmin
      .from("tenant_accounts")
      .select("tenant_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!tenantAccount) return c.json({ error: "Access denied" }, 403);

    const { data: invoice, error } = await supabaseAdmin
      .from("invoices")
      .select("*, rooms(*, boarding_houses(*)), contracts(*, tenants(*))")
      .eq("id", id)
      .single();

    if (error || !invoice) return c.json({ error: "Không tìm thấy hóa đơn." }, 404);

    // Verify tenant owns this contract
    if (!invoice.contracts || invoice.contracts.tenant_id !== tenantAccount.tenant_id) {
      return c.json({ error: "Unauthorized access to invoice" }, 403);
    }

    // Fetch invoice items
    const { data: items } = await supabaseAdmin
      .from("invoice_items")
      .select("*")
      .eq("invoice_id", id);

    // Same account and QR as the owner sees. Only public account fields are
    // returned: the channel row also holds the owner's wallet and settings.
    // A merged bill shows the QR of the bill that collects its debt now.
    const merge = await loadMergeInfo(supabaseAdmin, String(invoice.user_id), [invoice], { all: true });
    const mergeInfo = merge.info.get(String(invoice.id)) ?? null;
    const viaId = mergeInfo?.mergedInto?.payVia.id;
    const payer: any = (viaId && merge.rows.find((row) => String(row.id) === viaId)) || invoice;
    const account = await resolvePaymentAccount(supabaseAdmin, String(invoice.user_id), payer.payment_channel_id);
    const payment = buildInvoicePayment(payer, account);
    const paymentChannel = publicAccountFields(account);
    const paymentInvoice = payer === invoice ? null : { id: String(payer.id), month: Number(payer.month), year: Number(payer.year), paymentCode: payer.payment_code ?? null };

    return c.json({
      data: {
        ...invoice,
        items: items || [],
        paymentChannel,
        payment_channel: paymentChannel,
        payment,
        paymentInvoice,
        mergedInto: mergeInfo?.mergedInto ?? null,
        mergedFrom: mergeInfo?.mergedFrom ?? [],
      },
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// ─────────────────────────────────────────────────────────
// Utility readings (Điện, nước)
// ─────────────────────────────────────────────────────────
tenantApiRoutes.get("/utilities", async (c) => {
  const user = c.get("user");

  try {
    const { data: tenantAccount } = await supabaseAdmin
      .from("tenant_accounts")
      .select("tenant_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!tenantAccount) return c.json({ data: [] });

    const { data: contracts } = await supabaseAdmin
      .from("contracts")
      .select("id")
      .eq("tenant_id", tenantAccount.tenant_id);

    if (!contracts || contracts.length === 0) return c.json({ data: [] });
    const contractIds = contracts.map((c) => c.id);

    // Fetch invoices to get readings history
    const { data: invoices, error } = await supabaseAdmin
      .from("invoices")
      .select("id, month, year, elec_old, elec_new, water_old, water_new, rooms(name)")
      .in("contract_id", contractIds)
      .order("year", { ascending: true })
      .order("month", { ascending: true });

    if (error) return c.json({ error: error.message }, 500);

    return c.json({ data: invoices || [] });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// ─────────────────────────────────────────────────────────
// Personal Finance: Transactions CRUD
// ─────────────────────────────────────────────────────────
tenantApiRoutes.get("/transactions", async (c) => {
  const user = c.get("user");
  const limit = Math.min(200, Math.max(1, Number(c.req.query("limit") || 50) || 50));

  try {
    const { data, error } = await supabaseAdmin
      .from("tenant_transactions")
      .select("*, tenant_categories(name, icon, color)")
      .eq("user_id", user.id)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) return c.json({ error: error.message }, 500);
    return c.json({ data: data || [] });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

tenantApiRoutes.post("/transactions", async (c) => {
  const user = c.get("user");
  const parsed = await parseJson(c, transactionSchema);
  if (!parsed.ok) return parsed.response;

  try {
    if (parsed.data.categoryId) {
      const { data: cat } = await supabaseAdmin
        .from("tenant_categories")
        .select("id,user_id")
        .eq("id", parsed.data.categoryId)
        .maybeSingle();
      if (!cat || (cat.user_id && String(cat.user_id) !== String(user.id))) {
        return c.json({ error: "Danh mục không tồn tại hoặc không thuộc quyền sở hữu." }, 404);
      }
    }
    const { data, error } = await supabaseAdmin
      .from("tenant_transactions")
      .insert({
        user_id: user.id,
        category_id: parsed.data.categoryId || null,
        type: parsed.data.type,
        amount: parsed.data.amount,
        description: parsed.data.description || null,
        date: parsed.data.date,
        source: parsed.data.source,
      })
      .select()
      .single();

    if (error) return c.json({ error: error.message }, 400);
    return c.json({ data }, 201);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

tenantApiRoutes.patch("/transactions/:id", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "Giao dịch không hợp lệ" }, 400);

  const parsed = await parseJson(c, transactionSchema);
  if (!parsed.ok) return parsed.response;

  try {
    if (parsed.data.categoryId) {
      const { data: cat } = await supabaseAdmin
        .from("tenant_categories")
        .select("id,user_id")
        .eq("id", parsed.data.categoryId)
        .maybeSingle();
      if (!cat || (cat.user_id && String(cat.user_id) !== String(user.id))) {
        return c.json({ error: "Danh mục không tồn tại hoặc không thuộc quyền sở hữu." }, 404);
      }
    }
    const { data, error } = await supabaseAdmin
      .from("tenant_transactions")
      .update({
        category_id: parsed.data.categoryId || null,
        type: parsed.data.type,
        amount: parsed.data.amount,
        description: parsed.data.description || null,
        date: parsed.data.date,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) return c.json({ error: error.message }, 400);
    if (!data) return c.json({ error: "Không tìm thấy giao dịch hoặc không có quyền." }, 404);

    return c.json({ data });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

tenantApiRoutes.delete("/transactions/:id", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "Giao dịch không hợp lệ" }, 400);

  try {
    const { data, error } = await supabaseAdmin
      .from("tenant_transactions")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .maybeSingle();

    if (error) return c.json({ error: error.message }, 400);
    if (!data) return c.json({ error: "Giao dịch không tồn tại hoặc không có quyền." }, 404);

    return c.json({ success: true, message: "Đã xóa giao dịch thành công." });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// ─────────────────────────────────────────────────────────
// Personal Finance: Categories CRUD
// ─────────────────────────────────────────────────────────
tenantApiRoutes.get("/categories", async (c) => {
  const user = c.get("user");

  try {
    // Get both user custom categories AND system presets (where user_id is the zero UUID or current user)
    const systemUuid = "00000000-0000-0000-0000-000000000000";
    const { data, error } = await supabaseAdmin
      .from("tenant_categories")
      .select("*")
      .or(`user_id.eq.${user.id},user_id.eq.${systemUuid}`)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) return c.json({ error: error.message }, 500);
    return c.json({ data: data || [] });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

tenantApiRoutes.post("/categories", async (c) => {
  const user = c.get("user");
  const parsed = await parseJson(c, categorySchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { data, error } = await supabaseAdmin
      .from("tenant_categories")
      .insert({
        user_id: user.id,
        name: parsed.data.name,
        type: parsed.data.type,
        icon: parsed.data.icon || null,
        color: parsed.data.color || null,
        is_system: false,
      })
      .select()
      .single();

    if (error) return c.json({ error: error.message }, 400);
    return c.json({ data }, 201);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

tenantApiRoutes.patch("/categories/:id", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "Danh mục không hợp lệ" }, 400);

  const parsed = await parseJson(c, categorySchema);
  if (!parsed.ok) return parsed.response;

  try {
    // Only allow updating custom categories, not system ones
    const { data, error } = await supabaseAdmin
      .from("tenant_categories")
      .update({
        name: parsed.data.name,
        type: parsed.data.type,
        icon: parsed.data.icon || null,
        color: parsed.data.color || null,
      })
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("is_system", false)
      .select()
      .single();

    if (error) return c.json({ error: error.message }, 400);
    if (!data) return c.json({ error: "Không tìm thấy danh mục tùy chỉnh hoặc không có quyền." }, 404);

    return c.json({ data });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

tenantApiRoutes.delete("/categories/:id", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "Danh mục không hợp lệ" }, 400);

  try {
    // Soft delete or hard delete custom category
    const { data, error } = await supabaseAdmin
      .from("tenant_categories")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("is_system", false)
      .select()
      .maybeSingle();

    if (error) return c.json({ error: error.message }, 400);
    if (!data) return c.json({ error: "Danh mục không tồn tại hoặc không thể xóa danh mục hệ thống." }, 404);

    return c.json({ success: true, message: "Đã xóa danh mục thành công." });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// ─────────────────────────────────────────────────────────
// In-app Notifications List
// ─────────────────────────────────────────────────────────
tenantApiRoutes.get("/notifications", async (c) => {
  const user = c.get("user");
  const limit = Number(c.req.query("limit") || 50);

  try {
    const { data, error } = await supabaseAdmin
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) return c.json({ error: error.message }, 500);
    return c.json({ data: data || [] });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

tenantApiRoutes.post("/notifications/read-all", async (c) => {
  const user = c.get("user");

  try {
    const { error } = await supabaseAdmin
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("is_read", false);

    if (error) return c.json({ error: error.message }, 400);
    return c.json({ success: true, message: "Đã đánh dấu đọc tất cả thông báo." });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

tenantApiRoutes.patch("/notifications/:id/read", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "ID thông báo không hợp lệ" }, 400);

  try {
    const { data, error } = await supabaseAdmin
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .maybeSingle();

    if (error) return c.json({ error: error.message }, 400);
    if (!data) return c.json({ error: "Không tìm thấy thông báo hoặc không có quyền." }, 404);

    return c.json({ data });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// ─────────────────────────────────────────────────────────
// Firebase Push Token Registration
// ─────────────────────────────────────────────────────────
tenantApiRoutes.post("/fcm/register", async (c) => {
  const user = c.get("user");
  const parsed = await parseJson(c, registerFcmSchema);
  if (!parsed.ok) return parsed.response;

  const result = await registerFcmToken(
    user.id,
    parsed.data.token,
    parsed.data.deviceType,
    parsed.data.deviceName,
    "tenant"
  );

  if (!result.success) {
    return c.json({ error: result.error || "Không thể đăng ký thiết bị nhận thông báo" }, 400);
  }

  return c.json({ success: true, message: "Đăng ký thiết bị nhận thông báo thành công." });
});

tenantApiRoutes.delete("/fcm/unregister", async (c) => {
  const user = c.get("user");
  const body = await c.req.json().catch(() => ({}));
  const token = body?.token;

  if (!token) {
    return c.json({ error: "Thiếu token để hủy đăng ký" }, 400);
  }

  const result = await unregisterFcmToken(user.id, token);

  if (!result.success) {
    return c.json({ error: result.error || "Không thể hủy đăng ký thiết bị" }, 400);
  }

  return c.json({ success: true, message: "Hủy đăng ký nhận thông báo thành công." });
});

export default tenantApiRoutes;
