import { expect, test } from "@playwright/test";

const admin = { id: 3, fullName: "Quản trị Nhà Hoa", email: "admin@example.test", role: "ADMIN" as const };
const dashboard = {
  revenue: 980000, pendingOrders: 2, productCount: 20, outOfStockCount: 3,
  recentOrders: [{ id: 42, code: "DH000042", status: "PENDING", createdAt: "2026-12-20T09:00:00.000Z", recipientName: "Nguyễn An", total: 1010000, href: "/admin/orders/42" }],
};

async function authenticatedAdmin(page: import("@playwright/test").Page) {
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: admin } } }));
}

test("NH-32: admin thấy chỉ số tổng quan và mở được đơn mới nhất", async ({ page }) => {
  await authenticatedAdmin(page);
  await page.route("**/api/v1/admin/dashboard", (route) => route.fulfill({ json: { success: true, data: dashboard } }));
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Tổng quan", level: 1 })).toBeVisible();
  await expect(page.getByText("980.000 ₫")).toBeVisible();
  await expect(page.getByText("Bao gồm mẫu đang ẩn")).toBeVisible();
  await expect(page.getByRole("link", { name: "DH000042" })).toHaveAttribute("href", "/admin/orders/42");
});

test("NH-32: đơn trống và lỗi tải tổng quan có thông báo tiếng Việt, lỗi có thể thử lại", async ({ page }) => {
  await authenticatedAdmin(page);
  let attempts = 0;
  await page.route("**/api/v1/admin/dashboard", (route) => {
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 503, json: { success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tải tổng quan cửa hàng lúc này." } } })
      : route.fulfill({ json: { success: true, data: { ...dashboard, recentOrders: [] } } });
  });
  await page.goto("/admin");
  await expect(page.getByRole("alert")).toContainText("Không thể tải tổng quan cửa hàng lúc này.");
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Chưa có đơn hàng nào. Đơn mới sẽ xuất hiện tại đây.")).toBeVisible();
});

for (const width of [390, 768, 1024, 1440]) {
  test(`V2-08: bố cục quản trị và điều hướng thích ứng ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await authenticatedAdmin(page);
    await page.route("**/api/v1/admin/dashboard", (route) => route.fulfill({ json: { success: true, data: dashboard } }));
    await page.goto("/admin");

    const navigation = page.getByRole("navigation", { name: "Điều hướng quản trị" });
    const sidebar = page.locator("aside");
    const main = page.locator("main");
    await expect(page.getByRole("heading", { name: "Tổng quan", level: 1 })).toBeVisible();
    await expect(navigation).toBeVisible();
    await expect(page.getByRole("link", { name: "Tổng quan" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: "Đơn hàng" })).toHaveAttribute("href", "/admin/orders");

    const layout = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      sidebar: document.querySelector("aside")!.getBoundingClientRect().toJSON(),
      main: document.querySelector("main")!.getBoundingClientRect().toJSON(),
    }));
    expect(layout.page, "bố cục quản trị không tràn ngang").toBeLessThanOrEqual(layout.viewport + 1);
    if (width < 768) {
      await expect(page.getByRole("button", { name: "Đóng menu quản trị" })).toHaveAttribute("aria-expanded", "true");
      expect(layout.main.y).toBeGreaterThanOrEqual(layout.sidebar.bottom);

      await page.getByRole("button", { name: "Đóng menu quản trị" }).click();
      await expect(navigation).toBeHidden();
      await expect(page.getByRole("button", { name: "Mở menu quản trị" })).toHaveAttribute("aria-expanded", "false");
      await page.getByRole("button", { name: "Mở menu quản trị" }).click();
      await expect(navigation).toBeVisible();
    } else {
      await expect(page.getByRole("button", { name: "Thu gọn menu" })).toBeVisible();
      expect(layout.main.x).toBeGreaterThanOrEqual(layout.sidebar.right);
      expect(Math.abs(layout.main.y - layout.sidebar.y)).toBeLessThanOrEqual(1);

      await page.getByRole("button", { name: "Thu gọn menu" }).click();
      await expect(page.getByRole("button", { name: "Mở rộng menu" })).toBeVisible();
      await expect(navigation).toBeVisible();
      await expect(page.getByRole("link", { name: "Đơn hàng" })).toHaveAttribute("href", "/admin/orders");
    }
  });
}
