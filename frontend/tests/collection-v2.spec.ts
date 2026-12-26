import { expect, test } from "@playwright/test";

function response(data: unknown, meta = { page: 1, pageSize: 12, total: 1, totalPages: 1 }) {
  return { success: true, data, meta };
}

const product = {
  id: 41,
  code: "HOA-041",
  name: "Bó hoa mừng ngày mới",
  price: 520000,
  imageUrl: "/hoa.webp",
  category: { id: 1, name: "Sinh nhật" },
  inStock: false,
  isFeatured: false,
};

async function mockCollection(page: import("@playwright/test").Page) {
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: {
    success: true,
    data: { user: null, csrfToken: "v2-02-test-token" },
  } }));
  await page.route("**/api/v1/categories", route => route.fulfill({ json: response([
    { id: 1, code: "SINH_NHAT", name: "Sinh nhật" },
  ]) }));
  await page.route("**/api/v1/products?**", route => route.fulfill({ json: response([product], {
    page: 1, pageSize: 12, total: 13, totalPages: 2,
  }) }));
}

test("V2-02: collection banner follows the selected category and keeps product filters", async ({ page }) => {
  await mockCollection(page);
  await page.goto("/products?categoryId=1");

  await expect(page.getByRole("heading", { level: 1, name: "Sinh nhật" })).toBeVisible();
  await expect(page.getByText("Có những ngày chỉ đến một lần trong năm.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Tìm tên hoa")).toBeVisible();
  await expect(page.getByLabel("Danh mục")).toHaveValue("1");
  await expect(page.getByLabel("Giá từ")).toBeVisible();
  await expect(page.getByLabel("Giá đến")).toBeVisible();
  await expect(page.getByLabel("Sắp xếp")).toBeVisible();
  await expect(page.getByText("Hết hàng")).toBeVisible();
  await expect(page.getByRole("link", { name: /Bó hoa mừng ngày mới/ })).toHaveAttribute("href", "/products/41");
  await expect(page.getByRole("navigation", { name: "Phân trang mẫu hoa" })).toBeVisible();

  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole("heading", { level: 1, name: "Sinh nhật" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const search = page.getByLabel("Tìm tên hoa");
  await search.focus();
  await expect(search).toBeFocused();
});

test("V2-02: collection banner uses a Vietnamese fallback for an unknown category", async ({ page }) => {
  await mockCollection(page);
  await page.goto("/products?categoryId=999");

  await expect(page.getByRole("heading", { level: 1, name: "Chọn hoa gửi lời thương" })).toBeVisible();
  await expect(page.getByText("Khi hoa thay lời muốn nói", { exact: false })).toBeVisible();
});
