import { expect, test } from "@playwright/test";

const admin = { id: 3, fullName: "Quản trị Nhà Hoa", email: "admin@example.test", role: "ADMIN" as const };
const category = { id: 7, code: "DM000007", name: "Hoa sinh nhật", isVisible: true };
const product = {
  id: 21, code: "SP000021", categoryId: 7, categoryName: category.name, name: "Bó hồng dịu dàng",
  description: "Một bó hoa hồng nhẹ nhàng.", imageKey: "flowers/rose.webp", imageUrl: "/images/rose.webp",
  price: 520000, stock: 4, isVisible: true, isFeatured: true, version: 3,
  createdAt: "2026-12-14T09:00:00.000Z", updatedAt: "2026-12-14T09:00:00.000Z",
};

async function authenticate(page: import("@playwright/test").Page) {
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: admin } } }));
}

test("V2-09: lọc mẫu qua API, ẩn/hiện và sửa mà giữ ảnh hiện tại", async ({ page }) => {
  let visible = true;
  let updateBody: Record<string, unknown> | undefined;
  await authenticate(page);
  await page.route("**/api/v1/admin/categories**", (route) => route.fulfill({ json: { success: true, data: [category], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }));
  await page.route("**/api/v1/admin/products**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      const url = new URL(request.url());
      const matches = url.searchParams.get("q")?.includes("021") ?? true;
      const item = { ...product, isVisible: url.searchParams.get("visible") === "false" ? false : visible };
      await route.fulfill({ json: { success: true, data: matches ? [item] : [], meta: { page: Number(url.searchParams.get("page") ?? "1"), pageSize: 10, total: matches ? 11 : 0, totalPages: matches ? 2 : 0 } } });
      return;
    }
    updateBody = request.postDataJSON() as Record<string, unknown>;
    visible = Boolean(updateBody.isVisible ?? visible);
    await route.fulfill({ json: { success: true, data: { ...product, ...updateBody, isVisible: visible, version: 4 } } });
  });
  await page.route("**/api/v1/admin/products/21", async (route) => {
    if (route.request().method() === "GET") await route.fulfill({ json: { success: true, data: { ...product, isVisible: visible } } });
    else {
      updateBody = route.request().postDataJSON() as Record<string, unknown>;
      if (updateBody.version === 3 && updateBody.name === "Tên đã chỉnh sửa") {
        await route.fulfill({ status: 409, json: { success: false, error: { code: "STALE_PRODUCT", message: "Mẫu hoa đã thay đổi." } } });
      } else {
        await route.fulfill({ json: { success: true, data: { ...product, ...updateBody, version: 4 } } });
      }
    }
  });

  await page.goto("/admin/products");
  await expect(page.getByRole("heading", { name: "Mẫu hoa", level: 1 })).toBeVisible();
  await page.getByLabel("Tìm theo tên hoặc mã mẫu").fill("000021");
  await page.getByRole("button", { name: "Tìm" }).click();
  await expect(page.getByText("SP000021")).toBeVisible();
  await page.getByRole("button", { name: "Sau" }).click();
  await expect(page.getByText("Trang 2 / 2")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("page")).toBe("2");
  await page.getByRole("button", { name: "Trước" }).click();
  await page.getByLabel("Trạng thái hiển thị").selectOption("false");
  await expect(page.getByText("Đang ẩn")).toBeVisible();

  await page.getByRole("button", { name: "Hiện" }).click();
  await expect(page.getByRole("status")).toContainText("SP000021 đã hiện");
  expect(updateBody?.version).toBe(3);

  await page.goto("/admin/products/21/edit");
  await expect(page.getByRole("img", { name: "Ảnh mẫu hoa hiện tại" })).toHaveAttribute("src", "/images/rose.webp");
  await page.getByLabel("Tên mẫu hoa").fill("Bó hoa hồng mới");
  await page.getByRole("button", { name: "Lưu mẫu hoa" }).click();
  await expect(page).toHaveURL(/\/admin\/products\?updated=SP000021/);
  expect(updateBody?.version).toBe(3);
  expect(updateBody).not.toHaveProperty("image");
});

test("V2-09: biểu mẫu báo xung đột phiên bản", async ({ page }) => {
  await authenticate(page);
  await page.route("**/api/v1/admin/categories**", (route) => route.fulfill({ json: { success: true, data: [category], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }));
  await page.route("**/api/v1/admin/products/21", async (route) => {
    if (route.request().method() === "GET") await route.fulfill({ json: { success: true, data: product } });
    else await route.fulfill({ status: 409, json: { success: false, error: { code: "STALE_PRODUCT", message: "Mẫu hoa đã thay đổi." } } });
  });
  await page.route("**/api/v1/admin/products?**", (route) => route.fulfill({ json: { success: true, data: [product], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }));

  await page.goto("/admin/products/21/edit");
  await page.getByLabel("Tên mẫu hoa").fill("Tên đã chỉnh sửa");
  await page.getByRole("button", { name: "Lưu mẫu hoa" }).click();
  await expect(page.getByRole("alert")).toContainText("Mẫu hoa vừa được thay đổi");

});

for (const width of [390, 768, 1024, 1440]) {
  test(`V2-09: mẫu hoa giữ điều hướng và cuộn bảng riêng ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await authenticate(page);
    await page.route("**/api/v1/admin/categories**", (route) => route.fulfill({ json: { success: true, data: [category], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }));
    await page.route("**/api/v1/admin/products**", (route) => route.fulfill({ json: { success: true, data: [product], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }));
    await page.goto("/admin/products");

    const navigation = page.getByRole("navigation", { name: "Điều hướng quản trị" });
    await expect(navigation).toBeVisible();
    await expect(navigation.getByRole("link", { name: "Sản phẩm" })).toHaveAttribute("aria-current", "page");
    if (width < 768) {
      await page.getByRole("button", { name: "Đóng menu quản trị" }).click();
      await expect(navigation).toBeHidden();
      await page.getByRole("button", { name: "Mở menu quản trị" }).click();
      await expect(navigation).toBeVisible();
    }
    const tableArea = page.getByTestId("admin-table-scroll");
    await expect(tableArea).toBeVisible();
    const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
    expect(dimensions.page, "trang mẫu hoa không tràn ngang").toBeLessThanOrEqual(dimensions.viewport + 1);
    const tableDimensions = await tableArea.evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth,
      overflowX: getComputedStyle(element).overflowX,
    }));
    expect(tableDimensions.overflowX).toBe("auto");
    if (width <= 1024) expect(tableDimensions.scroll, "bảng rộng cuộn trong vùng riêng").toBeGreaterThan(tableDimensions.client);
  });
}

test("V2-09: tạo mẫu mới với một ảnh xem trước", async ({ page }) => {
  await authenticate(page);
  await page.route("**/api/v1/admin/categories**", (route) => route.fulfill({ json: { success: true, data: [category], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }));
  await page.route("**/api/v1/admin/products", async (route) => {
    expect(route.request().method()).toBe("POST");
    await route.fulfill({ status: 201, json: { success: true, data: { ...product, code: "SP000022", name: "Bó hoa mới" } } });
  });
  await page.goto("/admin/products/create");
  await page.getByLabel("Tên mẫu hoa").fill("Bó hoa mới");
  await page.getByLabel("Danh mục").selectOption("7");
  await page.getByLabel("Mô tả").fill("Bó hoa dành tặng một người thân yêu.");
  await page.getByLabel("Giá bán (₫)").fill("460000");
  await page.getByLabel("Tồn kho").fill("3");
  await page.getByLabel("Ảnh mẫu hoa").setInputFiles({ name: "bouquet.png", mimeType: "image/png", buffer: Buffer.from("sample image") });
  await expect(page.getByRole("img", { name: "Xem trước ảnh mẫu hoa" })).toBeVisible();
  await page.getByRole("button", { name: "Lưu mẫu hoa" }).click();
  await expect(page).toHaveURL(/\/admin\/products\?created=SP000022/);
});
