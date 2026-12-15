import { expect, test } from "@playwright/test";

test("Trang chủ đọc trạng thái qua proxy và tự kết nối lại", async ({ page }) => {
  await page.goto("/");
  const status = page.locator('[data-state]');
  await expect(status).toHaveText("Đã kết nối PostgreSQL");
  await page.route("**/api/v1/health", route => route.fulfill({
    status: 503,
    json: {
      success: false,
      error: { code: "DATABASE_UNAVAILABLE", message: "Không thể kết nối PostgreSQL." },
    },
  }));
  await expect(status).toHaveText("Không thể kết nối PostgreSQL.", { timeout: 12000 });
  await page.unroute("**/api/v1/health");
  await expect(status).toHaveText("Đã kết nối PostgreSQL", { timeout: 12000 });
});

test("đường dẫn không có trang hiển thị 404", async ({ page }) => {
  await page.goto("/duong-dan-khong-ton-tai");
  await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Về trang chủ" })).toHaveAttribute("href", "/");
});
