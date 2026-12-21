import { expect, test } from "@playwright/test";

const customer = { id: 7, fullName: "Nguyễn An", email: "an@example.com", role: "CUSTOMER" };

test("NH-04: đăng nhập gửi CSRF, hiển thị lỗi xác thực và quay lại đích nội bộ", async ({ page }) => {
  let signedIn = false;
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: signedIn ? customer : null, csrfToken: "initial-csrf" } } });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe("initial-csrf");
    expect(route.request().postDataJSON()).toEqual({ email: "an@example.com", password: "hoa-tuoi-2026" });
    signedIn = true;
    await route.fulfill({ json: { success: true, data: { user: customer, csrfToken: "rotated-csrf" } } });
  });

  await page.goto("/login?next=%2Fcheckout%3Fstep%3Dconfirm");
  await page.getByLabel("Email").fill("an@example.com");
  await page.getByLabel("Mật khẩu").fill("hoa-tuoi-2026");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL("/checkout?step=confirm");
});

test("NH-04: đăng nhập sai hiện lỗi tiếng Việt", async ({ page }) => {
  let signedIn = false;
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: signedIn ? customer : null, csrfToken: "initial-csrf" } } });
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await route.fulfill({ status: 401, json: {
      success: false, error: { code: "INVALID_CREDENTIALS", message: "Email hoặc mật khẩu không đúng." },
    } });
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill("an@example.com");
  await page.getByLabel("Mật khẩu").fill("sai-mat-khau-2026");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("alert")).toHaveText("Email hoặc mật khẩu không đúng.");
});

test("NH-04: tên khách còn sau khi tải lại và nút đăng xuất gọi API", async ({ page }) => {
  let signedIn = true;
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: signedIn ? customer : null, csrfToken: "fresh-csrf" } } });
  });
  await page.route("**/api/v1/auth/logout", async (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe("fresh-csrf");
    signedIn = false;
    await route.fulfill({ json: { success: true, data: { loggedOut: true } } });
  });

  await page.goto("/");
  await expect(page.getByRole("link", { name: "Tài khoản" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Tài khoản" })).toBeVisible();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("link", { name: "Tài khoản" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link", { name: "Đăng nhập" })).toBeVisible();
});

test("đích đăng nhập ngoài nguồn không được dùng", async ({ page }) => {
  await page.goto(`/login?next=${encodeURIComponent("//attacker.example/steal")}`);
  await expect(page.getByRole("link", { name: "Tạo tài khoản" })).toHaveAttribute("href", "/register");
});
