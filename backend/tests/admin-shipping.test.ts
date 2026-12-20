import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { bootstrapAdmin } from "../prisma/bootstrap-admin.js";
import { seedShippingZones } from "../src/shipping.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
let app: ReturnType<typeof createApp> | undefined;
const prefix = "nh30-admin-shipping-";
const password = "hoa-tuoi-2026";

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("SESSION_SECRET", "nh30-admin-shipping-secret-at-least-32"); vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
  if (db) { await seedShippingZones(db); app = createApp(db); }
});
afterAll(async () => {
  if (db) {
    const users = await db.user.findMany({ where: { email: { startsWith: prefix } }, select: { id: true } });
    await db.order.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    await db.session.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    await db.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } });
    await db.$disconnect();
  }
  vi.unstubAllEnvs();
});

describeWithDatabase("điều chỉnh phí giao NH-30", () => {
  async function admin() {
    const email = `${prefix}${randomUUID()}@example.test`;
    await bootstrapAdmin(db!, { email, password });
    const client = request.agent(app!);
    const csrf = await client.get("/api/v1/admin/auth/csrf").expect(200);
    const login = await client.post("/api/v1/admin/auth/login").set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrf.body.data.csrfToken).send({ email, password }).expect(200);
    return { client, csrfToken: login.body.data.csrfToken as string };
  }

  test("admin đọc và cập nhật riêng phí; số 0 hợp lệ, PATCH giữ phí qua lần seed sau", async () => {
    const { client, csrfToken } = await admin();
    const before = await client.get("/api/v1/admin/shipping-zones").expect(200);
    expect(before.body.data.map(({ code, fee }: { code: string; fee: number }) => code)).toEqual(["FL", "LC", "TL"]);
    const lc = before.body.data.find(({ code }: { code: string }) => code === "LC");
    const updated = await client.patch(`/api/v1/admin/shipping-zones/${lc.id}`).set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrfToken).send({ fee: 30000 }).expect(200);
    expect(updated.body.data).toEqual({ id: lc.id, code: "LC", fee: 30000 });
    expect((await client.get("/api/v1/shipping-zones").expect(200)).body.data.find(({ code }: { code: string }) => code === "LC").fee).toBe(30000);
    await client.patch(`/api/v1/admin/shipping-zones/${lc.id}`).set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrfToken).send({ fee: 0 }).expect(200);
    await seedShippingZones(db!);
    const persisted = await client.get("/api/v1/admin/shipping-zones").expect(200);
    expect(persisted.body.data.find(({ code }: { code: string }) => code === "LC").fee).toBe(0);
    expect(persisted.body.data.find(({ code }: { code: string }) => code === "FL").fee).toBe(before.body.data.find(({ code }: { code: string }) => code === "FL").fee);
    await db!.shippingZone.update({ where: { id: lc.id }, data: { fee: lc.fee } });
  });

  test("PATCH từ chối phí âm, phí lẻ và trường không phải fee", async () => {
    const { client, csrfToken } = await admin();
    const zones = await client.get("/api/v1/admin/shipping-zones").expect(200);
    const lc = zones.body.data.find(({ code }: { code: string }) => code === "LC");
    for (const body of [{ fee: -1 }, { fee: 1.5 }, { fee: 100, code: "FL" }, { name: "Vùng mới", fee: 1 }]) {
      const response = await client.patch(`/api/v1/admin/shipping-zones/${lc.id}`).set("Origin", "http://localhost:5173")
        .set("X-CSRF-Token", csrfToken).send(body).expect(422);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
      expect(response.body.error.message).toContain("thông tin");
    }
    expect((await client.get("/api/v1/admin/shipping-zones").expect(200)).body.data.find(({ code }: { code: string }) => code === "LC").fee).toBe(lc.fee);
  });

  test("đổi phí không sửa phí đã chốt trên đơn cũ", async () => {
    const email = `${prefix}${randomUUID()}@example.test`;
    const user = await db!.user.create({ data: { fullName: "Khách NH-30", email, passwordHash: "test", role: "CUSTOMER", phone: "0900000000" } });
    const zone = await db!.shippingZone.findUniqueOrThrow({ where: { code: "TL" } });
    const originalFee = 25000;
    const order = await db!.order.create({ data: {
      userId: user.id, zoneId: zone.id, zoneCode: zone.code, buyerName: user.fullName, buyerPhone: user.phone!,
      recipientName: "Người nhận", recipientPhone: "0911111111", address: "Địa chỉ thử nghiệm", deliveryDate: new Date("2026-12-22T00:00:00.000Z"),
      paymentMethod: "COD", subtotal: 100000, shippingFee: originalFee, total: 100000 + originalFee,
      idempotencyKey: randomUUID(), requestHash: "e".repeat(64),
    } });
    const { client, csrfToken } = await admin();
    await client.patch(`/api/v1/admin/shipping-zones/${zone.id}`).set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrfToken).send({ fee: 40000 }).expect(200);
    expect((await db!.order.findUniqueOrThrow({ where: { id: order.id } })).shippingFee).toBe(originalFee);
    await db!.shippingZone.update({ where: { id: zone.id }, data: { fee: zone.fee } });
  });

  test("khách không đọc API quản trị; OpenAPI mô tả GET và PATCH", async () => {
    const anon = request(app!);
    await anon.get("/api/v1/admin/shipping-zones").expect(401);
    const spec = await anon.get("/api/openapi.json").expect(200);
    expect(spec.body.paths["/api/v1/admin/shipping-zones"].get).toBeDefined();
    expect(spec.body.paths["/api/v1/admin/shipping-zones/{id}"].patch.requestBody.content["application/json"].schema.properties)
      .toEqual({ fee: expect.any(Object) });
    expect(spec.body.paths["/api/v1/admin/shipping-zones/{id}"].patch.parameters.some(({ name }: { name: string }) => name === "X-CSRF-Token")).toBe(true);
  });
});
