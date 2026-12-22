import { expect, test } from "@playwright/test";

const admin = { id: 3, fullName: "Quản trị Nhà Hoa", email: "admin@example.test", role: "ADMIN" as const };
const order = {
  id: 41, code: "DH000041", status: "PENDING", createdAt: "2026-12-20T03:00:00.000Z", deliveryDate: "2026-12-24",
  buyerName: "Nguyễn An", buyerPhone: "0900000001", recipientName: "Trần Bình", recipientPhone: "0900000002", total: 550000,
};
const customer = { id: 11, fullName: "Nguyễn An", email: "an@example.test", phone: "0900000001", createdAt: "2026-12-19T03:00:00.000Z" };

async function authenticate(page: import("@playwright/test").Page) {
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: admin } } }));
}

for (const width of [390, 768, 1024, 1440]) {
  test(`V2-10: danh sách đơn và khách không tràn trang ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await authenticate(page);
    await page.route("**/api/v1/admin/orders?**", (route) => route.fulfill({ json: { success: true, data: [order], meta: { page: 1, pageSize: 10, total: 11, totalPages: 2 } } }));
    await page.route("**/api/v1/admin/customers?**", (route) => route.fulfill({ json: { success: true, data: [customer], meta: { page: 1, pageSize: 10, total: 11, totalPages: 2 } } }));

    await page.goto("/admin/orders");
    const ordersNav = page.getByRole("navigation", { name: "Điều hướng quản trị" });
    if (width < 768) await page.getByRole("button", { name: "Mở menu quản trị" }).click();
    await expect(ordersNav.getByRole("link", { name: "Đơn hàng" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("DH000041")).toBeVisible();
    const orderTable = page.locator("table").first();
    const orderDims = await orderTable.evaluate((table) => ({ client: table.parentElement!.clientWidth, scroll: table.parentElement!.scrollWidth, overflowX: getComputedStyle(table.parentElement!).overflowX, page: document.documentElement.scrollWidth }));
    expect(orderDims.page).toBeLessThanOrEqual(width + 1);
    expect(orderDims.overflowX).toBe("auto");
    if (width === 390) expect(orderDims.scroll).toBeGreaterThan(orderDims.client);
    await page.goto("/admin/customers");
    await expect(page.getByText("an@example.test")).toBeVisible();
    const customerPageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(customerPageWidth).toBeLessThanOrEqual(width + 1);
    if (width === 390) {
      const customerTable = page.locator("table").first();
      const customerDims = await customerTable.evaluate((table) => ({ client: table.parentElement!.clientWidth, scroll: table.parentElement!.scrollWidth, overflowX: getComputedStyle(table.parentElement!).overflowX }));
      expect(customerDims.overflowX).toBe("auto");
      expect(customerDims.scroll).toBeGreaterThan(customerDims.client);
    }
  });
}

test("V2-10: lọc đơn, phân trang và mở hồ sơ khách chỉ đọc có liên kết đơn", async ({ page }) => {
  await authenticate(page);
  let lastUrl = "";
  await page.route("**/api/v1/admin/orders?**", async (route) => {
    lastUrl = route.request().url();
    const params = new URL(lastUrl).searchParams;
    await route.fulfill({ json: { success: true, data: [order], meta: { page: Number(params.get("page") ?? 1), pageSize: 10, total: 11, totalPages: 2 } } });
  });
  await page.route("**/api/v1/admin/customers?**", (route) => route.fulfill({ json: { success: true, data: [customer], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }));
  await page.route("**/api/v1/admin/customers/11?**", (route) => route.fulfill({ json: { success: true, data: { ...customer, orders: [{ ...order, status: "PENDING" }], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } } }));

  await page.goto("/admin/orders");
  await page.getByLabel("Từ khóa").fill("An");
  await page.getByLabel("Trạng thái").selectOption("PENDING");
  await page.getByRole("button", { name: "Lọc đơn" }).click();
  expect(new URL(lastUrl).searchParams.get("q")).toBe("An");
  expect(new URL(lastUrl).searchParams.get("status")).toBe("PENDING");
  await page.getByRole("button", { name: "Trang sau" }).click();
  await expect(page.getByText("Trang 2 / 2")).toBeVisible();

  await page.goto("/admin/customers/11");
  await expect(page.getByRole("heading", { name: "Nguyễn An" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Mở đơn" })).toHaveAttribute("href", "/admin/orders/41");
  await expect(page.getByRole("textbox")).toHaveCount(0);
});
