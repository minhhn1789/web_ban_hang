import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const enabled = process.env.NH_REAL_ACCEPTANCE === "1";
const customerEmail = "khach01@demo.nh.test";
const customerPassword = process.env.DEMO_CUSTOMER_PASSWORD ?? "HoaDemo!2026";

async function fetchData<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(path);
  expect(response.ok(), path).toBe(true);
  return (await response.json()).data as T;
}

async function login(page: Page, admin = false) {
  await page.goto(admin ? "/admin/login" : "/login");
  await page.getByLabel("Email").fill(admin ? process.env.ADMIN_EMAIL! : customerEmail);
  await page.getByLabel("Mật khẩu").fill(admin ? process.env.ADMIN_PASSWORD! : customerPassword);
  await page.getByRole("button", { name: admin ? "Đăng nhập quản trị" : "Đăng nhập", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login(?:\?.*)?$/);
}

async function visit(page: Page, path: string, heading: string | RegExp) {
  await page.goto(path);
  await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const presentation = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    language: document.documentElement.lang,
    bodyFont: getComputedStyle(document.body).fontFamily,
    headingFont: getComputedStyle(document.querySelector("h1")!).fontFamily,
    bodyFontLoaded: document.fonts.check('16px "Be Vietnam Pro"'),
  }));
  expect(presentation.language, `${path} declares Vietnamese content`).toBe("vi");
  expect(presentation.bodyFont, `${path} uses the functional Vietnamese font`).toContain("Be Vietnam Pro");
  expect(presentation.bodyFontLoaded, `${path} loads the Vietnamese body font`).toBe(true);
  expect(presentation.headingFont, `${path} applies a visible heading font`).toMatch(/Cormorant Garamond|Dancing Script|Be Vietnam Pro/);
  expect(presentation.page, path).toBeLessThanOrEqual(presentation.viewport + 1);
}

test.describe("Nghiệm thu với dữ liệu demo và API thật", () => {
  test.skip(!enabled, "Cần môi trường nghiệm thu riêng đã seed demo và NH_REAL_ACCEPTANCE=1.");

  test("T19: khách và admin có thể đăng nhập bằng Tab và Enter với API thật", async ({ browser }) => {
    test.setTimeout(30000);
    const customerContext = await browser.newContext({ baseURL: process.env.BASE_URL });
    const customer = await customerContext.newPage();
    customer.setDefaultTimeout(10000);
    try {
      await customer.goto("/login");
      const customerEmailInput = customer.getByLabel("Email");
      const customerPasswordInput = customer.getByLabel("Mật khẩu");
      const customerSubmit = customer.getByRole("button", { name: "Đăng nhập", exact: true });
      await expect(customerEmailInput).toBeVisible();
      await customer.keyboard.press("Tab");
      await expect(customer.getByRole("link", { name: "← Nhà Hoa" })).toBeFocused();
      await customer.keyboard.press("Tab");
      await expect(customerEmailInput).toBeFocused();
      await customer.keyboard.type(customerEmail);
      await customer.keyboard.press("Tab");
      await expect(customerPasswordInput).toBeFocused();
      await customer.keyboard.type(customerPassword);
      await customer.keyboard.press("Tab");
      await expect(customerSubmit).toBeFocused();
      await customer.keyboard.press("Enter");
      await expect(customer).toHaveURL("/");
    } finally {
      await customerContext.close();
    }

    const adminContext = await browser.newContext({ baseURL: process.env.BASE_URL });
    const admin = await adminContext.newPage();
    admin.setDefaultTimeout(10000);
    try {
      await admin.goto("/admin/login");
      const adminEmailInput = admin.getByLabel("Email");
      const adminPasswordInput = admin.getByLabel("Mật khẩu");
      const adminSubmit = admin.getByRole("button", { name: "Đăng nhập quản trị", exact: true });
      await expect(adminEmailInput).toBeVisible();
      await admin.keyboard.press("Tab");
      await expect(admin.getByRole("link", { name: "← Nhà Hoa" })).toBeFocused();
      await admin.keyboard.press("Tab");
      await expect(adminEmailInput).toBeFocused();
      await admin.keyboard.type(process.env.ADMIN_EMAIL!);
      await admin.keyboard.press("Tab");
      await expect(adminPasswordInput).toBeFocused();
      await admin.keyboard.type(process.env.ADMIN_PASSWORD!);
      await admin.keyboard.press("Tab");
      await expect(adminSubmit).toBeFocused();
      await admin.keyboard.press("Enter");
      await expect(admin).toHaveURL("/admin");
      await expect(admin.getByRole("navigation", { name: "Điều hướng quản trị" })).toBeVisible();
    } finally {
      await adminContext.close();
    }
  });

  for (const width of [390, 768, 1024, 1440]) {
    test(`T19: các trang khách, admin và 404 ở chiều rộng ${width}px`, async ({ browser }) => {
      test.setTimeout(180000);
      const context = await browser.newContext({ baseURL: process.env.BASE_URL, viewport: { width, height: 900 } });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      try {
        await visit(page, "/", "Gửi một chút dịu dàng");
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
        await visit(page, "/products", "Chọn hoa gửi lời thương");
        const products = await fetchData<{ id: number; name: string; inStock: boolean }[]>(page, "/api/v1/products");
        const product = products.find(item => item.inStock)!;
        const detail = await fetchData<{ related: Array<{ id: number }> }>(page, `/api/v1/products/${product.id}`);
        expect(detail.related.length).toBeLessThanOrEqual(4);
        await visit(page, `/products/${product.id}`, product.name);
        const addToCart = page.getByRole("button", { name: "Thêm vào giỏ" });
        await expect(addToCart).toBeEnabled();
        await addToCart.click();
        await visit(page, "/cart", "Giỏ hàng");
        await visit(page, "/register", "Tạo tài khoản");
        await visit(page, "/login", "Đăng nhập");
        await login(page);
        await visit(page, "/account", "Hồ sơ của tôi");
        await visit(page, "/checkout", "Thông tin giao hoa");
        const orders = await fetchData<{ id: number }[]>(page, "/api/v1/orders");
        await visit(page, "/account/orders", "Lịch sử mua hàng");
        await visit(page, `/account/orders/${orders[0].id}`, "Chi tiết đơn hàng");
        await visit(page, `/orders/${orders[0].id}/success`, "Cảm ơn bạn đã đặt hoa");
        await visit(page, "/khong-ton-tai", "Không tìm thấy trang");
        await visit(page, "/admin/khong-ton-tai", "Không tìm thấy trang");
      } finally {
        await context.close();
      }
      expect(errors).toEqual([]);

      const adminContext = await browser.newContext({ baseURL: process.env.BASE_URL, viewport: { width, height: 900 } });
      const admin = await adminContext.newPage();
      admin.setDefaultTimeout(10000);
      const adminErrors: string[] = [];
      admin.on("pageerror", error => adminErrors.push(error.message));
      try {
        await visit(admin, "/admin/login", "Đăng nhập");
        await login(admin, true);
        await visit(admin, "/admin", "Tổng quan");
        await visit(admin, "/admin/products", "Mẫu hoa");
        const products = await fetchData<{ id: number }[]>(admin, "/api/v1/admin/products");
        await visit(admin, "/admin/products/create", "Thêm mẫu hoa");
        await visit(admin, `/admin/products/${products[0].id}/edit`, "Sửa mẫu hoa");
        await visit(admin, "/admin/categories", "Danh mục");
        await visit(admin, "/admin/orders", "Tra cứu đơn");
        const orders = await fetchData<{ id: number }[]>(admin, "/api/v1/admin/orders");
        await visit(admin, `/admin/orders/${orders[0].id}`, "Chi tiết đơn hàng");
        await visit(admin, "/admin/customers", "Khách hàng");
        const customers = await fetchData<{ id: number; fullName: string }[]>(admin, "/api/v1/admin/customers");
        await visit(admin, `/admin/customers/${customers[0].id}`, customers[0].fullName);
        await visit(admin, "/admin/shipping", "Phí giao");
      } finally {
        await adminContext.close();
      }
      expect(adminErrors).toEqual([]);
    });
  }

  test("V2-12: lưu ảnh trang chủ và bộ sưu tập ở desktop/mobile", async ({ browser }) => {
    await mkdir("test-results/v2-12", { recursive: true });
    const screenshotProducts = [
      { id: 1, code: "NH-001", name: "Bó hoa dịu dàng", price: 680000, imageUrl: "/src/flowers.png", category: { id: 1, name: "Hoa hồng" }, inStock: true, isFeatured: true },
      { id: 2, code: "NH-002", name: "Lời thương tháng năm", price: 790000, imageUrl: "/src/flowers.png", category: { id: 2, name: "Hoa theo mùa" }, inStock: true, isFeatured: false },
      { id: 3, code: "NH-003", name: "Một ngày an yên", price: 550000, imageUrl: "/src/flowers.png", category: { id: 1, name: "Hoa hồng" }, inStock: true, isFeatured: true },
    ];
    for (const viewport of [
      { name: "desktop", width: 1440, height: 900 },
      { name: "mobile", width: 390, height: 844 },
    ]) {
      const context = await browser.newContext({ baseURL: process.env.BASE_URL, viewport: { width: viewport.width, height: viewport.height } });
      const page = await context.newPage();
      try {
        await page.route("**/api/v1/categories", route => route.fulfill({ json: { success: true, data: [{ id: 1, code: "HH", name: "Hoa hồng" }, { id: 2, code: "HTM", name: "Hoa theo mùa" }] } }));
        await page.route("**/api/v1/products?**", route => route.fulfill({ json: { success: true, data: screenshotProducts, meta: { page: 1, pageSize: 12, total: screenshotProducts.length, totalPages: 1 } } }));
        for (const route of [
          { path: "/", heading: "Gửi một chút dịu dàng", name: "trang-chu", visual: ".botanical-hero" },
          { path: "/products", heading: "Chọn hoa gửi lời thương", name: "bo-suu-tap", visual: ".collection-banner" },
        ]) {
          await page.goto(route.path);
          await expect(page.getByRole("heading", { name: route.heading, level: 1 })).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          const background = await page.locator(route.visual).evaluate(element => getComputedStyle(element).backgroundImage);
          expect(background, `${route.path} shows its botanical background`).toContain("url(");
          const imageUrl = background.match(/url\(["']?(.*?)["']?\)/)?.[1];
          expect(imageUrl, `${route.path} resolves a botanical image`).toBeTruthy();
          expect((await page.request.get(imageUrl!)).ok(), `${route.path} loads the botanical image`).toBe(true);
          await page.screenshot({ path: join("test-results/v2-12", `${route.name}-${viewport.name}.png`), fullPage: true });
        }
      } finally {
        await context.close();
      }
    }
  });

  test("T07/T08/T10: giỏ vãng lai, mua ngay qua đăng nhập, đặt COD thật và giữ giỏ cũ", async ({ page }) => {
    test.setTimeout(90000);
    await page.goto("/products");
    const products = (await fetchData<{ id: number; name: string; inStock: boolean }[]>(page, "/api/v1/products")).filter(item => item.inStock);
    expect(products.length).toBeGreaterThanOrEqual(2);
    const retained = products[0];
    const purchased = products[1];
    await page.goto(`/products/${retained.id}`);
    const addRetained = page.getByRole("button", { name: "Thêm vào giỏ" });
    await expect(addRetained).toBeEnabled();
    await addRetained.click();
    await expect(page.getByText(`${retained.name} đã được thêm vào giỏ.`)).toBeVisible();
    await page.goto(`/products/${purchased.id}`);
    const addPurchased = page.getByRole("button", { name: "Thêm vào giỏ" });
    await expect(addPurchased).toBeEnabled();
    await addPurchased.click();
    await expect(page.getByText(`${purchased.name} đã được thêm vào giỏ.`)).toBeVisible();
    await page.goto("/cart");
    await expect(page.getByText(retained.name, { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText(purchased.name, { exact: true })).toBeVisible();
    await page.goto(`/products/${purchased.id}`);
    await page.getByRole("button", { name: "Mua ngay" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByLabel("Email").fill(customerEmail);
    await page.getByLabel("Mật khẩu").fill(customerPassword);
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(page).toHaveURL("/checkout");
    await page.locator("#address").fill("Địa chỉ thử nghiệm Nhà Hoa");
    await page.locator("#zone").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Cập nhật tạm tính" }).click();
    const summary = page.getByRole("complementary", { name: "Tóm tắt đơn hàng" });
    await expect(summary.getByText(`${purchased.name} × 1`, { exact: false })).toBeVisible();
    await expect(summary.getByText(retained.name, { exact: false })).toHaveCount(0);
    const responsePromise = page.waitForResponse(response => response.url().endsWith("/api/v1/orders") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Đặt hàng · Thanh toán COD" }).click();
    const response = await responsePromise;
    expect(response.status()).toBe(201);
    await expect(page).toHaveURL(/\/orders\/\d+\/success$/);
    const orderId = Number(new URL(page.url()).pathname.split("/")[2]);
    const order = await fetchData<{ id: number; code: string; lines: { productId: number; quantity: number }[] }>(page, `/api/v1/orders/${orderId}`);
    expect(order.id).toBe(orderId);
    expect(order.lines.map(({ productId, quantity }) => ({ productId, quantity }))).toEqual([{ productId: purchased.id, quantity: 1 }]);
    await page.reload();
    await expect(page.getByText(order.code, { exact: true })).toBeVisible();
    await page.goto("/cart");
    await expect(page.getByText(retained.name, { exact: true })).toBeVisible();
    await expect(page.getByText(purchased.name, { exact: true })).toBeVisible();
    await page.goto(`/account/orders/${order.id}`);
    await expect(page.getByText(order.code, { exact: true })).toBeVisible();
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Hủy đơn" }).click();
    await expect(page.getByText("Đã hủy", { exact: true }).first()).toBeVisible();
  });
});
