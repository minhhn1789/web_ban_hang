import { expect, test } from "@playwright/test";

const admin = { id: 1, fullName: "Quản trị Nhà Hoa", email: "admin@example.com", role: "ADMIN" as const };

test("NH-05: admin đăng nhập qua CSRF riêng và vào shell quản trị", async ({ page }) => {
  let signedIn = false;
  await page.route("**/api/v1/admin/auth/csrf", async (route) => {
    await route.fulfill({ json: { success: true, data: { csrfToken: "admin-csrf" } } });
  });
  await page.route("**/api/v1/admin/auth/me", async (route) => {
    if (signedIn) await route.fulfill({ json: { success: true, data: { user: admin } } });
    else await route.fulfill({ status: 401, json: { success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập quản trị để tiếp tục." } } });
  });
  await page.route("**/api/v1/admin/auth/login", async (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe("admin-csrf");
    expect(route.request().postDataJSON()).toEqual({ email: "admin@example.com", password: "hoa-tuoi-2026" });
    signedIn = true;
    await route.fulfill({ json: { success: true, data: { user: admin, csrfToken: "rotated-admin-csrf" } } });
  });

  await page.goto("/admin/login");
  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel("Mật khẩu").fill("hoa-tuoi-2026");
  await page.getByRole("button", { name: "Đăng nhập quản trị" }).click();
  await expect(page).toHaveURL("/admin");
  await expect(page.getByRole("navigation", { name: "Điều hướng quản trị" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Thu gọn menu" })).toBeVisible();
});

test("NH-05: khách không được vào trang quản trị và sai vai trò hiện lỗi chung", async ({ page }) => {
  await page.route("**/api/v1/admin/auth/csrf", async (route) => {
    await route.fulfill({ json: { success: true, data: { csrfToken: "admin-csrf" } } });
  });
  await page.route("**/api/v1/admin/auth/me", async (route) => {
    await route.fulfill({ status: 403, json: { success: false, error: { code: "FORBIDDEN", message: "Bạn không có quyền truy cập khu vực quản trị." } } });
  });
  await page.goto("/admin");
  await expect(page).toHaveURL("/admin/login");

  await page.route("**/api/v1/admin/auth/login", async (route) => {
    await route.fulfill({ status: 401, json: {
      success: false, error: { code: "INVALID_CREDENTIALS", message: "Email hoặc mật khẩu không đúng." },
    } });
  });
  await page.getByLabel("Email").fill("customer@example.com");
  await page.getByLabel("Mật khẩu").fill("hoa-tuoi-2026");
  await page.getByRole("button", { name: "Đăng nhập quản trị" }).click();
  await expect(page.getByRole("alert")).toHaveText("Email hoặc mật khẩu không đúng.");
});

test("NH-05: menu admin thu gọn và logout gọi endpoint quản trị", async ({ page }) => {
  let signedIn = true;
  await page.route("**/api/v1/admin/auth/csrf", async (route) => {
    await route.fulfill({ json: { success: true, data: { csrfToken: "admin-csrf" } } });
  });
  await page.route("**/api/v1/admin/auth/me", async (route) => {
    if (signedIn) await route.fulfill({ json: { success: true, data: { user: admin } } });
    else await route.fulfill({ status: 401, json: { success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập quản trị để tiếp tục." } } });
  });
  await page.route("**/api/v1/admin/auth/logout", async (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe("admin-csrf");
    signedIn = false;
    await route.fulfill({ json: { success: true, data: { loggedOut: true } } });
  });
  await page.goto("/admin");
  await expect(page.getByRole("navigation", { name: "Điều hướng quản trị" })).toBeVisible();
  await page.getByRole("button", { name: "Thu gọn menu" }).click();
  await expect(page.getByRole("button", { name: "Mở rộng menu" })).toBeVisible();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL("/admin/login");
});

test("V2-08: admin có thể đăng nhập bằng bàn phím", async ({ page }) => {
  let signedIn = false;
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf-keyboard" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => signedIn
    ? route.fulfill({ json: { success: true, data: { user: admin } } })
    : route.fulfill({ status: 401, json: { success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập quản trị để tiếp tục." } } }));
  await page.route("**/api/v1/admin/auth/login", async (route) => {
    signedIn = true;
    await route.fulfill({ json: { success: true, data: { user: admin, csrfToken: "csrf-rotated" } } });
  });
  await page.goto("/admin/login");
  await page.getByLabel("Email").focus();
  await page.keyboard.type("admin@example.com");
  await page.keyboard.press("Tab");
  await page.keyboard.type("correct-password");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/admin");
});
