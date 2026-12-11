import { expect, test, type Page } from "@playwright/test";

async function enableDemoOwnerSession(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("trocare.demoMode", "1");
    window.localStorage.setItem("accessToken", "demo-token");
    window.localStorage.setItem("userRole", "OWNER");
    window.localStorage.setItem("userName", "Chủ trọ Demo");
    window.localStorage.setItem("userEmail", "demo@trocare.app");
    window.localStorage.setItem("userStatus", "ACTIVE");
    window.localStorage.setItem("approvalStatus", "APPROVED");
    window.localStorage.setItem("isProfileCompleted", "true");
    window.localStorage.setItem("onboardingStep", "DONE");
    document.cookie = "userRole=OWNER; path=/; max-age=604800; samesite=lax";
    document.cookie = "userStatus=ACTIVE; path=/; max-age=604800; samesite=lax";
    document.cookie = "approvalStatus=APPROVED; path=/; max-age=604800; samesite=lax";
    document.cookie = "isProfileCompleted=true; path=/; max-age=604800; samesite=lax";
  });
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

    await page.goto("/deposits", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Tiền Cọc", exact: true })).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Tất cả" }).click();
    await expect(page.getByText(/Đỗ Thị Em|P103/).first()).toBeVisible({ timeout: 10000 });

    await page.goto("/deposits/new", { waitUntil: "networkidle" });
    await expect(page.locator("#main-content")).toBeVisible();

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
    await page.getByRole("button", { name: /Hủy bỏ/i }).click();

    // Tab 6: Overdue (select due day + Save -> status banner)
    await page.goto("/owner/settings?tab=overdue", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Hạn thanh toán & quá hạn" })).toBeVisible({ timeout: 10000 });
    await page.locator("select").first().selectOption("10");
    await page.getByRole("button", { name: /Lưu cấu hình hạn thanh toán/i }).click();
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
      "/invoices",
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
});
