import { expect, test } from "@playwright/test";

test("Thanh toán tải phí giao từ API, báo lỗi và cho thử lại", async ({ page }) => {
  let releaseFailure!: () => void;
  const failureGate = new Promise<void>(resolve => { releaseFailure = resolve; });
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { success: true, data: {
    user: { id: 5, fullName: "Khách thử", email: "customer@example.test", role: "CUSTOMER" }, csrfToken: "csrf",
  } } }));
  await page.route("**/api/v1/profile", route => route.fulfill({ json: { success: true, data: {
    id: 5, fullName: "Khách thử", email: "customer@example.test", phone: "0901234567", defaultAddress: null, defaultZoneId: null,
  } } }));
  await page.route("**/api/v1/shipping-zones", async route => {
    await failureGate;
    await route.fulfill({ status: 503, json: {
      success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể kết nối PostgreSQL." },
    } });
  });
  await page.addInitScript(() => localStorage.setItem("nha-hoa:cart:user:5", JSON.stringify([{ productId: 1, quantity: 1 }])));
  await page.goto("/checkout");
  await expect(page.getByRole("status")).toHaveText("Đang tải hồ sơ và phí giao…");
  releaseFailure();
  await expect(page.getByRole("alert")).toHaveText("Không thể tải thông tin thanh toán. Vui lòng thử lại.");
  await expect(page.getByText("Giỏ hàng đang trống.")).toHaveCount(0);

  await page.unroute("**/api/v1/shipping-zones");
  await page.route("**/api/v1/shipping-zones", route => route.fulfill({ json: { success: true, data: [
    { id: 1, code: "FL", fee: 0 }, { id: 2, code: "LC", fee: 30000 }, { id: 3, code: "TL", fee: 45000 },
  ] } }));
  await page.getByRole("button", { name: "Thử tải lại" }).click();
  const zones = page.getByLabel("Vùng giao");
  await expect(zones.locator("option")).toHaveCount(4);
  await expect(zones.locator("option[value='1']")).toHaveText(/FL.*0/);
  await expect(zones.locator("option[value='2']")).toHaveText(/LC.*30\.000/);
  await expect(zones.locator("option[value='3']")).toHaveText(/TL.*45\.000/);
});
