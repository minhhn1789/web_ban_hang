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
const prefix = "nh32-admin-dashboard-";
const password = "hoa-tuoi-2026";

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("SESSION_SECRET", "nh32-admin-dashboard-secret-at-least-32");
  vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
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

describeWithDatabase("dashboard NH-32", () => {
  async function admin() {
    const email = `${prefix}${randomUUID()}@example.test`;
    await bootstrapAdmin(db!, { email, password });
    const client = request.agent(app!);
    const csrf = await client.get("/api/v1/admin/auth/csrf").expect(200);
    const login = await client.post("/api/v1/admin/auth/login").set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrf.body.data.csrfToken).send({ email, password }).expect(200);
    return { client, csrfToken: login.body.data.csrfToken as string };
  }

  test("dashboard trả số liệu 0 và danh sách trống khi chưa có đơn hoặc mẫu", async () => {
    // TEST_DATABASE_URL points at the isolated integration database. Clear the
    // dashboard source tables so this assertion exercises a genuinely empty dataset.
    await db!.order.deleteMany();
    await db!.product.deleteMany();
    const { client } = await admin();
    const response = await client.get("/api/v1/admin/dashboard").expect(200);
    expect(response.body.data).toEqual({
      revenue: 0,
      pendingOrders: 0,
      productCount: 0,
      outOfStockCount: 0,
      recentOrders: [],
    });
  });

  test("doanh thu chỉ gồm subtotal đơn hoàn thành; đếm mẫu ẩn, hàng hết và 5 đơn mới nhất ổn định", async () => {
    const baseline = await db!.order.aggregate({ where: { status: "COMPLETED" }, _sum: { subtotal: true } });
    const baselinePending = await db!.order.count({ where: { status: "PENDING" } });
    const baselineProducts = await db!.product.count();
    const baselineOutOfStock = await db!.product.count({ where: { stock: 0 } });
    const email = `${prefix}${randomUUID()}@example.test`;
    const user = await db!.user.create({ data: { fullName: "Khách NH-32", email, passwordHash: "test", role: "CUSTOMER", phone: "0900000000" } });
    const zone = await db!.shippingZone.findUniqueOrThrow({ where: { code: "LC" } });
    const category = await db!.category.create({ data: { name: `Danh mục ${randomUUID()}`, isVisible: false } });
    const hiddenInStock = await db!.product.create({ data: { categoryId: category.id, name: `Mẫu ẩn ${randomUUID()}`, description: "Mẫu thử dashboard", imageKey: "dashboard-test.webp", price: 100000, stock: 2, isVisible: false } });
    const hiddenOutOfStock = await db!.product.create({ data: { categoryId: category.id, name: `Mẫu hết ${randomUUID()}`, description: "Mẫu thử dashboard", imageKey: "dashboard-test.webp", price: 100000, stock: 0, isVisible: false } });
    const created: number[] = [];
    for (let index = 0; index < 7; index++) {
      const order = await db!.order.create({ data: {
        userId: user.id, zoneId: zone.id, zoneCode: zone.code, buyerName: user.fullName, buyerPhone: user.phone!,
        recipientName: "Người nhận", recipientPhone: "0911111111", address: "Địa chỉ thử nghiệm", deliveryDate: new Date("2026-12-22T00:00:00.000Z"),
        paymentMethod: "COD", subtotal: index === 0 ? 980000 : 100000 + index, shippingFee: index === 0 ? 30000 : 0,
        total: index === 0 ? 1010000 : 100000 + index, status: index === 0 ? "SHIPPING" : index < 3 ? "PENDING" : "CLOSED_FAILED",
        idempotencyKey: randomUUID(), requestHash: "e".repeat(64), createdAt: new Date(Date.now() + (index + 1) * 1000),
      } });
      created.push(order.id);
    }
    try {
      const { client, csrfToken } = await admin();
      await client.patch(`/api/v1/admin/orders/${created[0]}/status`).set("Origin", "http://localhost:5173")
        .set("X-CSRF-Token", csrfToken).send({ expectedStatus: "SHIPPING", status: "COMPLETED", paidConfirmed: true }).expect(200);
      const response = await client.get("/api/v1/admin/dashboard").expect(200);
      expect(response.body.data).toMatchObject({
        revenue: (baseline._sum.subtotal ?? 0) + 980000,
        pendingOrders: baselinePending + 2,
        productCount: baselineProducts + 2,
        outOfStockCount: baselineOutOfStock + 1,
      });
      expect(response.body.data.recentOrders).toHaveLength(5);
      expect(response.body.data.recentOrders.map(({ id }: { id: number }) => id)).toEqual(created.slice().reverse().slice(0, 5));
      expect(response.body.data.recentOrders[4].href).toBe(`/admin/orders/${created[2]}`);
    } finally {
      await db!.order.deleteMany({ where: { id: { in: created } } });
      await db!.product.deleteMany({ where: { id: { in: [hiddenInStock.id, hiddenOutOfStock.id] } } });
      await db!.category.delete({ where: { id: category.id } });
      await db!.user.delete({ where: { id: user.id } });
    }
  });

  test("không cho khách hoặc người chưa đăng nhập xem dashboard; OpenAPI mô tả endpoint", async () => {
    await request(app!).get("/api/v1/admin/dashboard").expect(401);
    const spec = await request(app!).get("/api/openapi.json").expect(200);
    expect(spec.body.paths["/api/v1/admin/dashboard"].get).toBeDefined();
  });
});
