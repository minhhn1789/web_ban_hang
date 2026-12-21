import { expect, test } from "@playwright/test";

const admin = { id: 3, fullName: "Quản trị Nhà Hoa", email: "admin@example.test", role: "ADMIN" as const };

test("NH-30: admin xem và lưu phí ba vùng, tải lại vẫn thấy mức mới", async ({ page }) => {
  const zones = [
    { id: 1, code: "FL", fee: 0 },
    { id: 2, code: "LC", fee: 30000 },
    { id: 3, code: "TL", fee: 0 },
  ];
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: admin } } }));
  await page.route("**/api/v1/admin/shipping-zones**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      await route.fulfill({ json: { success: true, data: zones } });
      return;
    }
    expect(request.method()).toBe("PATCH");
    expect(request.headers()["x-csrf-token"]).toBe("csrf");
    const id = Number(new URL(request.url()).pathname.split("/").at(-1));
    const zone = zones.find((item) => item.id === id)!;
    zone.fee = request.postDataJSON().fee;
    await route.fulfill({ json: { success: true, data: zone } });
  });

  await page.goto("/admin/shipping");
  await expect(page.getByRole("heading", { name: "Phí giao", level: 1 })).toBeVisible();
  await expect(page.getByLabel("Phí giao (VND)")).toHaveCount(3);
  await page.getByLabel("Phí giao (VND)").nth(1).fill("0");
  await page.getByRole("button", { name: "Lưu phí giao" }).nth(1).click();
  await expect(page.getByRole("status")).toContainText("Đã lưu phí giao LC: 0");
  await page.reload();
  await expect(page.getByLabel("Phí giao (VND)").nth(1)).toHaveValue("0");
});

test("NH-30: lỗi tải phí giao hiển thị bằng tiếng Việt", async ({ page }) => {
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: admin } } }));
  await page.route("**/api/v1/admin/shipping-zones**", (route) => route.fulfill({
    status: 503,
    json: { success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tải phí giao lúc này." } },
  }));
  await page.goto("/admin/shipping");
  await expect(page.getByRole("alert")).toContainText("Không thể tải phí giao lúc này.");
});

test("V2-10: phí giao từ chối số âm và số thập phân trước khi gọi API", async ({ page }) => {
  let patchCount = 0;
  const zones = [{ id: 1, code: "FL", fee: 0 }, { id: 2, code: "LC", fee: 0 }, { id: 3, code: "TL", fee: 0 }];
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: admin } } }));
  await page.route("**/api/v1/admin/shipping-zones**", async (route) => {
    if (route.request().method() === "GET") await route.fulfill({ json: { success: true, data: zones } });
    else { patchCount += 1; await route.fulfill({ json: { success: true, data: zones[0] } }); }
  });

  await page.goto("/admin/shipping");
  await page.getByLabel("Phí giao (VND)").first().fill("-1");
  await page.getByRole("button", { name: "Lưu phí giao" }).first().click();
  await expect(page.getByRole("alert")).toContainText("số nguyên từ 0");
  expect(patchCount).toBe(0);
  await page.getByLabel("Phí giao (VND)").first().fill("1.5");
  await page.getByRole("button", { name: "Lưu phí giao" }).first().click();
  await expect(page.getByRole("alert")).toContainText("số nguyên từ 0");
  expect(patchCount).toBe(0);
});
