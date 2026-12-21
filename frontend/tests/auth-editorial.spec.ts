import { expect, test } from "@playwright/test";

test("đăng nhập và đăng ký có tranh hoa, dễ đọc trên màn hình nhỏ và thao tác bằng bàn phím", async ({ page }) => {
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: null, csrfToken: "test-csrf" } } });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login?next=%2Fcheckout");
  await expect(page.getByRole("img", { name: "Bó hoa hồng phấn và lá xanh được gói giấy" })).toBeVisible();
  const loginForm = page.getByRole("form", { name: "Đăng nhập khách hàng" });
  await expect(loginForm).toBeVisible();
  const mobileArtY = await page.locator(".auth-art").evaluate((element) => element.getBoundingClientRect().y);
  const mobileCardY = await page.locator(".auth-card").evaluate((element) => element.getBoundingClientRect().y);
  expect(mobileArtY).toBeLessThan(mobileCardY);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "← Nhà Hoa" })).toBeFocused();
  await page.getByLabel("Email").fill("an@example.com");
  await page.getByLabel("Mật khẩu").fill("wrong-password");
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({ status: 401, json: {
      success: false, error: { code: "INVALID_CREDENTIALS", message: "Email hoặc mật khẩu không đúng." },
    } });
  });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("Email hoặc mật khẩu không đúng.");
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Mật khẩu")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Mật khẩu")).toBeFocused();

  await page.goto("/register?next=%2Fcart");
  await expect(page.getByRole("img", { name: "Bó hoa hồng phấn và lá xanh được gói giấy" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Tạo tài khoản khách hàng" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveAttribute("autocomplete", "email");
  await page.setViewportSize({ width: 1440, height: 1000 });
  const desktopArtX = await page.locator(".auth-art").evaluate((element) => element.getBoundingClientRect().x);
  const desktopCardX = await page.locator(".auth-card").evaluate((element) => element.getBoundingClientRect().x);
  expect(desktopArtX).toBeLessThan(desktopCardX);
});

test("lỗi máy chủ khi đăng nhập không đánh dấu thông tin đăng nhập sai", async ({ page }) => {
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: null, csrfToken: "test-csrf" } } });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({ status: 500, json: {
      success: false, error: { code: "INTERNAL_ERROR", message: "Máy chủ đang bận. Vui lòng thử lại." },
    } });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("an@example.com");
  await page.getByLabel("Mật khẩu").fill("hoa-tuoi-2026");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("alert")).toHaveText("Máy chủ đang bận. Vui lòng thử lại.");
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "false");
  await expect(page.getByLabel("Mật khẩu")).toHaveAttribute("aria-invalid", "false");
});

test("đăng nhập giữ giỏ khách và loại bỏ đích quay lại bên ngoài", async ({ page }) => {
  const customer = { id: 9, fullName: "Nguyễn An", email: "an@example.com", role: "CUSTOMER" };
  await page.addInitScript(() => {
    localStorage.setItem("nha-hoa:cart:guest", JSON.stringify([{ productId: 12, quantity: 1 }]));
    sessionStorage.setItem("nha-hoa:buy-now", JSON.stringify({ productId: 18, quantity: 2 }));
  });
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: null, csrfToken: "test-csrf" } } });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: customer, csrfToken: "rotated" } } });
  });
  await page.goto(`/login?next=${encodeURIComponent("//attacker.example")}`);
  await page.getByLabel("Email").fill(customer.email);
  await page.getByLabel("Mật khẩu").fill("hoa-tuoi-2026");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nha-hoa:cart:user:9")))
    .toBe(JSON.stringify([{ productId: 12, quantity: 1 }]));
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nha-hoa:cart:guest"))).toBeNull();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("nha-hoa:buy-now")))
    .toBe(JSON.stringify({ productId: 18, quantity: 2 }));
  await expect(page).toHaveURL("/");
});
