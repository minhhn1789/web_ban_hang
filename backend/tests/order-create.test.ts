import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { seedShippingZones } from "../src/shipping.js";
import { bootstrapAdmin } from "../prisma/bootstrap-admin.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const prefix = "nh19-order-";
const password = "hoa-tuoi-2026";

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("SESSION_SECRET", "nh19-order-secret-at-least-32-bytes");
  vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
  if (db) await seedShippingZones(db);
});

afterAll(async () => {
  if (db) {
    const users = await db.user.findMany({ where: { email: { startsWith: prefix } }, select: { id: true } });
    await db.order.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    const categories = await db.category.findMany({ where: { name: { startsWith: prefix } }, select: { id: true } });
    await db.product.deleteMany({ where: { categoryId: { in: categories.map(({ id }) => id) } } });
    await db.category.deleteMany({ where: { id: { in: categories.map(({ id }) => id) } } });
    await db.session.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    await db.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } });
    await db.$disconnect();
  }
  vi.unstubAllEnvs();
});

describeWithDatabase("đặt đơn COD NH-19 qua API", () => {
  async function customer() {
    const email = `${prefix}${randomUUID()}@example.test`;
    await db!.user.create({ data: { fullName: "Nguyễn An", email, phone: "0900000000", passwordHash: await argon2.hash(password), role: "CUSTOMER" } });
    const client = request.agent(app!);
    const csrf = (await client.get("/api/v1/auth/me").expect(200)).body.data.csrfToken as string;
    const login = await client.post("/api/v1/auth/login").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf).send({ email, password }).expect(200);
    return { client, csrf: login.body.data.csrfToken as string };
  }
  async function admin() {
    const email = `${prefix}admin-${randomUUID()}@example.test`;
    await bootstrapAdmin(db!, { email, password });
    const client = request.agent(app!);
    const csrf = await client.get("/api/v1/admin/auth/csrf").expect(200);
    const login = await client.post("/api/v1/admin/auth/login").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf.body.data.csrfToken).send({ email, password }).expect(200);
    return { client, csrf: login.body.data.csrfToken as string };
  }
  function appThatDropsFirstCreateResponse() {
    let drop = true;
    const wrapper = express();
    wrapper.use((req, res, next) => {
      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (drop && req.method === "POST" && req.path === "/api/v1/orders" && res.statusCode === 201) {
          drop = false;
          res.destroy();
          return res;
        }
        return originalJson(body);
      }) as typeof res.json;
      next();
    });
    wrapper.use(app!);
    return wrapper;
  }
  async function fixtures(stock: number[]) {
    const category = await db!.category.create({ data: { name: `${prefix}${randomUUID()}` } });
    const products = await Promise.all(stock.map((count, i) => db!.product.create({ data: { categoryId: category.id, name: `${prefix}Hoa${i}`, description: "Hoa", imageKey: `${randomUUID()}.webp`, price: 490000, stock: count } })));
    const zone = await db!.shippingZone.findUniqueOrThrow({ where: { code: "LC" } });
    return { products, zone };
  }
  function body(products: Array<{ id: number }>, zoneId: number, fee: number, quantities = [1]) {
    const items = products.map((product, i) => ({ productId: product.id, quantity: quantities[i] ?? 1, expectedUnitPrice: 490000 }));
    return { items, zoneId, expectedShippingFee: fee, expectedTotal: items.reduce((sum, item) => sum + item.quantity * 490000, fee), recipientName: "Nguyễn An", recipientPhone: "0900000000", address: "123 Đường Hoa Hà Nội", deliveryDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10), cardMessage: "", shopNote: "", paymentMethod: "COD" };
  }
  const submit = (client: ReturnType<typeof request.agent>, csrf: string, key: string, payload: object) => client.post("/api/v1/orders").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf).set("Idempotency-Key", key).send(payload);

  test("T09: ngày giao theo ngày cửa hàng ở hai biên và từ chối ngày ngoài phạm vi", async () => {
    const { products, zone } = await fixtures([5]);
    const { client, csrf } = await customer();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const day = (offset: number) => {
      const date = new Date(`${today}T00:00:00.000Z`);
      date.setUTCDate(date.getUTCDate() + offset);
      return date.toISOString().slice(0, 10);
    };
    for (const offset of [-1, 31]) {
      const rejected = await submit(client, csrf, randomUUID(), { ...body(products, zone.id, zone.fee), deliveryDate: day(offset) }).expect(422);
      expect(rejected.body.error.fields.deliveryDate).toBeDefined();
    }
    for (const offset of [0, 30]) {
      const created = await submit(client, csrf, randomUUID(), { ...body(products, zone.id, zone.fee), deliveryDate: day(offset) }).expect(201);
      expect(created.body.data.deliveryDate).toBe(day(offset));
    }
    expect((await db!.product.findUniqueOrThrow({ where: { id: products[0].id } })).stock).toBe(3);
  });

  test("T10: hai bó 490.000 và phí 30.000 lưu tổng 1.010.000, trừ tồn và giữ ảnh chụp giá", async () => {
    const { products, zone } = await fixtures([5]);
    const { client, csrf } = await customer();
    try {
      await db!.shippingZone.update({ where: { id: zone.id }, data: { fee: 30000 } });
      const payload = body(products, zone.id, 30000, [2]);
      const created = await submit(client, csrf, randomUUID(), payload).expect(201);
      expect(created.body.data).toMatchObject({ subtotal: 980000, shippingFee: 30000, total: 1010000, lines: [{ productId: products[0].id, unitPrice: 490000, quantity: 2, lineTotal: 980000 }] });
      expect((await db!.product.findUniqueOrThrow({ where: { id: products[0].id } })).stock).toBe(3);
      await db!.shippingZone.update({ where: { id: zone.id }, data: { fee: 50000 } });
      await db!.product.update({ where: { id: products[0].id }, data: { price: 620000 } });
      const detail = await client.get(`/api/v1/orders/${created.body.data.id}`).expect(200);
      expect(detail.body.data).toMatchObject({ subtotal: 980000, shippingFee: 30000, total: 1010000, lines: [{ unitPrice: 490000, quantity: 2, lineTotal: 980000 }] });
    } finally {
      await db!.shippingZone.update({ where: { id: zone.id }, data: { fee: zone.fee } });
    }
  });

  test("mất phản hồi sau commit: retry cùng khóa trả đơn cũ dù tồn đã hết", async () => {
    const { products, zone } = await fixtures([1]);
    const lostResponseClient = request.agent(appThatDropsFirstCreateResponse());
    const email = `${prefix}${randomUUID()}@example.test`;
    await db!.user.create({ data: { fullName: "Nguyễn An", email, phone: "0900000000", passwordHash: await argon2.hash(password), role: "CUSTOMER" } });
    const csrf = (await lostResponseClient.get("/api/v1/auth/me").expect(200)).body.data.csrfToken as string;
    const login = await lostResponseClient.post("/api/v1/auth/login").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf).send({ email, password }).expect(200);
    const client = lostResponseClient;
    const payload = body(products, zone.id, zone.fee);
    const key = randomUUID();
    await expect(submit(client, login.body.data.csrfToken as string, key, payload)).rejects.toThrow();
    const retry = await submit(client, login.body.data.csrfToken as string, key, payload).expect(200);
    expect(retry.body.data).toMatchObject({ code: expect.stringMatching(/^DH\d{6,}$/), total: 490000 + zone.fee, status: "PENDING", paymentMethod: "COD" });
    expect(retry.body.data.history).toHaveLength(1);
    expect((await db!.product.findUniqueOrThrow({ where: { id: products[0].id } })).stock).toBe(0);
    expect(await db!.order.count({ where: { items: { some: { productId: products[0].id } } } })).toBe(1);
  });

  test("đơn nhiều dòng rollback tồn dòng đầu khi dòng sau thiếu hàng", async () => {
    const { products, zone } = await fixtures([2, 0]); const a = await customer();
    const multi = body(products, zone.id, zone.fee);
    await submit(a.client, a.csrf, randomUUID(), multi).expect(409);
    expect((await db!.product.findUniqueOrThrow({ where: { id: products[0].id } })).stock).toBe(2);
    expect(await db!.order.count({ where: { items: { some: { productId: { in: products.map(({ id }) => id) } } } } })).toBe(0);
  });

  test("cạnh tranh bó cuối: chỉ một khách thành công", async () => {
    const { products, zone } = await fixtures([1]); const a = await customer(); const b = await customer();
    const single = body(products, zone.id, zone.fee);
    const race = await Promise.all([submit(a.client, a.csrf, randomUUID(), single), submit(b.client, b.csrf, randomUUID(), single)]);
    expect(race.filter((r) => r.status === 201)).toHaveLength(1);
  });

  test("same-key content conflict, PRICE_CHANGED and owner-only fetch", async () => {
    const { products, zone } = await fixtures([4]); const a = await customer(); const b = await customer(); const key = randomUUID();
    const payload = body(products, zone.id, zone.fee);
    const created = await submit(a.client, a.csrf, key, payload).expect(201);
    await submit(a.client, a.csrf, key, { ...payload, recipientName: "Người nhận khác" }).expect(409);
    const changed = await submit(a.client, a.csrf, randomUUID(), { ...payload, items: [{ ...payload.items[0], expectedUnitPrice: 1 }] }).expect(409);
    expect(changed.body.error.code).toBe("PRICE_CHANGED");
    await b.client.get(`/api/v1/orders/${created.body.data.id}`).expect(404);
  });

  test("lịch sử chỉ trả tóm tắt đơn của phiên khách, còn chi tiết không lộ lý do nội bộ", async () => {
    const { products, zone } = await fixtures([3]); const a = await customer(); const b = await customer();
    const payload = body(products, zone.id, zone.fee);
    const created = await submit(a.client, a.csrf, randomUUID(), payload).expect(201);
    const history = await a.client.get("/api/v1/orders?page=1").expect(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0]).toMatchObject({ id: created.body.data.id, code: created.body.data.code, status: "PENDING", deliveryDate: payload.deliveryDate, total: payload.expectedTotal });
    expect(history.body.data[0]).not.toHaveProperty("shopNote");
    expect(history.body.meta).toMatchObject({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
    await a.client.get("/api/v1/orders?page=2").expect(200).expect(({ body }) => {
      expect(body.data).toEqual([]);
      expect(body.meta).toMatchObject({ page: 2, totalPages: 1 });
    });
    await a.client.get("/api/v1/orders?page=0").expect(422);
    const detail = await a.client.get(`/api/v1/orders/${created.body.data.id}`).expect(200);
    expect(detail.body.data.history[0]).toMatchObject({ status: "PENDING" });
    expect(detail.body.data.history[0]).not.toHaveProperty("reason");
    expect(detail.body.data.history[0]).not.toHaveProperty("internalNote");
    await b.client.get(`/api/v1/orders/${created.body.data.id}`).expect(404);
  });

  test("chủ đơn hủy PENDING hoàn tồn và tăng version đúng một lần khi gửi đồng thời", async () => {
    const { products, zone } = await fixtures([3]); const owner = await customer(); const other = await customer();
    const created = await submit(owner.client, owner.csrf, randomUUID(), body(products, zone.id, zone.fee)).expect(201);
    const before = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    await other.client.post(`/api/v1/orders/${created.body.data.id}/cancel`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", other.csrf).send({}).expect(404);
    const cancellations = await Promise.all([
      owner.client.post(`/api/v1/orders/${created.body.data.id}/cancel`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", owner.csrf).send({ reason: "Tôi đổi ý." }),
      owner.client.post(`/api/v1/orders/${created.body.data.id}/cancel`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", owner.csrf).send({}),
    ]);
    expect(cancellations.map(response => response.status).sort()).toEqual([200, 409]);
    const after = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    expect(after.stock).toBe(before.stock + 1);
    expect(after.version).toBe(before.version + 1);
    expect(await db!.orderStatusHistory.count({ where: { orderId: created.body.data.id, toStatus: "CANCELLED" } })).toBe(1);
    expect(cancellations.find(response => response.status === 200)?.body.data.history.at(-1)).toMatchObject({ status: "CANCELLED" });
  });

  test("khách hủy đồng thời admin xác nhận thì chỉ một thao tác thắng", async () => {
    const { products, zone } = await fixtures([3]); const owner = await customer(); const staff = await admin();
    const created = await submit(owner.client, owner.csrf, randomUUID(), body(products, zone.id, zone.fee)).expect(201);
    const before = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    const race = await Promise.all([
      owner.client.post(`/api/v1/orders/${created.body.data.id}/cancel`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", owner.csrf).send({ reason: "Tôi đổi ý." }),
      staff.client.patch(`/api/v1/admin/orders/${created.body.data.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", staff.csrf).send({ expectedStatus: "PENDING", status: "PROCESSING" }),
    ]);
    expect(race.map(response => response.status).sort()).toEqual([200, 409]);
    const order = await db!.order.findUniqueOrThrow({ where: { id: created.body.data.id } });
    const after = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    expect(["CANCELLED", "PROCESSING"]).toContain(order.status);
    expect(after.stock).toBe(before.stock + (order.status === "CANCELLED" ? 1 : 0));
    expect(after.version).toBe(before.version + (order.status === "CANCELLED" ? 1 : 0));
    expect(await db!.orderStatusHistory.count({ where: { orderId: order.id, toStatus: { in: ["CANCELLED", "PROCESSING"] } } })).toBe(1);
  });

  test("admin phải ghi lý do hủy và không thể hủy đơn đã chuyển sang giao", async () => {
    const { products, zone } = await fixtures([4]); const owner = await customer(); const staff = await admin();
    const adminCancelled = await submit(owner.client, owner.csrf, randomUUID(), body(products, zone.id, zone.fee)).expect(201);
    const beforeCancel = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    await staff.client.patch(`/api/v1/admin/orders/${adminCancelled.body.data.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", staff.csrf).send({ expectedStatus: "PENDING", status: "CANCELLED" }).expect(422);
    const cancelled = await staff.client.patch(`/api/v1/admin/orders/${adminCancelled.body.data.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", staff.csrf).send({ expectedStatus: "PENDING", status: "CANCELLED", reason: "Khách yêu cầu hủy." }).expect(200);
    expect(cancelled.body.data.history.at(-1)).toMatchObject({ status: "CANCELLED", reason: "Khách yêu cầu hủy.", restocked: true });
    expect((await db!.product.findUniqueOrThrow({ where: { id: products[0].id } })).stock).toBe(beforeCancel.stock + 1);

    const processingOrder = await submit(owner.client, owner.csrf, randomUUID(), body(products, zone.id, zone.fee)).expect(201);
    await staff.client.patch(`/api/v1/admin/orders/${processingOrder.body.data.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", staff.csrf).send({ expectedStatus: "PENDING", status: "PROCESSING" }).expect(200);
    const beforeProcessingCancel = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    const processingCancelled = await staff.client.patch(`/api/v1/admin/orders/${processingOrder.body.data.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", staff.csrf).send({ expectedStatus: "PROCESSING", status: "CANCELLED", reason: "Cửa hàng không thể chuẩn bị mẫu." }).expect(200);
    expect(processingCancelled.body.data.history.at(-1)).toMatchObject({ status: "CANCELLED", reason: "Cửa hàng không thể chuẩn bị mẫu.", restocked: true });
    expect((await db!.product.findUniqueOrThrow({ where: { id: products[0].id } })).stock).toBe(beforeProcessingCancel.stock + 1);

    const inDelivery = await submit(owner.client, owner.csrf, randomUUID(), body(products, zone.id, zone.fee)).expect(201);
    await staff.client.patch(`/api/v1/admin/orders/${inDelivery.body.data.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", staff.csrf).send({ expectedStatus: "PENDING", status: "PROCESSING" }).expect(200);
    await staff.client.patch(`/api/v1/admin/orders/${inDelivery.body.data.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", staff.csrf).send({ expectedStatus: "PROCESSING", status: "SHIPPING" }).expect(200);
    const beforeRejectedCancel = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    await owner.client.post(`/api/v1/orders/${inDelivery.body.data.id}/cancel`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", owner.csrf).send({}).expect(409);
    expect((await db!.product.findUniqueOrThrow({ where: { id: products[0].id } })).stock).toBe(beforeRejectedCancel.stock);
  });

  test("chỉ hoàn thành đơn khi xác nhận đã thu đủ COD và chỉ ghi thanh toán một lần", async () => {
    const { products, zone } = await fixtures([2]); const owner = await customer(); const staff = await admin();
    const created = await submit(owner.client, owner.csrf, randomUUID(), body(products, zone.id, zone.fee)).expect(201);
    const endpoint = `/api/v1/admin/orders/${created.body.data.id}/status`;
    const headers = { Origin: "http://localhost:5173", "X-CSRF-Token": staff.csrf };
    await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "PENDING", status: "PROCESSING" }).expect(200);
    await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "PROCESSING", status: "SHIPPING" }).expect(200);

    await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "SHIPPING", status: "COMPLETED" }).expect(422);
    await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "SHIPPING", status: "COMPLETED", paidConfirmed: false }).expect(422);
    const unconfirmed = await db!.order.findUniqueOrThrow({ where: { id: created.body.data.id } });
    expect(unconfirmed.status).toBe("SHIPPING");
    expect(unconfirmed.paidAt).toBeNull();
    expect(await db!.orderStatusHistory.count({ where: { orderId: unconfirmed.id, toStatus: "COMPLETED" } })).toBe(0);
    const unconfirmedDetail = await staff.client.get(`/api/v1/admin/orders/${unconfirmed.id}`).expect(200);
    expect(unconfirmedDetail.body.data.paidAt).toBeNull();
    expect(unconfirmedDetail.body.data.history.some((event: { status: string }) => event.status === "COMPLETED")).toBe(false);

    const completed = await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "SHIPPING", status: "COMPLETED", paidConfirmed: true }).expect(200);
    expect(completed.body.data.status).toBe("COMPLETED");
    expect(completed.body.data.total).toBe(490000 + zone.fee);
    expect(completed.body.data.paidAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(completed.body.data.history.at(-1)).toMatchObject({ status: "COMPLETED", fromStatus: "SHIPPING" });
    const paid = await db!.order.findUniqueOrThrow({ where: { id: created.body.data.id } });
    expect(paid.paidAt).toBeInstanceOf(Date);
    const completionHistory = await db!.orderStatusHistory.findMany({ where: { orderId: paid.id, toStatus: "COMPLETED" } });
    expect(completionHistory).toHaveLength(1);
    expect(completionHistory[0]).toMatchObject({ actorId: expect.any(Number), fromStatus: "SHIPPING" });
    expect(completionHistory[0].actorId).toBeGreaterThan(0);
    await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "SHIPPING", status: "COMPLETED", paidConfirmed: true }).expect(409);
    expect(await db!.orderStatusHistory.count({ where: { orderId: paid.id, toStatus: "COMPLETED" } })).toBe(1);
  });

  test("đóng đơn giao thất bại yêu cầu lý do và lựa chọn hoàn tồn rõ ràng", async () => {
    const { products, zone } = await fixtures([5, 4]); const owner = await customer(); const staff = await admin();
    const endpoint = (id: number) => `/api/v1/admin/orders/${id}/status`;
    const headers = { Origin: "http://localhost:5173", "X-CSRF-Token": staff.csrf };
    async function failedOrder(productIndexes: number[], quantities: number[]) {
      const orderProducts = productIndexes.map(index => products[index]);
      const created = await submit(owner.client, owner.csrf, randomUUID(), body(orderProducts, zone.id, zone.fee, quantities)).expect(201);
      await staff.client.patch(endpoint(created.body.data.id)).set(headers).send({ expectedStatus: "PENDING", status: "PROCESSING" }).expect(200);
      await staff.client.patch(endpoint(created.body.data.id)).set(headers).send({ expectedStatus: "PROCESSING", status: "SHIPPING" }).expect(200);
      await staff.client.patch(endpoint(created.body.data.id)).set(headers).send({ expectedStatus: "SHIPPING", status: "DELIVERY_FAILED", reason: "Không liên lạc được." }).expect(200);
      return created.body.data.id as number;
    }
    const restockedId = await failedOrder([0, 1], [2, 1]);
    const keptId = await failedOrder([1], [2]);
    const revenueBefore = (await staff.client.get("/api/v1/admin/dashboard").expect(200)).body.data.revenue;
    const beforeRestock = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    const beforeKept = await db!.product.findUniqueOrThrow({ where: { id: products[1].id } });
    const initialRestockedOrder = await db!.order.findUniqueOrThrow({ where: { id: restockedId } });
    const initialKeptOrder = await db!.order.findUniqueOrThrow({ where: { id: keptId } });

    await staff.client.patch(endpoint(restockedId)).set(headers).send({ expectedStatus: "DELIVERY_FAILED", status: "CLOSED_FAILED", restock: true }).expect(422);
    await staff.client.patch(endpoint(restockedId)).set(headers).send({ expectedStatus: "DELIVERY_FAILED", status: "CLOSED_FAILED", reason: "Ngừng giao." }).expect(422);
    const restocked = await staff.client.patch(endpoint(restockedId)).set(headers).send({ expectedStatus: "DELIVERY_FAILED", status: "CLOSED_FAILED", reason: "Ngừng giao.", restock: true }).expect(200);
    const kept = await staff.client.patch(endpoint(keptId)).set(headers).send({ expectedStatus: "DELIVERY_FAILED", status: "CLOSED_FAILED", reason: "Khách không nhận.", restock: false }).expect(200);

    expect(restocked.body.data).toMatchObject({ status: "CLOSED_FAILED", paidAt: null, history: expect.arrayContaining([expect.objectContaining({ status: "CLOSED_FAILED", reason: "Ngừng giao.", restocked: true })]) });
    expect(kept.body.data).toMatchObject({ status: "CLOSED_FAILED", paidAt: null, history: expect.arrayContaining([expect.objectContaining({ status: "CLOSED_FAILED", restocked: false })]) });
    const afterRestock = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    const afterKept = await db!.product.findUniqueOrThrow({ where: { id: products[1].id } });
    expect(afterRestock.stock).toBe(beforeRestock.stock + 2);
    expect(afterRestock.version).toBe(beforeRestock.version + 1);
    expect(afterKept.stock).toBe(beforeKept.stock + 1);
    expect(afterKept.version).toBe(beforeKept.version + 1);
    const [closedRestockedOrder, closedKeptOrder] = await Promise.all([
      db!.order.findUniqueOrThrow({ where: { id: restockedId } }), db!.order.findUniqueOrThrow({ where: { id: keptId } }),
    ]);
    expect(closedRestockedOrder).toMatchObject({ status: "CLOSED_FAILED", paidAt: initialRestockedOrder.paidAt, subtotal: initialRestockedOrder.subtotal });
    expect(closedKeptOrder).toMatchObject({ status: "CLOSED_FAILED", paidAt: initialKeptOrder.paidAt, subtotal: initialKeptOrder.subtotal });
    expect((await staff.client.get("/api/v1/admin/dashboard").expect(200)).body.data.revenue).toBe(revenueBefore);
  });

  test("đóng giao thất bại đồng thời chỉ ghi nhận và hoàn tồn một lần", async () => {
    const { products, zone } = await fixtures([4]); const owner = await customer(); const staff = await admin();
    const created = await submit(owner.client, owner.csrf, randomUUID(), body(products, zone.id, zone.fee, [2])).expect(201);
    const endpoint = `/api/v1/admin/orders/${created.body.data.id}/status`;
    const headers = { Origin: "http://localhost:5173", "X-CSRF-Token": staff.csrf };
    await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "PENDING", status: "PROCESSING" }).expect(200);
    await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "PROCESSING", status: "SHIPPING" }).expect(200);
    await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "SHIPPING", status: "DELIVERY_FAILED", reason: "Không liên lạc được." }).expect(200);
    const before = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    const closes = await Promise.all([
      staff.client.patch(endpoint).set(headers).send({ expectedStatus: "DELIVERY_FAILED", status: "CLOSED_FAILED", reason: "Ngừng giao.", restock: true }),
      staff.client.patch(endpoint).set(headers).send({ expectedStatus: "DELIVERY_FAILED", status: "CLOSED_FAILED", reason: "Ngừng giao.", restock: true }),
    ]);
    expect(closes.map(response => response.status).sort()).toEqual([200, 409]);
    const after = await db!.product.findUniqueOrThrow({ where: { id: products[0].id } });
    expect(after.stock).toBe(before.stock + 2);
    expect(after.version).toBe(before.version + 1);
    expect(await db!.orderStatusHistory.count({ where: { orderId: created.body.data.id, toStatus: "CLOSED_FAILED" } })).toBe(1);
    await staff.client.patch(endpoint).set(headers).send({ expectedStatus: "DELIVERY_FAILED", status: "CLOSED_FAILED", reason: "Gửi lại.", restock: true }).expect(409);
    expect((await db!.product.findUniqueOrThrow({ where: { id: products[0].id } })).stock).toBe(after.stock);
  });

  test("từ chối cùng sản phẩm có giá preview không nhất quán", async () => {
    const { products, zone } = await fixtures([4]); const { client, csrf } = await customer();
    const payload = body(products, zone.id, zone.fee);
    payload.items = [payload.items[0], { ...payload.items[0], expectedUnitPrice: 1 }];
    payload.expectedTotal = 3 * 490000 + zone.fee;
    const response = await submit(client, csrf, randomUUID(), payload).expect(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(await db!.order.count({ where: { items: { some: { productId: products[0].id } } } })).toBe(0);
  });

  test("hai lần gửi đồng thời cùng khóa trả cùng một đơn", async () => {
    const { products, zone } = await fixtures([1]); const { client, csrf } = await customer();
    const payload = body(products, zone.id, zone.fee); const key = randomUUID();
    const race = await Promise.all([submit(client, csrf, key, payload), submit(client, csrf, key, payload)]);
    expect(race.map((response) => response.status).sort()).toEqual([200, 201]);
    expect(race[0].body.data.id).toBe(race[1].body.data.id);
    expect((await db!.product.findUniqueOrThrow({ where: { id: products[0].id } })).stock).toBe(0);
  });

  test("giá hoa và phí giao đổi bù nhau vẫn cần giá mới và khóa mới", async () => {
    const { products, zone } = await fixtures([2]);
    const { client, csrf } = await customer();
    const originalPrice = products[0].price;
    const payload = body(products, zone.id, zone.fee);
    payload.items[0].expectedUnitPrice = originalPrice - 10000;
    payload.expectedShippingFee = zone.fee + 10000;
    const key = randomUUID();

    const changed = await submit(client, csrf, key, payload).expect(409);
    expect(changed.body.error).toMatchObject({ code: "PRICE_CHANGED", current: { subtotal: originalPrice, shippingFee: zone.fee, total: originalPrice + zone.fee } });
    expect(changed.body.error.current.total).toBe(payload.expectedTotal);
    expect(await db!.order.count({ where: { items: { some: { productId: products[0].id } } } })).toBe(0);

    const reconfirmed = { ...payload, items: [{ ...payload.items[0], expectedUnitPrice: originalPrice }], expectedShippingFee: zone.fee };
    const created = await submit(client, csrf, randomUUID(), reconfirmed).expect(201);
    expect(created.body.data).toMatchObject({ subtotal: originalPrice, shippingFee: zone.fee, total: originalPrice + zone.fee });
  });
});
