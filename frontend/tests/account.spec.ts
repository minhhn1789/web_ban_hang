import { expect, test } from "@playwright/test";

test("T09: khách sửa hồ sơ và địa chỉ mặc định được lưu sau khi tải lại", async ({ page }) => {
  let profile = {
    id: 5, fullName: "Nguyễn An", email: "an@example.com", phone: null as string | null,
    defaultAddress: null as string | null, defaultZoneId: null as number | null,
  };
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: {
    success: true, data: { user: { id: 5, fullName: "Nguyễn An", email: "an@example.com", role: "CUSTOMER" }, csrfToken: "csrf-test" },
  } }));
  await page.route("**/api/v1/shipping-zones", route => route.fulfill({ json: { success: true, data: [
    { id: 1, code: "FL", fee: 0 }, { id: 2, code: "LC", fee: 0 }, { id: 3, code: "TL", fee: 0 },
  ] } }));
  await page.route("**/api/v1/profile", async route => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { success: true, data: profile } });
      return;
    }
    expect(route.request().headers()["x-csrf-token"]).toBe("csrf-test");
    profile = { ...profile, ...route.request().postDataJSON() };
    await route.fulfill({ json: { success: true, data: profile } });
  });

  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Hồ sơ của tôi" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("an@example.com");
  await expect(page.getByLabel("Email")).toHaveAttribute("readonly", "");
  await expect(page.locator("[name=role]")).toHaveCount(0);
  await page.getByLabel("Họ và tên").fill("Nguyễn An Bình");
  await page.getByLabel("Số điện thoại").fill("0901234567");
  await page.getByLabel("Địa chỉ chi tiết").fill("12 Đường Hoa, Phường 1");
  await page.getByLabel("Vùng giao").selectOption("2");
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByRole("status")).toHaveText("Hồ sơ đã được lưu.");
  await page.reload();
  await expect(page.getByLabel("Họ và tên")).toHaveValue("Nguyễn An Bình");
  await expect(page.getByLabel("Số điện thoại")).toHaveValue("0901234567");
  await expect(page.getByLabel("Địa chỉ chi tiết")).toHaveValue("12 Đường Hoa, Phường 1");
  await expect(page.getByLabel("Vùng giao")).toHaveValue("2");
});

test("T09: khách chưa đăng nhập phải đăng nhập để xem hồ sơ", async ({ page }) => {
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: {
    success: true, data: { user: null, csrfToken: "csrf-test" },
  } }));
  await page.goto("/account");
  await expect(page.getByText("Vui lòng đăng nhập để xem và cập nhật hồ sơ.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toHaveAttribute("href", "/login?next=%2Faccount");
});
