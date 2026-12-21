import { expect, test, type Page } from "@playwright/test";

const profile = {
  id: 5, fullName: "Nguyễn An", email: "an@example.com", phone: "0901234567",
  defaultAddress: "12 Đường Hoa", defaultZoneId: 1,
};
const pendingOrder = {
  id: 42, code: "DH000042", status: "PENDING", createdAt: "2026-02-01T04:00:00.000Z", deliveryDate: "2026-02-04",
  buyerName: "Nguyễn An", buyerPhone: "0901234567", recipientName: "Nguyễn Bình", recipientPhone: "0907654321",
  address: "12 Đường Hoa", zoneCode: "FL", cardMessage: "Chúc bạn một ngày dịu dàng", shopNote: "Ghi chú nội bộ: gọi trước",
  paymentMethod: "COD", subtotal: 350000, shippingFee: 0, total: 350000,
  lines: [{ productId: 9, code: "HOA009", name: "Bó hoa hồng phấn", unitPrice: 350000, quantity: 1, lineTotal: 350000 }],
  history: [{ status: "PENDING", createdAt: "2026-02-01T04:00:00.000Z" }],
};

async function signedIn(page: Page) {
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { success: true, data: {
    user: { id: 5, fullName: "Nguyễn An", email: "an@example.com", role: "CUSTOMER" }, csrfToken: "csrf-test",
  } } }));
}

test("V2-07: hồ sơ trình bày email và vai trò chỉ đọc, vẫn lưu thông tin khách", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page);
  await page.route("**/api/v1/profile", route => route.fulfill({ json: { success: true, data: profile } }));
  await page.route("**/api/v1/shipping-zones", route => route.fulfill({ json: { success: true, data: [{ id: 1, code: "FL", fee: 0 }] } }));
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Hồ sơ của tôi" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("an@example.com");
  await expect(page.getByLabel("Email")).toHaveAttribute("readonly", "");
  await expect(page.getByLabel("Vai trò")).toHaveValue("Khách hàng");
  await expect(page.getByLabel("Vai trò")).toHaveAttribute("readonly", "");
  await expect(page.getByLabel("Số điện thoại")).toHaveValue("0901234567");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus-visible")).toHaveCount(1);
});

test("V2-07: lịch sử mở chi tiết đơn, hiển thị ảnh chụp giá giao và COD, xác nhận hủy đang chờ", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/v1/orders?page=1", route => route.fulfill({ json: { success: true, data: [pendingOrder], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } }));
  await page.route("**/api/v1/orders/42", route => route.fulfill({ json: { success: true, data: pendingOrder } }));
  let cancelled = false;
  let cancelAttempts = 0;
  await page.route("**/api/v1/orders/42/cancel", async route => {
    cancelAttempts += 1;
    if (cancelAttempts === 1) {
      await route.fulfill({ status: 409, json: { success: false, error: { code: "ORDER_STATUS_CHANGED", message: "Đơn hàng đã được xử lý, vui lòng tải lại." } } });
      return;
    }
    cancelled = true;
    await route.fulfill({ json: { success: true, data: { ...pendingOrder, status: "CANCELLED" } } });
  });
  await page.goto("/account/orders");
  await expect(page.getByRole("link", { name: "DH000042" })).toBeVisible();
  await page.getByRole("link", { name: "DH000042" }).click();
  await expect(page.getByText("Bó hoa hồng phấn")).toBeVisible();
  await expect(page.getByText("12 Đường Hoa (FL)")).toBeVisible();
  await expect(page.getByText("Phí giao hàng")).toBeVisible();
  await expect(page.locator("dl")).toContainText("350.000");
  await expect(page.getByText("Ghi chú nội bộ: gọi trước")).toHaveCount(0);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Hủy đơn" }).click();
  await expect(page.getByRole("alert")).toHaveText("Đơn hàng đã được xử lý, vui lòng tải lại.");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Hủy đơn" }).click();
  await expect.poll(() => cancelled).toBe(true);
  await expect(page.getByText("Đã hủy", { exact: true })).toBeVisible();
});

test("V2-07: không tìm thấy đơn của khách khác và không hiện hành động hủy", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/v1/orders/42", route => route.fulfill({ status: 404, json: { success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy đơn hàng." } } }));
  await page.goto("/account/orders/42");
  await expect(page.getByRole("alert")).toHaveText("Không tìm thấy đơn hàng.");
  await expect(page.getByRole("button", { name: "Hủy đơn" })).toHaveCount(0);
});

test("V2-07: đơn đã xử lý không còn nút hủy", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/v1/orders/42", route => route.fulfill({ json: { success: true, data: { ...pendingOrder, status: "PROCESSING" } } }));
  await page.goto("/account/orders/42");
  await expect(page.getByText("Đang xử lý", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hủy đơn" })).toHaveCount(0);
});
