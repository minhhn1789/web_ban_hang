import { expect, test, type Page, type Route } from "@playwright/test";

const customer = {
  id: 5,
  fullName: "Nguyễn An",
  email: "an@example.test",
  role: "CUSTOMER",
};
const profile = {
  id: customer.id,
  fullName: customer.fullName,
  email: customer.email,
  phone: "0901234567",
  defaultAddress: "12 Đường Hoa, Phường 1",
  defaultZoneId: 2,
};
const initialPreview = {
  lines: [{ productId: 1, code: "HH000001", name: "Bó hồng dịu dàng", quantity: 2, unitPrice: 490000, lineTotal: 980000 }],
  subtotal: 980000,
  shippingFee: 30000,
  total: 1010000,
};

function createdOrder() {
  return {
    id: 42,
    code: "DH000042",
    status: "PENDING",
    createdAt: "2026-12-14T09:00:00.000Z",
    deliveryDate: "2026-12-16",
    buyerName: customer.fullName,
    buyerPhone: profile.phone,
    recipientName: customer.fullName,
    recipientPhone: profile.phone,
    address: profile.defaultAddress,
    zoneCode: "LC",
    cardMessage: "Chúc một ngày thật dịu dàng.",
    shopNote: null,
    paymentMethod: "COD" as const,
    subtotal: 980000,
    shippingFee: 30000,
    total: 1010000,
    lines: [{ productId: 1, code: "HH000001", name: "Bó hồng dịu dàng", unitPrice: 490000, quantity: 2, lineTotal: 980000 }],
    history: [{ status: "PENDING", createdAt: "2026-12-14T09:00:00.000Z" }],
  };
}

async function setCheckoutApi(page: Page, options?: { authenticated?: boolean; userId?: number; cart?: Array<{ productId: number; quantity: number }>; buyNow?: { productId: number; quantity: number } }) {
  const userId = options?.userId ?? customer.id;
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { success: true, data: {
    user: options?.authenticated === false ? null : { ...customer, id: userId },
    csrfToken: "checkout-test-csrf",
  } } }));
  await page.route("**/api/v1/profile", route => route.fulfill({ json: { success: true, data: profile } }));
  await page.route("**/api/v1/shipping-zones", route => route.fulfill({ json: { success: true, data: [
    { id: 1, code: "FL", fee: 0 }, { id: 2, code: "LC", fee: 30000 }, { id: 3, code: "TL", fee: 45000 },
  ] } }));
  await page.addInitScript(({ id, cart, buyNow }) => {
    localStorage.setItem(`nha-hoa:cart:user:${id}`, JSON.stringify(cart));
    if (buyNow) sessionStorage.setItem("nha-hoa:buy-now", JSON.stringify(buyNow));
  }, { id: userId, cart: options?.cart ?? [{ productId: 1, quantity: 2 }], buyNow: options?.buyNow });
}

async function previewCheckout(page: Page) {
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { name: "Thông tin giao hoa" })).toBeVisible();
  await page.getByRole("button", { name: "Cập nhật tạm tính" }).click();
  await expect(page.getByText("Đã cập nhật tạm tính theo giá và phí giao hiện tại.")).toBeVisible();
}

async function fulfillOrder(route: Route) {
  await route.fulfill({ status: 201, json: { success: true, data: createdOrder() } });
}

test("V2-05: shows current COD breakdown and sends the expected checkout data", async ({ page }) => {
  await setCheckoutApi(page);
  let previewBody: unknown;
  let orderBody: Record<string, unknown> | undefined;
  let orderHeaders: Record<string, string> | undefined;
  await page.route("**/api/v1/orders/preview", async route => {
    previewBody = route.request().postDataJSON();
    await route.fulfill({ json: { success: true, data: initialPreview } });
  });
  await page.route("**/api/v1/orders", async route => {
    orderBody = route.request().postDataJSON();
    orderHeaders = route.request().headers();
    await fulfillOrder(route);
  });
  await page.route("**/api/v1/orders/42", route => route.fulfill({ json: { success: true, data: createdOrder() } }));

  await previewCheckout(page);
  const summary = page.getByRole("complementary", { name: "Tóm tắt đơn hàng" });
  await expect(summary.getByText(/980\.000/).first()).toBeVisible();
  await expect(summary.getByText(/30\.000/).first()).toBeVisible();
  await expect(summary.getByText(/1\.010\.000/)).toBeVisible();
  await expect(summary.getByText("Thanh toán COD: người nhận thanh toán khi nhận hoa.")).toBeVisible();
  expect(previewBody).toEqual({ items: [{ productId: 1, quantity: 2 }], zoneId: 2 });

  await page.getByLabel("Lời nhắn trên thiệp (không bắt buộc)").fill("Chúc một ngày thật dịu dàng.");
  await page.getByRole("button", { name: "Đặt hàng · Thanh toán COD" }).click();
  await expect(page).toHaveURL("/orders/42/success");
  expect(orderBody).toMatchObject({
    items: [{ productId: 1, quantity: 2, expectedUnitPrice: 490000 }],
    zoneId: 2,
    expectedShippingFee: 30000,
    expectedTotal: 1010000,
    cardMessage: "Chúc một ngày thật dịu dàng.",
    paymentMethod: "COD",
  });
  expect(orderHeaders?.["x-csrf-token"]).toBe("checkout-test-csrf");
  expect(orderHeaders?.["idempotency-key"]).toBeTruthy();
  await expect(page.getByText("DH000042", { exact: true })).toBeVisible();
});

test("V2-05: browser validation blocks preview when the delivery address is missing", async ({ page }) => {
  await setCheckoutApi(page);
  let previews = 0;
  await page.route("**/api/v1/orders/preview", async route => {
    previews += 1;
    await route.fulfill({ json: { success: true, data: initialPreview } });
  });
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { name: "Thông tin giao hoa" })).toBeVisible();
  await page.getByLabel("Địa chỉ nhận hoa *").fill("");
  await page.getByRole("button", { name: "Cập nhật tạm tính" }).click();
  const addressIsValid = await page.getByLabel("Địa chỉ nhận hoa *").evaluate(element => (element as HTMLInputElement).checkValidity());
  expect(addressIsValid).toBe(false);
  expect(previews).toBe(0);
});

test("V2-05: a changed price needs explicit reconfirmation even if the total is unchanged", async ({ page }) => {
  await setCheckoutApi(page);
  let postCount = 0;
  const idempotencyKeys: string[] = [];
  let sentBodies: Record<string, unknown>[] = [];
  const changedPreview = {
    lines: [{ ...initialPreview.lines[0], unitPrice: 500000, lineTotal: 1000000 }],
    subtotal: 1000000,
    shippingFee: 10000,
    total: 1010000,
  };
  await page.route("**/api/v1/orders/preview", route => route.fulfill({ json: { success: true, data: initialPreview } }));
  await page.route("**/api/v1/orders", async route => {
    postCount += 1;
    idempotencyKeys.push(route.request().headers()["idempotency-key"] ?? "");
    sentBodies.push(route.request().postDataJSON());
    if (postCount === 1) {
      await route.fulfill({ status: 409, json: { success: false, error: {
        code: "PRICE_CHANGED",
        message: "Giá hoặc phí giao đã đổi.",
        current: changedPreview,
      } } });
      return;
    }
    await fulfillOrder(route);
  });
  await page.route("**/api/v1/orders/42", route => route.fulfill({ json: { success: true, data: createdOrder() } }));

  await previewCheckout(page);
  await page.getByRole("button", { name: "Đặt hàng · Thanh toán COD" }).click();
  await expect(page.getByRole("heading", { name: "Giá hoặc phí giao đã đổi" })).toBeVisible();
  await expect(page.getByText(/1\.010\.000.*1\.010\.000/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Đặt hàng · Thanh toán COD" })).toHaveCount(0);
  await page.getByRole("button", { name: "Chấp nhận giá và phí mới" }).click();
  await expect(page.getByText("Bạn đã xác nhận giá và phí giao mới.")).toBeVisible();
  await page.getByRole("button", { name: "Đặt hàng · Thanh toán COD" }).click();
  await expect(page).toHaveURL("/orders/42/success");

  expect(postCount).toBe(2);
  expect(idempotencyKeys[0]).not.toBe(idempotencyKeys[1]);
  expect(sentBodies[1]).toMatchObject({ items: [{ expectedUnitPrice: 500000 }], expectedShippingFee: 10000, expectedTotal: 1010000 });
});

test("V2-05: retry after an unclear network result reuses one idempotency key and payload", async ({ page }) => {
  await setCheckoutApi(page);
  let postCount = 0;
  const attempts: Array<{ key: string; body: unknown }> = [];
  await page.route("**/api/v1/orders/preview", route => route.fulfill({ json: { success: true, data: initialPreview } }));
  await page.route("**/api/v1/orders", async route => {
    postCount += 1;
    attempts.push({ key: route.request().headers()["idempotency-key"] ?? "", body: route.request().postDataJSON() });
    if (postCount === 1) return route.abort("failed");
    await fulfillOrder(route);
  });
  await page.route("**/api/v1/orders/42", route => route.fulfill({ json: { success: true, data: createdOrder() } }));

  await previewCheckout(page);
  await page.getByRole("button", { name: "Đặt hàng · Thanh toán COD" }).click();
  await expect(page.getByRole("alert")).toContainText("được giữ lại để thử lại");
  await expect(page.getByRole("button", { name: "Gửi lại lần đặt đơn trước" })).toBeEnabled();
  await page.getByRole("button", { name: "Gửi lại lần đặt đơn trước" }).click();
  await expect(page).toHaveURL("/orders/42/success");
  expect(postCount).toBe(2);
  expect(attempts[0].key).toBeTruthy();
  expect(attempts[1].key).toBe(attempts[0].key);
  expect(attempts[1].body).toEqual(attempts[0].body);
});

test("V2-05: success page is owner-only and refresh reads the order without another write", async ({ page }) => {
  await setCheckoutApi(page);
  let reads = 0;
  let writes = 0;
  await page.route("**/api/v1/orders/42", route => {
    reads += 1;
    return route.fulfill({ json: { success: true, data: createdOrder() } });
  });
  await page.route("**/api/v1/orders", route => {
    if (route.request().method() === "POST") writes += 1;
    return route.fulfill({ status: 405, json: { success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Không hỗ trợ." } } });
  });

  await page.goto("/orders/42/success");
  await expect(page.getByText("DH000042", { exact: true })).toBeVisible();
  await expect(page.getByText("Người nhận trả COD")).toBeVisible();
  await page.reload();
  await expect(page.getByText("DH000042", { exact: true })).toBeVisible();
  expect(reads).toBe(2);
  expect(writes).toBe(0);

  await page.unroute("**/api/v1/auth/me");
  await page.route("**/api/v1/auth/me", route => route.fulfill({ json: { success: true, data: { user: null, csrfToken: "csrf" } } }));
  let unauthorizedReads = 0;
  await page.unroute("**/api/v1/orders/42");
  await page.route("**/api/v1/orders/42", route => {
    unauthorizedReads += 1;
    return route.fulfill({ json: { success: true, data: createdOrder() } });
  });
  await page.goto("/orders/42/success");
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(unauthorizedReads).toBe(0);
});

test("V2-05: Buy Now places only its selection and preserves the signed-in user's cart", async ({ page }) => {
  const existingCart = [{ productId: 1, quantity: 3 }, { productId: 2, quantity: 2 }];
  await setCheckoutApi(page, { cart: existingCart, buyNow: { productId: 1, quantity: 1 } });
  const buyNowPreview = {
    lines: [{ productId: 1, code: "HH000001", name: "Bó hồng dịu dàng", quantity: 1, unitPrice: 490000, lineTotal: 490000 }],
    subtotal: 490000,
    shippingFee: 30000,
    total: 520000,
  };
  let previewBody: unknown;
  let orderBody: Record<string, unknown> | undefined;
  await page.route("**/api/v1/orders/preview", async route => {
    previewBody = route.request().postDataJSON();
    await route.fulfill({ json: { success: true, data: buyNowPreview } });
  });
  await page.route("**/api/v1/orders", async route => {
    orderBody = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { success: true, data: {
      ...createdOrder(), subtotal: 490000, total: 520000,
      lines: [{ productId: 1, code: "HH000001", name: "Bó hồng dịu dàng", unitPrice: 490000, quantity: 1, lineTotal: 490000 }],
    } } });
  });
  await page.route("**/api/v1/orders/42", route => route.fulfill({ json: { success: true, data: {
    ...createdOrder(), subtotal: 490000, total: 520000,
    lines: [{ productId: 1, code: "HH000001", name: "Bó hồng dịu dàng", unitPrice: 490000, quantity: 1, lineTotal: 490000 }],
  } } }));

  await previewCheckout(page);
  await expect(page.getByText("Đơn này chỉ gồm mẫu bạn vừa chọn mua ngay. Giỏ hàng của bạn được giữ riêng.")).toBeVisible();
  expect(previewBody).toEqual({ items: [{ productId: 1, quantity: 1 }], zoneId: 2 });
  await page.getByRole("button", { name: "Đặt hàng · Thanh toán COD" }).click();
  await expect(page).toHaveURL("/orders/42/success");
  expect(orderBody?.items).toEqual([{ productId: 1, quantity: 1, expectedUnitPrice: 490000 }]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("nha-hoa:cart:user:5") ?? "null"))).toEqual(existingCart);
});

test("V2-05: a different signed-in customer cannot see another customer's order success details", async ({ page }) => {
  await setCheckoutApi(page, { userId: 99 });
  let reads = 0;
  await page.route("**/api/v1/orders/42", async route => {
    reads += 1;
    await route.fulfill({ status: 404, json: { success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy đơn hàng." } } });
  });

  await page.goto("/orders/42/success");
  await expect(page.getByRole("alert")).toHaveText("Không tìm thấy đơn hàng của bạn.");
  await expect(page.getByText("DH000042", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Chúc một ngày thật dịu dàng.", { exact: true })).toHaveCount(0);
  expect(reads).toBe(1);
});

test("V2-05: checkout stays within small viewports and key controls receive keyboard focus", async ({ page }) => {
  await setCheckoutApi(page);
  await page.route("**/api/v1/orders/preview", route => route.fulfill({ json: { success: true, data: initialPreview } }));
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { name: "Thông tin giao hoa" })).toBeVisible();
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const address = page.getByLabel("Địa chỉ nhận hoa *");
  await address.focus();
  await expect(address).toBeFocused();
  expect(await address.evaluate(element => getComputedStyle(element).outlineStyle)).not.toBe("none");
});
