import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { bootstrapAdmin } from "../prisma/bootstrap-admin.js";
import { seedShippingZones } from "../src/shipping.js";
import { orderCodeForId } from "../src/modules/order-format.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const prefix = "nh23-admin-orders-";
const password = "hoa-tuoi-2026";

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("SESSION_SECRET", "nh23-admin-orders-secret-at-least-32"); vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
  if (db) await seedShippingZones(db);
});
afterAll(async () => {
  if (db) {
    const users = await db.user.findMany({ where: { email: { startsWith: prefix } }, select: { id: true } });
    await db.order.deleteMany({ where: { userId: { in: users.map(user => user.id) } } });
    await db.product.deleteMany({ where: { name: { startsWith: prefix } } });
    await db.category.deleteMany({ where: { name: { startsWith: prefix } } });
    await db.session.deleteMany({ where: { userId: { in: users.map(user => user.id) } } });
    await db.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } });
    await db.$disconnect();
  }
  vi.unstubAllEnvs();
});

describeWithDatabase("tra cứu đơn quản trị NH-23", () => {
  async function admin() {
    const email = `${prefix}${randomUUID()}@example.test`;
    await bootstrapAdmin(db!, { email, password });
    const client = request.agent(app!); const csrf = await client.get("/api/v1/admin/auth/csrf").expect(200);
    expect(csrf.headers["set-cookie"]?.[0]).toContain("Path=/api/v1/admin");
    const login = await client.post("/api/v1/admin/auth/login").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf.body.data.csrfToken).send({ email, password }).expect(200);
    return { client, csrfToken: login.body.data.csrfToken as string };
  }
  test("lọc trước phân trang, chi tiết trả lịch sử và khách bị từ chối", async () => {
    const email = `${prefix}${randomUUID()}@example.test`;
    const customer = await db!.user.create({ data: { fullName: "Nguyễn Khách Tìm", email, phone: "0900000000", passwordHash: await argon2.hash(password), role: "CUSTOMER" } });
    const zone = await db!.shippingZone.findUniqueOrThrow({ where: { code: "LC" } });
    const day = new Date("2026-12-20T00:00:00.000Z");
    const order = await db!.order.create({ data: { userId: customer.id, zoneId: zone.id, zoneCode: zone.code, buyerName: customer.fullName, buyerPhone: customer.phone!, recipientName: "Trần Người Nhận", recipientPhone: "0911111111", address: "123 Đường Hoa", deliveryDate: day, cardMessage: "Chúc mừng", shopNote: "Gói cẩn thận", paymentMethod: "COD", subtotal: 490000, shippingFee: zone.fee, total: 490000 + zone.fee, idempotencyKey: randomUUID(), requestHash: "a".repeat(64), history: { create: { actorId: customer.id, toStatus: "PENDING", internalNote: "Chỉ admin xem" } } } });
    await db!.order.createMany({ data: Array.from({ length: 10 }, (_, index) => ({ userId: customer.id, zoneId: zone.id, zoneCode: zone.code, buyerName: "Khác", buyerPhone: "0922222222", recipientName: "Người nhận", recipientPhone: "0933333333", address: "456 Đường Hoa", deliveryDate: day, paymentMethod: "COD", subtotal: 100000, shippingFee: zone.fee, total: 100000 + zone.fee, idempotencyKey: randomUUID(), requestHash: `${index}`.padEnd(64, "b") })) });
    const { client, csrfToken } = await admin();
    const orderCode = orderCodeForId(order.id);
    const filtered = await client.get(`/api/v1/admin/orders?q=${encodeURIComponent(orderCode)}&status=PENDING&deliveryDate=2026-12-20&page=1`).expect(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0]).toMatchObject({ buyerName: customer.fullName, recipientName: "Trần Người Nhận", code: orderCode });
    const detail = await client.get(`/api/v1/admin/orders/${order.id}`).expect(200);
    expect(detail.body.data).toMatchObject({ address: "123 Đường Hoa", cardMessage: "Chúc mừng", shippingFee: zone.fee, total: 490000 + zone.fee });
    expect(detail.body.data.history[0]).toMatchObject({ internalNote: "Chỉ admin xem", actor: { fullName: customer.fullName, role: "CUSTOMER" } });
    const secondPage = await client.get("/api/v1/admin/orders?page=2").expect(200);
    expect(secondPage.body.data).toHaveLength(1);
    expect(secondPage.body.meta).toMatchObject({ page: 2, pageSize: 10, total: 11, totalPages: 2 });
    const customerClient = request.agent(app!); const csrf = (await customerClient.get("/api/v1/auth/me").expect(200)).body.data.csrfToken as string;
    await customerClient.post("/api/v1/auth/login").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf).send({ email, password }).expect(200);
    await customerClient.get("/api/v1/admin/orders").expect(403);
    await customerClient.patch(`/api/v1/admin/orders/${order.id}/status`).send({ expectedStatus: "PENDING", status: "PROCESSING" }).expect(403);

    await client.patch(`/api/v1/admin/orders/${order.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PENDING", status: "SHIPPING" }).expect(409);
    const secondAdmin = await admin();
    const transitions = await Promise.all([
      client.patch(`/api/v1/admin/orders/${order.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PENDING", status: "PROCESSING" }),
      secondAdmin.client.patch(`/api/v1/admin/orders/${order.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", secondAdmin.csrfToken).send({ expectedStatus: "PENDING", status: "PROCESSING" }),
    ]);
    expect(transitions.map((response) => response.status).sort()).toEqual([200, 409]);
    const toShipping = await client.patch(`/api/v1/admin/orders/${order.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PROCESSING", status: "SHIPPING", internalNote: "Bàn giao đơn cho nhân viên giao." }).expect(200);
    expect(toShipping.body.data.status).toBe("SHIPPING");
    expect(toShipping.body.data.history.map((event: { status: string }) => event.status)).toEqual(["PENDING", "PROCESSING", "SHIPPING"]);
    expect(toShipping.body.data.history[2]).toMatchObject({ actor: { role: "ADMIN" }, internalNote: "Bàn giao đơn cho nhân viên giao." });
  });

  test("giao thất bại cần lý do, giao lại hai lần giữ lịch sử mà không đổi tồn hoặc thu COD", async () => {
    const email = `${prefix}${randomUUID()}@example.test`;
    const customer = await db!.user.create({ data: { fullName: "Khách Giao Thất Bại", email, phone: "0900000000", passwordHash: await argon2.hash(password), role: "CUSTOMER" } });
    const zone = await db!.shippingZone.findUniqueOrThrow({ where: { code: "LC" } });
    const category = await db!.category.create({ data: { name: `${prefix}${randomUUID()}` } });
    const product = await db!.product.create({ data: { categoryId: category.id, name: `${prefix}Hoa`, description: "Hoa", imageKey: `${randomUUID()}.webp`, price: 490000, stock: 7 } });
    const order = await db!.order.create({ data: {
      userId: customer.id, zoneId: zone.id, zoneCode: zone.code, buyerName: customer.fullName, buyerPhone: customer.phone!, recipientName: "Người nhận", recipientPhone: "0911111111", address: "123 Đường Hoa", deliveryDate: new Date("2026-12-22T00:00:00.000Z"), paymentMethod: "COD", subtotal: 490000, shippingFee: zone.fee, total: 490000 + zone.fee, idempotencyKey: randomUUID(), requestHash: "d".repeat(64), status: "SHIPPING",
      items: { create: { productId: product.id, productCode: "SP000001", productName: product.name, unitPrice: 490000, quantity: 1, lineTotal: 490000 } },
      history: { create: { actorId: customer.id, fromStatus: "PROCESSING", toStatus: "SHIPPING" } },
    } });
    const { client, csrfToken } = await admin();
    const endpoint = `/api/v1/admin/orders/${order.id}/status`;
    const patchStatus = (expectedStatus: string, status: string, reason?: string) => client.patch(endpoint).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus, status, reason, internalNote: "Ghi chú admin riêng." });
    const before = await db!.product.findUniqueOrThrow({ where: { id: product.id } });
    await patchStatus("SHIPPING", "DELIVERY_FAILED").expect(422).expect(({ body }) => expect(body.error.message).toContain("lý do giao thất bại"));
    const failedOnce = await patchStatus("SHIPPING", "DELIVERY_FAILED", "Không liên lạc được người nhận.").expect(200);
    await patchStatus("DELIVERY_FAILED", "SHIPPING").expect(200);
    const failedTwice = await patchStatus("SHIPPING", "DELIVERY_FAILED", "Người nhận chưa có mặt.").expect(200);
    await patchStatus("DELIVERY_FAILED", "SHIPPING").expect(200);
    const failedThirdTime = await patchStatus("SHIPPING", "DELIVERY_FAILED", "Không có người nhận tại địa chỉ.").expect(200);
    await patchStatus("DELIVERY_FAILED", "SHIPPING").expect(409).expect(({ body }) => expect(body.error.code).toBe("INVALID_TRANSITION"));
    expect(failedOnce.body.data.status).toBe("DELIVERY_FAILED");
    expect(failedTwice.body.data.status).toBe("DELIVERY_FAILED");
    expect(failedThirdTime.body.data.status).toBe("DELIVERY_FAILED");
    expect(failedThirdTime.body.data.history.map((event: { status: string }) => event.status)).toEqual(["SHIPPING", "DELIVERY_FAILED", "SHIPPING", "DELIVERY_FAILED", "SHIPPING", "DELIVERY_FAILED"]);
    expect(failedThirdTime.body.data.history.slice(1).map((event: { reason: string | null }) => event.reason)).toEqual(["Không liên lạc được người nhận.", null, "Người nhận chưa có mặt.", null, "Không có người nhận tại địa chỉ."]);
    const persisted = await db!.order.findUniqueOrThrow({ where: { id: order.id } });
    const after = await db!.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(persisted).toMatchObject({ status: "DELIVERY_FAILED", paidAt: null });
    expect(after).toMatchObject({ stock: before.stock, version: before.version });

    const customerClient = request.agent(app!);
    const csrf = (await customerClient.get("/api/v1/auth/me").expect(200)).body.data.csrfToken as string;
    await customerClient.post("/api/v1/auth/login").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf).send({ email, password }).expect(200);
    const customerDetail = await customerClient.get(`/api/v1/orders/${order.id}`).expect(200);
    expect(customerDetail.body.data.history.map((event: { status: string }) => event.status)).toEqual(["SHIPPING", "DELIVERY_FAILED", "SHIPPING", "DELIVERY_FAILED", "SHIPPING", "DELIVERY_FAILED"]);
    expect(customerDetail.body.data.history.every((event: object) => !("reason" in event) && !("internalNote" in event))).toBe(true);
    await db!.order.delete({ where: { id: order.id } });
    await db!.product.delete({ where: { id: product.id } });
    await db!.category.delete({ where: { id: category.id } });
  });

  test("admin sửa người nhận trong cùng vùng khi đơn còn PENDING", async () => {
    const email = `${prefix}${randomUUID()}@example.test`;
    const customer = await db!.user.create({ data: { fullName: "Khách Sửa Nhận", email, phone: "0900000000", passwordHash: await argon2.hash(password), role: "CUSTOMER" } });
    const zone = await db!.shippingZone.findUniqueOrThrow({ where: { code: "LC" } });
    const order = await db!.order.create({ data: { userId: customer.id, zoneId: zone.id, zoneCode: zone.code, buyerName: customer.fullName, buyerPhone: customer.phone!, recipientName: "Người nhận cũ", recipientPhone: "0911111111", address: "Địa chỉ ban đầu", deliveryDate: new Date("2026-12-20T00:00:00Z"), paymentMethod: "COD", subtotal: 490000, shippingFee: zone.fee, total: 490000 + zone.fee, idempotencyKey: randomUUID(), requestHash: "c".repeat(64) } });
    const { client, csrfToken } = await admin();
    const updated = await client.patch(`/api/v1/admin/orders/${order.id}/recipient`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PENDING", recipientName: "Người nhận mới", recipientPhone: "0987654321", address: "Địa chỉ mới" }).expect(200);
    expect(updated.body.data).toMatchObject({ recipientName: "Người nhận mới", recipientPhone: "0987654321", address: "Địa chỉ mới", zoneCode: "LC" });
    expect(await db!.user.findUniqueOrThrow({ where: { id: customer.id } })).toMatchObject({ fullName: customer.fullName, phone: customer.phone });
    await client.patch(`/api/v1/admin/orders/${order.id}/recipient`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PENDING", recipientName: "Người nhận mới", recipientPhone: "0987654321", address: "Địa chỉ mới", zoneId: 999, productId: 42, price: 1 }).expect(422);
    await client.patch(`/api/v1/admin/orders/${order.id}/recipient`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PROCESSING", recipientName: "Sai trạng thái", recipientPhone: "0987654321", address: "Địa chỉ đã đổi" }).expect(409);
    await client.patch(`/api/v1/admin/orders/${order.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PENDING", status: "PROCESSING" }).expect(200);
    await client.patch(`/api/v1/admin/orders/${order.id}/recipient`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PENDING", recipientName: "Form đã cũ", recipientPhone: "0987654321", address: "Địa chỉ từ form cũ" }).expect(409);
    const processingUpdate = await client.patch(`/api/v1/admin/orders/${order.id}/recipient`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PROCESSING", recipientName: "Người nhận đã xử lý", recipientPhone: "0987654321", address: "Địa chỉ đã xử lý" }).expect(200);
    expect(processingUpdate.body.data).toMatchObject({ recipientName: "Người nhận đã xử lý", recipientPhone: "0987654321", address: "Địa chỉ đã xử lý", zoneCode: "LC" });
    await client.patch(`/api/v1/admin/orders/${order.id}/status`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PROCESSING", status: "SHIPPING" }).expect(200);
    await client.patch(`/api/v1/admin/orders/${order.id}/recipient`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ expectedStatus: "PROCESSING", recipientName: "Không sửa sau giao", recipientPhone: "0987654321", address: "Địa chỉ không đổi" }).expect(409);
  });
});
