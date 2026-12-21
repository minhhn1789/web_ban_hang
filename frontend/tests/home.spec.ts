import { expect, test } from "@playwright/test";

test("API health hoạt động qua proxy Vite", async ({ request }) => {
  const response = await request.get("/api/v1/health");
  expect(response.ok()).toBe(true);
});

test("đường dẫn không có trang hiển thị 404", async ({ page }) => {
  await page.goto("/duong-dan-khong-ton-tai");
  await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Về trang chủ" })).toHaveAttribute("href", "/");
});

test("đường dẫn quản trị không tồn tại hiển thị 404", async ({ page }) => {
  await page.goto("/admin/khong-ton-tai");
  await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
});
