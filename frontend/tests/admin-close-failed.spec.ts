import { expect, test } from "@playwright/test";

test("NH-29: đóng đơn giao thất bại gửi trạng thái kỳ vọng và lựa chọn không hoàn tồn", async ({ page }) => {
  const order = {
    id: 29, code: "NH000029", status: "DELIVERY_FAILED", createdAt: "2026-12-01T10:00:00.000Z",
    deliveryDate: "2026-12-20T10:00:00.000Z", buyerName: "Người mua", buyerPhone: "0900000000",
    recipientName: "Người nhận", recipientPhone: "0900000001", total: 500000, address: "Địa chỉ giao",
    zoneCode: "INNER", cardMessage: null, shopNote: null, paymentMethod: "COD", paidAt: null,
    subtotal: 500000, shippingFee: 0,
    lines: [{ productId: 1, code: "HH000001", name: "Bó hoa", quantity: 1, unitPrice: 500000, lineTotal: 500000 }],
    history: [],
  };
  await page.route("**/api/v1/admin/auth/csrf", (route) => route.fulfill({ json: { success: true, data: { csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/auth/me", (route) => route.fulfill({ json: { success: true, data: { user: { id: 3, fullName: "Quản trị", email: "admin@example.test", role: "ADMIN" }, csrfToken: "csrf" } } }));
  await page.route("**/api/v1/admin/orders/29", (route) => route.fulfill({ json: { success: true, data: order } }));
  let patchBody: Record<string, unknown> | undefined;
  await page.route("**/api/v1/admin/orders/29/status", async (route) => {
    patchBody = route.request().postDataJSON();
    await route.fulfill({ json: { success: true, data: { ...order, status: "CLOSED_FAILED" } } });
  });

  await page.goto("/admin/orders/29");
  await page.getByRole("button", { name: "Đóng đơn giao thất bại" }).click();
  await page.getByLabel("Không hoàn tồn").check();
  await page.getByLabel("Lý do đóng đơn (bắt buộc)").fill("Hoa đã hỏng");
  await page.getByRole("button", { name: "Xác nhận đóng đơn" }).click();

  await expect.poll(() => patchBody).toMatchObject({
    expectedStatus: "DELIVERY_FAILED", status: "CLOSED_FAILED", reason: "Hoa đã hỏng", restock: false,
  });
});
