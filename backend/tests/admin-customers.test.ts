import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { bootstrapAdmin } from "../prisma/bootstrap-admin.js";
import { seedShippingZones } from "../src/shipping.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const prefix = "nh31-customers-";
const password = "hoa-tuoi-2026";

beforeAll(() => {
  vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("SESSION_SECRET", "nh31-customer-test-secret-at-least-32"); vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
});
afterAll(async () => {
  if (db) {
    const users = await db.user.findMany({ where: { email: { startsWith: prefix } }, select: { id: true } });
    await db.order.deleteMany({ where: { userId: { in: users.map(user => user.id) } } });
    await db.session.deleteMany({ where: { userId: { in: users.map(user => user.id) } } });
    await db.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } });
    await db.$disconnect();
  }
  vi.unstubAllEnvs();
});

describeWithDatabase("tra cứu khách hàng NH-31", () => {
  async function admin() {
    const email = `${prefix}${randomUUID()}@example.test`;
    await bootstrapAdmin(db!, { email, password });
    const client = request.agent(app!);
    const csrf = await client.get("/api/v1/admin/auth/csrf").expect(200);
    const login = await client.post("/api/v1/admin/auth/login").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf.body.data.csrfToken).send({ email, password }).expect(200);
    return { client, csrfToken: login.body.data.csrfToken as string, email };
  }

  test("lọc khách theo thông tin và ngày trước phân trang; chi tiết chỉ trả hồ sơ cùng đơn", async () => {
    await seedShippingZones(db!);
    const customers = await Promise.all(Array.from({ length: 11 }, async (_, index) => db!.user.create({ data: {
      fullName: index === 10 ? "Nguyễn Hoa Cuối" : `Khách ${index}`,
      email: `${prefix}${index}-${randomUUID()}@example.test`, phone: `090000000${index % 10}`,
      passwordHash: await argon2.hash(password), role: "CUSTOMER",
      createdAt: new Date(index === 10 ? "2026-12-19T18:00:00.000Z" : "2026-12-18T05:00:00.000Z"),
    } })));
    const { client, email: adminEmail } = await admin();

    const result = await client.get("/api/v1/admin/customers?q=Nguyễn%20Hoa&registeredDate=2026-12-20&page=1").expect(200);
    expect(result.body.data).toHaveLength(1);
    expect(result.body.data[0]).toMatchObject({ id: customers[10].id, fullName: "Nguyễn Hoa Cuối", email: customers[10].email });
    expect(result.body.data[0]).not.toHaveProperty("passwordHash");
    expect(result.body.data[0]).not.toHaveProperty("sessions");
    const byEmail = await client.get(`/api/v1/admin/customers?q=${encodeURIComponent(customers[10].email)}`).expect(200);
    expect(byEmail.body.data.map((row: { id: number }) => row.id)).toEqual([customers[10].id]);
    const byPhone = await client.get(`/api/v1/admin/customers?q=${customers[10].phone}`).expect(200);
    expect(byPhone.body.data.map((row: { id: number }) => row.id)).toContain(customers[10].id);
    const adminSearch = await client.get(`/api/v1/admin/customers?q=${encodeURIComponent(adminEmail)}`).expect(200);
    expect(adminSearch.body.data).toEqual([]);

    const pageTwo = await client.get(`/api/v1/admin/customers?q=${prefix}&page=2`).expect(200);
    expect(pageTwo.body.meta).toMatchObject({ page: 2, pageSize: 10, totalPages: 2 });
    expect(pageTwo.body.data).toHaveLength(1);

    const zone = await db!.shippingZone.findUniqueOrThrow({ where: { code: "FL" } });
    const order = await db!.order.create({ data: {
      userId: customers[10].id, zoneId: zone.id, zoneCode: zone.code, buyerName: customers[10].fullName, buyerPhone: customers[10].phone!,
      recipientName: "Người nhận", recipientPhone: "0911111111", address: "123 Đường Hoa", deliveryDate: new Date("2026-12-22T00:00:00Z"),
      paymentMethod: "COD", subtotal: 100000, shippingFee: 0, total: 100000, idempotencyKey: randomUUID(), requestHash: "a".repeat(64),
    } });
    const detail = await client.get(`/api/v1/admin/customers/${customers[10].id}?page=1`).expect(200);
    expect(detail.body.data).toMatchObject({ id: customers[10].id, fullName: "Nguyễn Hoa Cuối", orders: [{ id: order.id, total: 100000 }] });
    expect(detail.body.data).not.toHaveProperty("passwordHash");
    expect(detail.body.data).not.toHaveProperty("sessions");
    expect(await client.get(`/api/v1/admin/customers/${customers[10].id}?page=2`).expect(200).then(r => r.body.data.meta)).toMatchObject({ pageSize: 10 });
    await client.get("/api/v1/admin/customers?registeredDate=2026-99-99").expect(422);

    await db!.order.delete({ where: { id: order.id } });
  });

  test("từ chối tài khoản khách gọi API quản trị", async () => {
    const email = `${prefix}customer-${randomUUID()}@example.test`;
    await db!.user.create({ data: { fullName: "Khách thường", email, passwordHash: await argon2.hash(password), role: "CUSTOMER" } });
    const client = request.agent(app!);
    const csrf = (await client.get("/api/v1/auth/me").expect(200)).body.data.csrfToken as string;
    await client.post("/api/v1/auth/login").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf).send({ email, password }).expect(200);
    await client.get("/api/v1/admin/customers").expect(403);
  });
});
