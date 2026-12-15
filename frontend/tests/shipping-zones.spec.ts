import { expect, test } from "@playwright/test";

test("Trang chủ tải phí giao từ API, báo lỗi và cho thử lại", async ({ page }) => {
  let releaseFailure!: () => void;
  const failureGate = new Promise<void>(resolve => {
    releaseFailure = resolve;
  });

  await page.route("**/api/v1/shipping-zones", async route => {
    await failureGate;
    await route.fulfill({
      status: 503,
      json: {
        success: false,
        error: { code: "DATABASE_UNAVAILABLE", message: "Không thể kết nối PostgreSQL." },
      },
    });
  });

  await page.goto("/");
  const zones = page.getByRole("region", { name: "Phí giao theo vùng" });
  await expect(zones).toContainText("Đang tải phí giao…");
  releaseFailure();
  await expect(page.getByRole("alert")).toHaveText("Không thể tải phí giao. Vui lòng thử lại.");

  await page.unroute("**/api/v1/shipping-zones");
  await page.route("**/api/v1/shipping-zones", route => route.fulfill({
    status: 200,
    json: {
      success: true,
      data: [
        { id: 1, code: "FL", fee: 0 },
        { id: 2, code: "LC", fee: 30000 },
        { id: 3, code: "TL", fee: 45000 },
      ],
    },
  }));
  await page.getByRole("button", { name: "Thử tải lại phí giao" }).click();

  await expect(zones.getByText("FL", { exact: true })).toBeVisible();
  await expect(zones.getByText("LC", { exact: true }).locator("..")).toContainText("30.000 ₫");
  await expect(zones.getByText("TL", { exact: true }).locator("..")).toContainText("45.000 ₫");
});
