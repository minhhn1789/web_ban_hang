import { expect, test } from "@playwright/test";

const product = {
  id: 1,
  code: "HOA-001",
  name: "Bó hoa hồng dịu dàng",
  price: 450000,
  imageUrl: "/hoa.webp",
  description: "Sắc hồng dịu nhẹ cho ngày đáng nhớ.",
  inStock: true,
  category: { id: 1, name: "Hoa hồng" },
  isVisible: true,
};

async function mockCart(page: import("@playwright/test").Page, lines: Array<{ productId: number; quantity: number }>) {
  await page.addInitScript((cart) => localStorage.setItem("nha-hoa:cart:guest", JSON.stringify(cart)), lines);
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: null, csrfToken: "cart-v2-token" } } }));
  await page.route("**/api/v1/products/1", (route) => route.fulfill({ json: { success: true, data: product } }));
}

test("V2-04: giỏ có tổng tiền rõ, chỉnh số lượng và tiếp tục thanh toán", async ({ page }) => {
  await mockCart(page, [{ productId: 1, quantity: 2 }]);
  await page.goto("/cart");

  await expect(page.getByRole("heading", { name: "Giỏ hàng" })).toBeVisible();
  await expect(page.getByText("Bó hoa hồng dịu dàng")).toBeVisible();
  await expect(page.getByText("900.000 ₫")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tạm tính" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tiếp tục đặt hàng" })).toHaveAttribute("href", "/checkout");
  await page.getByRole("button", { name: "Tăng số lượng Bó hoa hồng dịu dàng" }).click();
  await expect(page.getByText("3", { exact: true })).toBeVisible();
  await expect(page.getByText("1.350.000 ₫")).toBeVisible();
});

test("V2-04: giỏ trống có đường dẫn xem mẫu hoa", async ({ page }) => {
  await mockCart(page, []);
  await page.goto("/cart");

  await expect(page.getByRole("heading", { name: "Giỏ hoa đang chờ bạn chọn" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Xem mẫu hoa" })).toHaveAttribute("href", "/products");
});

test("V2-04: mẫu hết hàng giữ nguyên số lượng nhưng chặn sang thanh toán", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nha-hoa:cart:guest", JSON.stringify([{ productId: 1, quantity: 2 }])));
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: null, csrfToken: "cart-v2-token" } } }));
  await page.route("**/api/v1/products/1", (route) => route.fulfill({ json: { success: true, data: { ...product, inStock: false } } }));
  await page.goto("/cart");

  await expect(page.getByRole("status")).toContainText("Mẫu hoa hiện hết hàng");
  await expect(page.getByText("2", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tiếp tục đặt hàng" })).toHaveAttribute("aria-disabled", "true");
});

test("V2-04: checkout báo thiếu tồn và giữ giỏ để khách chỉnh số lượng", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nha-hoa:cart:user:5", JSON.stringify([{ productId: 1, quantity: 3 }])));
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: { id: 5, fullName: "Khách thử", email: "khach5@example.com", role: "CUSTOMER" }, csrfToken: "cart-v2-token" } } }));
  await page.route("**/api/v1/profile", (route) => route.fulfill({ json: { success: true, data: { id: 5, fullName: "Khách thử", email: "khach5@example.com", phone: "0901234567", defaultAddress: "1 Đường Hoa", defaultZoneId: 1 } } }));
  await page.route("**/api/v1/shipping-zones", (route) => route.fulfill({ json: { success: true, data: [{ id: 1, code: "FL", fee: 0 }] } }));
  await page.route("**/api/v1/orders/preview", (route) => route.fulfill({
    status: 409,
    json: { success: false, error: { code: "OUT_OF_STOCK", message: "Sản phẩm không đủ số lượng.", fields: { "items.0.quantity": "Vui lòng giảm số lượng trước khi tiếp tục." } } },
  }));
  await page.route("**/api/v1/products/1", (route) => route.fulfill({ json: { success: true, data: product } }));

  await page.goto("/checkout");
  await page.getByRole("button", { name: "Cập nhật tạm tính" }).click();
  await expect(page.getByRole("alert")).toContainText("Sản phẩm không đủ số lượng");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("nha-hoa:cart:user:5") ?? "[]"))).toEqual([{ productId: 1, quantity: 3 }]);

  await page.goto("/cart");
  await expect(page.getByRole("button", { name: "Giảm số lượng Bó hoa hồng dịu dàng" })).toBeEnabled();
  await page.getByRole("button", { name: "Giảm số lượng Bó hoa hồng dịu dàng" }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("nha-hoa:cart:user:5") ?? "[]"))).toEqual([{ productId: 1, quantity: 2 }]);
});

test("V2-04: mẫu đã ẩn có thể xóa khỏi giỏ", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nha-hoa:cart:guest", JSON.stringify([{ productId: 1, quantity: 1 }])));
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: null, csrfToken: "cart-v2-token" } } }));
  await page.route("**/api/v1/products/1", (route) => route.fulfill({ status: 404, json: { success: false, error: { message: "Không tìm thấy mẫu hoa" } } }));
  await page.goto("/cart");

  await expect(page.getByRole("status")).toContainText("Mẫu hoa đã ẩn hoặc không còn tồn tại");
  await page.getByRole("button", { name: "Xóa" }).click();
  await expect(page.getByRole("heading", { name: "Giỏ hoa đang chờ bạn chọn" })).toBeVisible();
});

test("V2-04: giỏ tài khoản tách theo user khi đổi phiên", async ({ page }) => {
  let userId = 5;
  await page.addInitScript(() => {
    localStorage.setItem("nha-hoa:cart:user:5", JSON.stringify([{ productId: 1, quantity: 1 }]));
    localStorage.setItem("nha-hoa:cart:user:6", JSON.stringify([{ productId: 1, quantity: 3 }]));
  });
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: { id: userId, fullName: "Khách thử", email: `khach${userId}@example.com`, role: "CUSTOMER" }, csrfToken: "cart-v2-token" } } }));
  await page.route("**/api/v1/products/1", (route) => route.fulfill({ json: { success: true, data: product } }));
  await page.goto("/cart");
  await expect(page.getByText("1", { exact: true })).toBeVisible();

  userId = 6;
  await page.evaluate(() => window.dispatchEvent(new Event("nha-hoa:auth-change")));
  await expect(page.getByText("3", { exact: true })).toBeVisible();
});

for (const width of [390, 768, 1024, 1440]) {
  test(`V2-04: giỏ không tràn ngang và thao tác nhận focus ở ${width}px`, async ({ page }) => {
    await mockCart(page, [{ productId: 1, quantity: 1 }]);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/cart");
    await expect(page.getByRole("heading", { name: "Giỏ hàng" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
  });
}
