import { expect, test } from "@playwright/test";

const admin = { id: 3, fullName: "Quản trị Nhà Hoa", email: "admin@example.test", role: "ADMIN" as const };

test("NH-08: tìm, tạo, sửa, ẩn rồi hiện danh mục bằng API quản trị", async ({ page }) => {
  let categories = [{ id: 12, code: "DM000012", name: "Sinh nhật", isVisible: true }];
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: admin } } }));
  await page.route("**/api/v1/admin/categories**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      const url = new URL(request.url());
      const q = url.searchParams.get("q")?.toLowerCase() ?? "";
      const visible = url.searchParams.get("visible");
      const filtered = categories.filter((item) => item.name.toLowerCase().includes(q) || item.code.toLowerCase().includes(q))
        .filter((item) => visible === null || String(item.isVisible) === visible);
      await route.fulfill({ json: { success: true, data: filtered, meta: { page: 1, pageSize: 10, total: filtered.length, totalPages: filtered.length ? 1 : 0 } } });
      return;
    }
    expect(request.headers()["x-csrf-token"]).toBe("csrf");
    if (request.method() === "POST") {
      const body = request.postDataJSON() as { name: string; isVisible: boolean };
      const created = { id: 13, code: "DM000013", ...body };
      categories.push(created);
      await route.fulfill({ status: 201, json: { success: true, data: created } });
      return;
    }
    const id = Number(new URL(request.url()).pathname.split("/").at(-1));
    const item = categories.find((category) => category.id === id)!;
    Object.assign(item, request.postDataJSON());
    await route.fulfill({ json: { success: true, data: item } });
  });

  await page.goto("/admin/categories");
  await expect(page.getByRole("heading", { name: "Danh mục", level: 1 })).toBeVisible();
  await expect(page.getByText("DM000012")).toBeVisible();
  await page.getByLabel("Tìm theo tên hoặc mã danh mục").fill("00012");
  await page.getByRole("button", { name: "Tìm kiếm" }).click();
  await expect(page.getByText("Sinh nhật")).toBeVisible();
  await page.getByLabel("Tìm theo tên hoặc mã danh mục").fill("");
  await page.getByRole("button", { name: "Tìm kiếm" }).click();

  await page.getByRole("button", { name: "Thêm danh mục" }).click();
  await page.getByLabel("Tên danh mục").fill("  Kỷ niệm  ");
  await page.getByRole("button", { name: "Lưu danh mục" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Danh mục đã tạo thành công." })).toBeVisible();
  await expect(page.getByText("Kỷ niệm")).toBeVisible();
  await expect(page.getByText("DM000013")).toBeVisible();

  await page.getByRole("button", { name: "Sửa" }).last().click();
  await page.getByLabel("Tên danh mục").fill("Ngày cưới");
  await page.getByRole("button", { name: "Lưu danh mục" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Danh mục đã cập nhật thành công." })).toBeVisible();
  await expect(page.getByText("Ngày cưới")).toBeVisible();

  await page.getByRole("button", { name: "Ẩn" }).last().click();
  await expect(page.getByRole("dialog")).toContainText("Trạng thái hiển thị riêng của từng mẫu được giữ nguyên");
  await page.getByRole("button", { name: "Ẩn danh mục" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã ẩn danh mục thành công." })).toBeVisible();
  await expect(page.getByRole("row", { name: /DM000013/ }).getByText("Đang ẩn", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Hiện" }).last().click();
  await page.getByRole("button", { name: "Hiện danh mục" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã hiện danh mục thành công." })).toBeVisible();
  await expect(page.getByRole("row", { name: /DM000013/ }).getByText("Đang hiển thị", { exact: true })).toBeVisible();
});

test("V2-09: bảng danh mục cuộn bên trong vùng riêng trên điện thoại", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: admin } } }));
  await page.route("**/api/v1/admin/categories**", (route) => route.fulfill({
    json: { success: true, data: [{ id: 12, code: "DM000012", name: "Sinh nhật", isVisible: true }], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } },
  }));
  await page.goto("/admin/categories");
  const tableArea = page.getByTestId("admin-category-table-scroll");
  await expect(tableArea).toBeVisible();
  const dimensions = await tableArea.evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth, page: document.documentElement.scrollWidth }));
  expect(dimensions.scroll).toBeGreaterThan(dimensions.client);
  expect(dimensions.page).toBeLessThanOrEqual(391);
});
