import { expect, test } from "@playwright/test";

const flower = (id: number, overrides: Record<string, unknown> = {}) => ({
  id, code: `NH-${id}`, name: `Bó hoa ${id}`, price: 490000, imageUrl: `/hoa-${id}.webp`,
  category: { id: 2, name: "Hoa hồng" }, inStock: true, isFeatured: false, ...overrides,
});

function detail(relatedCount = 6, overrides: Record<string, unknown> = {}) {
  return {
    ...flower(7, overrides), description: "Một lời thương dịu dàng dành cho người bạn quý.",
    related: Array.from({ length: relatedCount }, (_, index) => flower(index + 10)),
  };
}

async function mockBase(page: import("@playwright/test").Page, payload = detail()) {
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { success: true, data: { user: null, csrfToken: "v2-test" } } }));
  await page.route("**/api/v1/products/7", route => route.fulfill({ json: { success: true, data: payload } }));
}

test("V2-03: trang chi tiết hiển thị ảnh, breadcrumb, thông tin mua và tối đa bốn mẫu liên quan", async ({ page }) => {
  await mockBase(page);
  await page.goto("/products/7");
  await expect(page.getByRole("heading", { level: 1, name: "Bó hoa 7" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Đường dẫn trang" }).getByText("Bó hoa 7")).toBeVisible();
  await expect(page.getByText(/490\.000/)).toBeVisible();
  await expect(page.getByText("Một lời thương dịu dàng dành cho người bạn quý.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm vào giỏ" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Mua ngay" })).toBeEnabled();
  await expect(page.locator("#related-title ~ div a")).toHaveCount(4);
  await page.getByRole("button", { name: "Tăng số lượng" }).click();
  await page.getByRole("button", { name: "Thêm vào giỏ" }).click();
  await expect(page.getByText("Bó hoa 7 đã được thêm vào giỏ.")).toBeVisible();
});

test("V2-03: ảnh lỗi chuyển sang trạng thái dự phòng dễ hiểu", async ({ page }) => {
  await mockBase(page, detail(0, { imageUrl: "/missing-flower.webp" }));
  await page.route("**/missing-flower.webp", route => route.fulfill({ status: 404, body: "missing" }));
  await page.goto("/products/7");
  await expect(page.getByRole("img", { name: /ảnh hoa của bó hoa 7/i })).toBeVisible();
  await expect(page.getByText("Ảnh hoa đang được cập nhật")).toBeVisible();
});

test("V2-03: Mua ngay giữ hành vi quay về đăng nhập thanh toán", async ({ page }) => {
  await mockBase(page, detail(0));
  await page.goto("/products/7");
  await page.getByRole("button", { name: "Mua ngay" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fcheckout/);
});

test("V2-03: mua hàng bị khóa khi hết hàng và trang lỗi 404 cho mẫu không tồn tại", async ({ page }) => {
  await mockBase(page, detail(0, { inStock: false }));
  await page.goto("/products/7");
  await expect(page.getByRole("status").filter({ hasText: /^Hết hàng$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm vào giỏ" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Mua ngay" })).toBeDisabled();

  await page.unroute("**/api/v1/products/7");
  await page.route("**/api/v1/products/999", route => route.fulfill({ status: 404, json: { success: false, error: { message: "Không tìm thấy mẫu hoa" } } }));
  await page.goto("/products/999");
  await expect(page.getByRole("heading", { name: "Không tìm thấy mẫu hoa" })).toBeVisible();
});

test("V2-03: mẫu đã ẩn cũng không hiển thị trang chi tiết", async ({ page }) => {
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { success: true, data: { user: null, csrfToken: "v2-test" } } }));
  await page.route("**/api/v1/products/42", route => route.fulfill({
    status: 404,
    json: { success: false, error: { message: "Không tìm thấy mẫu hoa" } },
  }));

  await page.goto("/products/42");
  await expect(page.getByRole("heading", { name: "Không tìm thấy mẫu hoa" })).toBeVisible();
});

test("V2-03: trang chi tiết không tràn ngang ở các cỡ màn hình kiểm tra", async ({ page }) => {
  await mockBase(page, detail(4));
  await page.goto("/products/7");
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole("heading", { level: 1, name: "Bó hoa 7" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
