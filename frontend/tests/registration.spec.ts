import { expect, test } from "@playwright/test";

test("T01: đăng ký thành công chuyển tới đăng nhập và giữ đích quay lại nội bộ", async ({ page }) => {
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: null, csrfToken: "test-csrf-token" } } });
  });
  await page.route("**/api/v1/auth/register", async (route) => {
    expect(route.request().headers()["x-csrf-token"]).toBe("test-csrf-token");
    await route.fulfill({ status: 201, json: { success: true, data: { id: 5, fullName: "Nguyễn An", email: "an@example.com" } } });
  });

  await page.goto("/register?next=%2Fcheckout");
  await page.getByLabel("Họ và tên").fill("Nguyễn An");
  await page.getByLabel("Email").fill("an@example.com");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("hoa-tuoi-2026");
  await page.getByLabel("Xác nhận mật khẩu").fill("hoa-tuoi-2026");
  await page.getByRole("button", { name: "Đăng ký" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fcheckout&registered=1$/);
  await expect(page.getByRole("heading", { name: "Đăng nhập" })).toBeVisible();
  await expect(page.getByText("Tài khoản của bạn đã được tạo thành công.", { exact: true })).toBeVisible();
});

test("mở đăng nhập trực tiếp không báo đăng ký thành công", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Đăng nhập" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("đích quay lại chỉ nhận URL cùng nguồn, không nhận dạng backslash hay network path", async ({ page }) => {
  for (const destination of ["//attacker.example/path", "/\\attacker.example/path", "https://attacker.example/path"]) {
    await page.goto(`/register?next=${encodeURIComponent(destination)}`);
    await expect(page.getByRole("link", { name: "Đăng nhập" })).toHaveAttribute("href", "/login");
  }

  await page.goto(`/register?next=${encodeURIComponent("/checkout")}`);
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toHaveAttribute("href", "/login?next=%2Fcheckout");
});

test("T02: hiển thị lỗi ngay cạnh từng trường đăng ký", async ({ page }) => {
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: null, csrfToken: "test-csrf-token" } } });
  });
  await page.route("**/api/v1/auth/register", async (route) => {
    await route.fulfill({ status: 422, json: {
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Vui lòng kiểm tra lại thông tin.", fields: {
        fullName: "Họ và tên phải có ít nhất 2 ký tự.", email: "Email không hợp lệ.",
        password: "Mật khẩu phải có ít nhất 10 ký tự.", confirmPassword: "Mật khẩu xác nhận không khớp.",
      } },
    } });
  });

  await page.goto("/register");
  await page.getByRole("button", { name: "Đăng ký" }).click();
  await expect(page.getByText("Họ và tên phải có ít nhất 2 ký tự.")).toBeVisible();
  await expect(page.getByText("Email không hợp lệ.")).toBeVisible();
  await expect(page.getByText("Mật khẩu phải có ít nhất 10 ký tự.")).toBeVisible();
  await expect(page.getByText("Mật khẩu xác nhận không khớp.")).toBeVisible();
});

test("T01: email đã dùng được báo ngay cạnh trường email", async ({ page }) => {
  await page.route("**/api/v1/auth/me", async (route) => {
    await route.fulfill({ json: { success: true, data: { user: null, csrfToken: "test-csrf-token" } } });
  });
  await page.route("**/api/v1/auth/register", async (route) => {
    await route.fulfill({ status: 409, json: {
      success: false,
      error: { code: "EMAIL_ALREADY_EXISTS", message: "Email này đã được đăng ký.", fields: {
        email: "Email này đã được đăng ký.",
      } },
    } });
  });

  await page.goto("/register");
  await page.getByLabel("Họ và tên").fill("Nguyễn An");
  await page.getByLabel("Email").fill("an@example.com");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("hoa-tuoi-2026");
  await page.getByLabel("Xác nhận mật khẩu").fill("hoa-tuoi-2026");
  await page.getByRole("button", { name: "Đăng ký" }).click();
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-describedby", "email-error");
  await expect(page.getByText("Email này đã được đăng ký.")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
