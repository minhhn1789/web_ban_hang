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

test("V2-08: điều hướng quản trị mở được trên màn hình hẹp và giữ trạng thái trang hiện tại", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await authenticatedAdmin(page);
  await page.route("**/api/v1/admin/dashboard", (route) => route.fulfill({ json: { success: true, data: dashboard } }));
  await page.goto("/admin");

  const navigation = page.getByRole("navigation", { name: "Điều hướng quản trị" });
  await expect(navigation).toBeVisible();
  const toggle = page.getByRole("button", { name: "Đóng menu quản trị" });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(page.getByRole("button", { name: "Mở menu quản trị" })).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Mở menu quản trị" }).click();
  await expect(page.getByRole("link", { name: "Đơn hàng" })).toHaveAttribute("href", "/admin/orders");
  await expect(page.getByRole("link", { name: "Tổng quan" })).toHaveAttribute("aria-current", "page");
});
