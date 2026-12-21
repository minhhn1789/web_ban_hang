import { expect, test } from "@playwright/test";

function catalog(items: unknown[] = []) {
  return { success: true, data: items, meta: { page: 1, pageSize: 12, total: items.length, totalPages: 1 } };
}

function product(id: number) {
  return { id, code: `HOA-${id}`, name: `Bó hoa ${id}`, price: 490000, imageUrl: "/hoa.webp", category: { id: 1, name: "Hoa hồng" }, inStock: true, isFeatured: true };
}

async function authRoute(page: import("@playwright/test").Page) {
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { success: true, data: { user: null, csrfToken: "t19-test-token" } } }));
}

test("T19: loading, empty storefront and retry after network error are accessible", async ({ page }) => {
  await authRoute(page);
  let releaseProducts!: () => void;
  const pending = new Promise<void>(resolve => { releaseProducts = resolve; });
  await page.route("**/api/v1/categories", route => route.fulfill({ json: { success: true, data: [] } }));
  await page.route("**/api/v1/products?**", async route => {
    await pending;
    await route.fulfill({ json: catalog() });
  });
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText("Đang tải mẫu hoa…");
  releaseProducts();
  await expect(page.getByRole("heading", { name: "Cửa hàng đang chuẩn bị bộ sưu tập" })).toBeVisible();

  await page.unroute("**/api/v1/categories");
  let attempts = 0;
  await page.route("**/api/v1/categories", route => {
    attempts += 1;
    if (attempts === 1) return route.abort("failed");
    return route.fulfill({ json: { success: true, data: [] } });
  });
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Không thể tải nội dung cửa hàng");
  await page.getByRole("button", { name: "Thử tải lại" }).click();
  await expect(page.getByRole("heading", { name: "Cửa hàng đang chuẩn bị bộ sưu tập" })).toBeVisible();
});

test("T19: trang chủ giới hạn mỗi nhóm nổi bật và mới nhất ở tám mẫu", async ({ page }) => {
  await authRoute(page);
  await page.route("**/api/v1/categories", route => route.fulfill({ json: { success: true, data: [{ id: 1, name: "Hoa hồng", isVisible: true }] } }));
  await page.route("**/api/v1/products?**", route => {
    const featured = new URL(route.request().url()).searchParams.get("featured") === "true";
    return route.fulfill({ json: catalog(Array.from({ length: 10 }, (_, index) => product(index + 1 + (featured ? 0 : 10)))) });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Hoa nổi bật" })).toBeVisible();
  await expect(page.locator("section[aria-labelledby='featured-title'] a[href^='/products/']")).toHaveCount(8);
  await expect(page.locator("section[aria-labelledby='newest-title'] a[href^='/products/']")).toHaveCount(8);
});

test("V2-01: trang chủ có banner nghệ thuật, lời dẫn tiếng Việt và lối vào bộ sưu tập", async ({ page }) => {
  await authRoute(page);
  await page.route("**/api/v1/categories", route => route.fulfill({ json: catalog([{ id: 1, name: "Hoa hồng", isVisible: true }]) }));
  await page.route("**/api/v1/products?**", route => route.fulfill({ json: catalog([product(1)]) }));
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: "Gửi một chút dịu dàng" })).toBeVisible();
  await expect(page.locator(".botanical-hero")).toBeVisible();
  await expect(page.getByText("Có những điều ta muốn nói thật khẽ.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Khám phá bộ sưu tập" })).toHaveAttribute("href", "/products");
  await expect(page.getByRole("heading", { name: "Danh mục hoa" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hoa nổi bật" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mẫu hoa mới nhất" })).toBeVisible();
});

test("V2-01: trang chủ không tràn ngang ở các cỡ màn hình và CTA có thể nhận focus", async ({ page }) => {
  await authRoute(page);
  await page.route("**/api/v1/categories", route => route.fulfill({ json: catalog([{ id: 1, name: "Hoa hồng", isVisible: true }]) }));
  await page.route("**/api/v1/products?**", route => route.fulfill({ json: catalog([product(1)]) }));
  await page.goto("/");

  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  const cta = page.getByRole("link", { name: "Khám phá bộ sưu tập" });
  await cta.focus();
  await expect(cta).toBeFocused();
  await expect(cta).toHaveClass(/focus-visible:outline/);
});
