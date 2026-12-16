import { expect, test, type Page } from "@playwright/test";

async function enableDemoOwnerSession(page: Page, options?: { keepMonthlyLockActive?: boolean }) {
  const keepLock = Boolean(options?.keepMonthlyLockActive);
  await page.addInitScript((shouldKeepLock: boolean) => {
    window.localStorage.setItem("trocare.demoMode", "1");
    window.localStorage.setItem("accessToken", "demo-token");
    window.localStorage.setItem("userRole", "OWNER");
    window.localStorage.setItem("userName", "Chủ trọ Demo");
    window.localStorage.setItem("userEmail", "demo@trocare.app");
    window.localStorage.setItem("userStatus", "ACTIVE");
    window.localStorage.setItem("approvalStatus", "APPROVED");
    window.localStorage.setItem("isProfileCompleted", "true");
    window.localStorage.setItem("onboardingStep", "DONE");
    if (!shouldKeepLock) {
      const now = new Date();
      const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      window.localStorage.setItem(
        "trocare.demoSettings",
        JSON.stringify([
          { key: "monthly_cost_reminder_enabled", value: true, type: "boolean", category: "monthly_costs" },
          { key: "monthly_cost_reminder_day", value: 5, type: "number", category: "monthly_costs" },
          { key: "monthly_cost_lock_enabled", value: true, type: "boolean", category: "monthly_costs" },
          { key: "monthly_cost_completed_periods", value: JSON.stringify(["2026-11", periodKey]), type: "string", category: "monthly_costs" },
        ]),
      );
    }
    document.cookie = "userRole=OWNER; path=/; max-age=604800; samesite=lax";
    document.cookie = "userStatus=ACTIVE; path=/; max-age=604800; samesite=lax";
    document.cookie = "approvalStatus=APPROVED; path=/; max-age=604800; samesite=lax";
    document.cookie = "isProfileCompleted=true; path=/; max-age=604800; samesite=lax";
  }, keepLock);
}

function attachRuntimeMonitors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const localFailures: string[] = [];

  page.on("pageerror", (err) => {
    pageErrors.push(err.message || String(err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (text.includes("GSI_LOGGER") || text.includes("accounts.google.com")) return;
      consoleErrors.push(text);
    }
  });
  page.on("response", (res) => {
    const url = res.url();
    if (url.startsWith("http://localhost:3001") && res.status() >= 400) {
      localFailures.push(`${res.status()} ${url}`);
    }
  });

  return { pageErrors, consoleErrors, localFailures };
}

test.describe("TroCare web-admin full QA suite (production build)", () => {
  test("1. public routes, SEO endpoints, and security/CSP headers", async ({ page, request }) => {
    const { pageErrors, consoleErrors, localFailures } = attachRuntimeMonitors(page);

    // Check security headers on landing page
    const homeRes = await request.get("/");
    expect(homeRes.status()).toBe(200);
    const headers = homeRes.headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");
    expect(headers["x-permitted-cross-domain-policies"]).toBe("none");
    expect(headers["content-security-policy"]).toContain("worker-src 'self'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).not.toContain("fonts.googleapis.com");

    // Check private route sends no-store Cache-Control
    const privateRes = await request.get("/owner/dashboard");
    expect(privateRes.headers()["cache-control"]).toContain("no-store");

    // Check SEO endpoints
    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).toContain("User-Agent");

    // Render public pages in Chromium
    for (const route of ["/", "/login", "/privacy", "/terms", "/delete-account", "/not-authorized"]) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page.locator("body")).not.toBeEmpty();
    }

    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(localFailures, `Local HTTP failures: ${localFailures.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  });

  test("2. auth guard redirects unauthenticated users and login enforces terms agreement", async ({ page }) => {
    const { pageErrors } = attachRuntimeMonitors(page);

    // Unauthenticated access to private owner routes redirects to /login
    await page.goto("/owner/dashboard", { waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/login/);

    // Terms agreement blocks login when unchecked
    const blockedOverlay = page.getByRole("button", { name: /Đồng ý điều khoản để đăng nhập bằng Google/i });
    const termsAlert = page.getByText(/Vui lòng tick đồng ý điều khoản trước khi đăng nhập/i);
    if (await blockedOverlay.isVisible()) {
      await blockedOverlay.click();
      await expect(termsAlert).toBeVisible();
    }

    // Ticking terms clears alert and enables login controls
    await page.getByRole("checkbox").check();
    await expect(termsAlert).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test("3. logout / exit demo clears all sensitive client storage keys", async ({ page }) => {
    await enableDemoOwnerSession(page);
    const { pageErrors } = attachRuntimeMonitors(page);

    await page.goto("/owner/dashboard", { waitUntil: "networkidle" });
    await page.evaluate(() => {
      localStorage.setItem("owner_dashboard_cache:2026-12", '{"cached":true}');
      localStorage.setItem("userPermissions", '["rooms.read"]');
    });

    await page.getByRole("button", { name: /Thoát demo/i }).click();
    await page.waitForURL(/\/($|login)/, { timeout: 10000 });

    const remainingKeys = await page.evaluate(() => ({
      accessToken: localStorage.getItem("accessToken"),
      userRole: localStorage.getItem("userRole"),
      userPermissions: localStorage.getItem("userPermissions"),
      dashboardCache: localStorage.getItem("owner_dashboard_cache:2026-12"),
      demoFlag: localStorage.getItem("trocare.demoMode"),
    }));

    expect(remainingKeys).toEqual({
      accessToken: null,
      userRole: null,
      userPermissions: null,
      dashboardCache: null,
      demoFlag: null,
    });
    expect(pageErrors).toEqual([]);
  });

  test("4. dashboard, rooms search/filter, and room creation form", async ({ page }) => {
    await enableDemoOwnerSession(page);
    const { pageErrors, consoleErrors, localFailures } = attachRuntimeMonitors(page);

    await page.goto("/owner/dashboard", { waitUntil: "networkidle" });
    await expect(page.locator("#main-content")).toBeVisible();
    await expect(page.locator('a[href="#main-content"]')).toHaveCount(1);

    await page.goto("/rooms", { waitUntil: "networkidle" });
    await expect(page.getByText("P101").first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("P102").first()).toBeVisible();

    // Test search filtering
    const searchInput = page.locator('input[placeholder*="Tìm"], input[type="search"]').first();
    if (await searchInput.isVisible()) {
      await searchInput.fill("P201");
      await expect(page.getByText("P201").first()).toBeVisible();
      await searchInput.fill("");
    }

    // Room creation route
    await page.goto("/rooms/new", { waitUntil: "networkidle" });
    await expect(page.locator("#main-content")).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("5. contracts list, detail, print view, and form validation", async ({ page }) => {
    await enableDemoOwnerSession(page);
    const { pageErrors, consoleErrors, localFailures } = attachRuntimeMonitors(page);

    await page.goto("/contracts", { waitUntil: "networkidle" });
    await expect(page.getByText("Nguyễn Văn An").first()).toBeVisible({ timeout: 10000 });

    await page.goto("/contracts/c1", { waitUntil: "networkidle" });
    await expect(page.getByText(/P101|Nguyễn Văn An/).first()).toBeVisible({ timeout: 10000 });

    await page.goto("/contracts/c1/print", { waitUntil: "networkidle" });
    await expect(page.getByText(/HỢP ĐỒNG|Nguyễn Văn An|P101/i).first()).toBeVisible({ timeout: 10000 });

    await page.goto("/contracts/new", { waitUntil: "networkidle" });
    await expect(page.locator("#main-content")).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("6. invoices, Excel export modal (Escape close), detail, receipt, and billing creation", async ({ page }) => {
    await enableDemoOwnerSession(page);
    const { pageErrors, consoleErrors, localFailures } = attachRuntimeMonitors(page);

    await page.goto("/invoices", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Hóa đơn & Kỳ thanh toán/i })).toBeVisible({ timeout: 10000 });

    // Open & close ExportExcelModal with Escape
    await page.getByRole("button", { name: /Xuất Excel/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Month switcher works
    await page.getByRole("button", { name: "Tháng trước", exact: true }).click();
    await expect(page.getByText("T11/2026", { exact: true })).toBeVisible();

    // Invoice detail + receipt + new invoice pages
    await page.goto("/invoices/inv1", { waitUntil: "networkidle" });
    await expect(page.getByText(/P101|Nguyễn Văn An/).first()).toBeVisible({ timeout: 10000 });

    await page.goto("/invoices/inv1/receipt", { waitUntil: "networkidle" });
    await expect(page.getByText(/P101|Nguyễn Văn An|3\.920\.000/).first()).toBeVisible({ timeout: 10000 });

    await page.goto("/invoices/new", { waitUntil: "networkidle" });
    await expect(page.locator("#main-content")).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(localFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("7. deposits, payments, facilities, tenants, cashbook, wallets, profile, feedback, services", async ({ page }) => {
    await enableDemoOwnerSession(page);
    const { pageErrors, consoleErrors, localFailures } = attachRuntimeMonitors(page);

    const shotDir = process.env.QA_SCREENSHOT_DIR;

    await page.goto("/deposits", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Tiền Cọc", exact: true })).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Tất cả" }).click();
    await expect(page.getByText(/Đỗ Thị Em|P103/).first()).toBeVisible({ timeout: 10000 });

    // Open Deposit QR Bill (/deposits/d1) and test 1-click Top-up QR for remaining 1-month deposit
    await page.goto("/deposits/d1", { waitUntil: "networkidle" });
    await expect(page.getByText(/BIÊN NHẬN ĐẶT CỌC|PHIẾU ĐẶT CỌC/i).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Đỗ Thị Em").first()).toBeVisible();
    const topupBtn = page.getByRole("button", { name: /Tạo QR thu nốt cọc|Tạo mã QR thu nốt cọc đủ/i });
    if (await topupBtn.isVisible()) {
      await topupBtn.click();
      await expect(page.getByAltText("QR đặt cọc")).toBeVisible({ timeout: 10000 });
    }
    if (shotDir) await page.screenshot({ path: `${shotDir}/deposit_qr_bill_desktop.png`, fullPage: true });

    await page.goto("/deposits/new", { waitUntil: "networkidle" });
    await expect(page.locator("#main-content")).toBeVisible();
    await expect(page.getByRole("button", { name: /Cọc giữ chỗ 1 phần/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Tạo mã QR gửi khách/i })).toBeVisible();
    if (shotDir) await page.screenshot({ path: `${shotDir}/deposit_new_desktop.png`, fullPage: true });

    await page.goto("/facilities", { waitUntil: "networkidle" });
    await expect(page.getByText("Dãy trọ Minh Anh").first()).toBeVisible({ timeout: 10000 });

    await page.goto("/owner/tenants", { waitUntil: "networkidle" });
    await expect(page.getByText("Nguyễn Văn An").first()).toBeVisible({ timeout: 10000 });

    await page.goto("/owner/tenants/t1", { waitUntil: "networkidle" });
    await expect(page.locator("#main-content")).toBeVisible();

    for (const route of [
      "/payments",
      "/payments/new",
      "/owner/transactions",
      "/owner/transactions/new",
      "/owner/wallets",
      "/owner/services",
      "/owner/profile",
      "/owner/notifications",
      "/owner/feedback",
      "/owner/audit-logs",
    ]) {
      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator("#main-content")).toBeVisible({ timeout: 10000 });
    }

    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(localFailures, `Local HTTP failures: ${localFailures.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  });

  test("8. all 7 /owner/settings tabs + real interactions (save, modal, switch, validation)", async ({ page }) => {
    await enableDemoOwnerSession(page);
    const { pageErrors, consoleErrors, localFailures } = attachRuntimeMonitors(page);

    // Tab 1: SePay & Logs
    await page.goto("/owner/settings?tab=sepay-logs", { waitUntil: "networkidle" });
    await expect(page.getByText("SePay, mã thanh toán và API đối soát")).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: /Thanh toán tĩnh/i }).click();
    await page.getByRole("button", { name: /Cấu hình SePay/i }).click();

    // Tab 2: Zalo
    await page.goto("/owner/settings?tab=zalo", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Kết nối Zalo gửi hóa đơn" })).toBeVisible({ timeout: 10000 });
    const zaloSwitch = page.getByRole("switch", { name: /Tự gửi Zalo khi nhận tiền/i });
    const beforeChecked = await zaloSwitch.getAttribute("aria-checked");
    await zaloSwitch.click();
    expect(await zaloSwitch.getAttribute("aria-checked")).not.toBe(beforeChecked);

    // Tab 3: Pricing Services
    await page.goto("/owner/settings?tab=pricing", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Bảng giá dịch vụ" })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Tiền điện").first()).toBeVisible();
    await page.getByRole("button", { name: /Thêm dịch vụ mới/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: /^Hủy$/i }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Tab 4: Wallets Extension
    await page.goto("/owner/settings?tab=extension", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Mở rộng (Quản lý Ví tiền)" })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Quỹ nhà trọ").first()).toBeVisible();

    // Tab 5: Categories
    await page.goto("/owner/settings?tab=categories", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Danh mục thu chi" })).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: /Khoản chi/i }).click();
    await expect(page.getByText("Sửa chữa").first()).toBeVisible();
    await page.getByRole("button", { name: /Thêm danh mục/i }).click();
    await expect(page.getByText(/Tạo danh mục chi mới/i)).toBeVisible();
    await page.getByRole("button", { name: /Chọn biểu tượng ⚡/i }).click();
    await page.getByRole("button", { name: /^Hủy( bỏ)?$/i }).click();

    // Tab 6: Overdue (select due day + Save -> status banner)
    await page.goto("/owner/settings?tab=overdue", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Hạn thanh toán & quá hạn/i })).toBeVisible({ timeout: 10000 });
    await page.locator("select:visible").first().selectOption("10");
    await page.getByRole("button", { name: /Lưu cấu hình/i }).click();
    await expect(page.getByRole("status")).toContainText("Đã lưu cấu hình thành công");

    // Tab 7: Notifications
    await page.goto("/owner/settings?tab=notifications", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Thông báo hệ thống" })).toBeVisible({ timeout: 10000 });

    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(localFailures, `Local HTTP failures: ${localFailures.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  });

  test("9. responsive layout check (mobile 390x844 & tablet 768x1024) has zero horizontal overflow", async ({ page }) => {
    await enableDemoOwnerSession(page);
    const { pageErrors } = attachRuntimeMonitors(page);

    const viewports = [
      { label: "mobile", width: 390, height: 844 },
      { label: "tablet", width: 768, height: 1024 },
    ];
    const routes = [
      "/",
      "/owner/dashboard",
      "/rooms",
      "/deposits",
      "/deposits/new",
      "/deposits/d1",
      "/invoices",
      "/invoices/inv2",
      "/contracts",
      "/owner/settings?tab=sepay-logs",
      "/owner/settings?tab=pricing",
      "/owner/settings?tab=categories",
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of routes) {
        await page.goto(route, { waitUntil: "networkidle" });
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          overflow.scrollWidth,
          `Overflow on ${vp.label} (${vp.width}px) at ${route}: scrollWidth=${overflow.scrollWidth}`
        ).toBeLessThanOrEqual(overflow.innerWidth + 2);
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test("10. full Deposit QR lifecycle: partial 500k QR creation -> payment -> contract auto-topup prefill -> top-up QR -> forfeit", async ({ page }) => {
    await enableDemoOwnerSession(page);
    const { pageErrors, consoleErrors, localFailures } = attachRuntimeMonitors(page);

    // 1. Create a 500k partial holding QR deposit for vacant room P202 (rent 3,500,000đ/tháng)
    await page.goto("/deposits/new", { waitUntil: "networkidle" });
    await page.locator("select").first().selectOption("r7");
    await page.getByPlaceholder("Nguyễn Văn A").fill("Hoàng Minh Tuấn");
    await page.getByPlaceholder("0901234567").fill("0988777666");

    // Verify live summary shows 500k QR now + 3,000,000đ move-in top-up = 3,500,000đ target
    await expect(page.getByText("Tóm tắt Phiếu Đặt Cọc sẽ gửi khách")).toBeVisible();
    await expect(page.getByText("500.000 ₫", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("3.000.000 ₫", { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: /Tạo phiếu & Xuất mã QR/i }).click();

    // 2. Lands on Deposit QR Bill (/deposits/d_...) with VietQR amount=500000 & TCDEP code
    await expect(page).toHaveURL(/\/deposits\/d_/);
    const depositBillUrl = page.url();
    await expect(page.getByRole("heading", { name: /Phiếu đặt cọc giữ phòng/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Hoàng Minh Tuấn").first()).toBeVisible();
    const qrImg = page.getByAltText("QR đặt cọc");
    await expect(qrImg).toBeVisible();
    const qrSrc1 = await qrImg.getAttribute("src");
    expect(qrSrc1).toContain("img.vietqr.io");
    expect(qrSrc1).toContain("amount=500000");
    expect(qrSrc1).toContain("TCDEP");

    // 3. Confirm receiving the 500k holding deposit
    await page.getByRole("button", { name: /Thu tiền tay|Xác nhận đã thu tiền thủ công/i }).click();
    await page.getByRole("button", { name: /Ghi nhận vào ví/i }).click();
    await expect(page.getByRole("heading", { name: /Biên nhận đặt cọc giữ phòng/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Đã nhận cọc giữ chỗ \(1 phần\)/i).first()).toBeVisible();

    // 4. Click "Tạo hợp đồng" button -> verify it auto-fills tenant & remaining 3,000,000đ supplementary deposit!
    await page.getByRole("link", { name: /Tạo hợp đồng/i }).click();
    await expect(page).toHaveURL(/\/contracts\/new\?room_id=r7/);
    await expect(page.getByText(/Đã thu cọc giữ phòng/i)).toBeVisible({ timeout: 10000 });
    await expect(page.locator('input[placeholder="Nguyễn Văn An"]')).toHaveValue("Hoàng Minh Tuấn");
    const suppInput = page.locator('label:has-text("Thu cọc bổ sung") input[type="number"]');
    await expect(suppInput).toHaveValue("3000000");

    // 5. Click "Mở phiếu cọc QR →" back to Deposit Bill -> generate 3,000,000đ Top-up QR -> then test Forfeit when tenant backs out
    await page.getByRole("link", { name: /Mở phiếu cọc QR/i }).click();
    await expect(page).toHaveURL(depositBillUrl);
    await page.getByRole("button", { name: /Tạo QR thu nốt cọc|Tạo mã QR thu nốt cọc đủ/i }).click();
    await expect(page.getByRole("heading", { name: /THÔNG BÁO ĐÓNG THÊM TIỀN CỌC NHẬN PHÒNG/i })).toBeVisible({ timeout: 10000 });
    const qrSrc2 = await page.getByAltText("QR đặt cọc").getAttribute("src");
    expect(qrSrc2).toContain("amount=3000000");

    // 6. Tenant backs out -> Forfeit deposit via ConfirmDialog (keeps 500k, reopens room P202)
    await page.getByRole("button", { name: /Bỏ cọc/i }).click();
    const confirmDialog = page.getByRole("dialog");
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole("button", { name: /^Xác nhận$/i }).click();
    await expect(page.getByText(/Khách bỏ cọc \(Mất cọc\)/i).first()).toBeVisible({ timeout: 10000 });

    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(localFailures, `Local HTTP failures: ${localFailures.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  });

  test("11. monthly operating cost config (fixed Internet/Trash/Police 400k) auto-prefills lock gate, unlocks & persists", async ({ page }) => {
    await enableDemoOwnerSession(page, { keepMonthlyLockActive: true });
    const { pageErrors, consoleErrors, localFailures } = attachRuntimeMonitors(page);

    // 1. Configure fixed recurring monthly costs in Settings (/owner/settings?tab=monthly-costs)
    await page.goto("/owner/settings?tab=monthly-costs", { waitUntil: "networkidle" });
    await expect(page.getByText("Khoản chi vận hành cố định hằng tháng")).toBeVisible({ timeout: 10000 });
    // Default fixed total = Internet 350k + Rác 120k + Công an 400k = 870.000 ₫
    await expect(page.getByText(/Tổng cố định: 870\.000 ₫\/tháng/i)).toBeVisible();

    // Add 1 quick-preset fixed item ("Vệ sinh hành lang chung (200k)") and save -> total becomes 1.070.000 ₫/tháng
    await page.getByRole("button", { name: /\+ Vệ sinh hành lang chung/i }).click();
    await expect(page.getByText(/Tổng cố định: 1\.070\.000 ₫\/tháng/i)).toBeVisible();
    await page.getByRole("button", { name: /Lưu cấu hình/i }).click();
    await expect(page.getByRole("status")).toContainText("Đã lưu cấu hình thành công");

    // 2. Opening /owner/dashboard triggers blocking lock gate with all 4 fixed items AUTO-PREFILLED!
    await page.goto("/owner/dashboard", { waitUntil: "networkidle" });
    const gateDialog = page.getByRole("dialog");
    await expect(gateDialog).toBeVisible({ timeout: 10000 });
    await expect(gateDialog.getByText(/Đang khóa thao tác · Ping nhắc liên tục/i)).toBeVisible();
    await expect(gateDialog.getByLabel("Số tiền Phí Internet / Wifi")).toHaveValue("350000");
    await expect(gateDialog.getByLabel("Số tiền Phí Rác / Vệ sinh môi trường")).toHaveValue("120000");
    await expect(gateDialog.getByLabel("Số tiền Phí công an / tạm trú")).toHaveValue("400000");
    await expect(gateDialog.getByLabel("Số tiền Vệ sinh hành lang chung")).toHaveValue("200000");

    // 3. Landlord only needs to enter variable Điện EVN & Nước (including odd/non-1000 VND amounts & decimals)!
    await page.locator("#mc-elec-amount").fill("1254321");
    await page.locator("#mc-elec-usage").fill("360.5");
    await page.locator("#mc-water-amount").fill("325750");
    await page.locator("#mc-water-usage").fill("22.4");

    // Live total = 1,070,000 fixed + 1,254,321 elec + 325,750 water = 2,650,071 ₫ across 6 items
    await expect(gateDialog.getByText("2.650.071 ₫")).toBeVisible();
    await expect(gateDialog.getByText(/6 khoản/i)).toBeVisible();

    // 4. Submit -> unlocks workspace immediately
    await gateDialog.getByRole("button", { name: /Lưu chi phí & Mở khóa hệ thống/i }).click();
    await expect(gateDialog).toHaveCount(0, { timeout: 10000 });

    // 5. Verify all recorded operating costs appear in Sổ thu chi (/owner/transactions)
    await page.goto("/owner/transactions", { waitUntil: "networkidle" });
    await expect(page.getByText(/Phí công an \/ tạm trú/i).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Phí Internet \/ Wifi/i).first()).toBeVisible();
    await expect(page.getByText(/Vệ sinh hành lang chung/i).first()).toBeVisible();

    // 6. Verify Settings tab shows period completed
    await page.goto("/owner/settings?tab=monthly-costs", { waitUntil: "networkidle" });
    await expect(page.getByText("Đã chốt chi phí")).toBeVisible({ timeout: 10000 });

    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(localFailures, `Local HTTP failures: ${localFailures.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  });

  test("12. hybrid filter bars, optional co-tenants on contract detail, and standardized system error popup", async ({ page }) => {
    await enableDemoOwnerSession(page);
    const { pageErrors, consoleErrors, localFailures } = attachRuntimeMonitors(page);

    // 1. Verify streamlined 5-tab hybrid filter bar on /invoices + secondary send-status dropdown
    await page.goto("/invoices", { waitUntil: "networkidle" });
    await expect(page.getByRole("combobox", { name: "Lọc theo trạng thái gửi" })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole("button", { name: /^Chưa gửi/i })).toHaveCount(0);

    // 2. Verify streamlined 5-tab hybrid filter bar on /rooms + extra-status dropdown
    await page.goto("/rooms", { waitUntil: "networkidle" });
    await expect(page.getByRole("combobox", { name: "Lọc tình trạng thêm" })).toBeVisible({ timeout: 10000 });

    // 3. Verify optional co-tenants on /contracts/c1 (already has 1 roommate Lê Minh Khoa -> add 2nd with name only!)
    await page.goto("/contracts/c1", { waitUntil: "networkidle" });
    await expect(page.getByText("Người ở cùng (1)")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Lê Minh Khoa")).toBeVisible();

    await page.getByRole("button", { name: /^Quản lý$/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /Thêm người ở cùng/i }).click();
    await dialog.getByLabel("Họ tên người ở cùng 2").fill("Nguyễn Hoàng Nam");
    await dialog.getByLabel("Quan hệ người ở cùng 2").fill("Bạn đại học");
    // Notice phone & CCCD left completely empty (not required!) and occupantCount auto-synced to 3
    await expect(dialog.getByLabel("Tổng số người ở")).toHaveValue("3");
    await dialog.getByRole("button", { name: /Lưu người ở cùng/i }).click();
    await expect(dialog).toHaveCount(0, { timeout: 10000 });

    await expect(page.getByText("Người ở cùng (2)")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Nguyễn Hoàng Nam")).toBeVisible();
    await expect(page.getByText("3 người")).toBeVisible();

    // 4. Verify standardized System Error Popup (HTTP 503 server error + collapsible technical details + close)
    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent("trocare:system-error", {
          detail: {
            kind: "server",
            title: "Máy chủ tạm thời gián đoạn",
            message: "Máy chủ đang khởi động lại hoặc quá tải tạm thời.",
            code: "HTTP_503",
            status: 503,
            endpoint: "/owner/dashboard-init",
            detail: "503 Service Unavailable",
            timestamp: new Date().toISOString(),
          },
        }),
      );
    });
    const errorPopup = page.getByTestId("system-error-popup");
    await expect(errorPopup).toBeVisible({ timeout: 5000 });
    await expect(errorPopup.getByText("Máy chủ tạm thời gián đoạn")).toBeVisible();
    await expect(errorPopup.getByText("HTTP_503")).toBeVisible();
    await errorPopup.getByRole("button", { name: /Chi tiết kỹ thuật/i }).click();
    await expect(errorPopup.getByText("/owner/dashboard-init")).toBeVisible();
    await errorPopup.getByRole("button", { name: /^Đóng$/i }).click();
    await expect(errorPopup).toHaveCount(0);

    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(localFailures, `Local HTTP failures: ${localFailures.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  });
});
