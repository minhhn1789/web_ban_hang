import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { seedShippingZones } from "../src/shipping.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
let app: ReturnType<typeof createApp> | undefined;
const prefix = "nh18-preview-";
const password = "hoa-tuoi-2026";
const originalFees = new Map<number, number>();

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("SESSION_SECRET", "nh18-preview-secret-at-least-32-bytes");
  vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
  if (db) { await seedShippingZones(db); app = createApp(db); }
});

afterAll(async () => {
  if (db) {
    const categories = await db.category.findMany({ where: { name: { startsWith: prefix } }, select: { id: true } });
    await db.product.deleteMany({ where: { categoryId: { in: categories.map(({ id }) => id) } } });
    await db.category.deleteMany({ where: { id: { in: categories.map(({ id }) => id) } } });
    const users = await db.user.findMany({ where: { email: { startsWith: prefix } }, select: { id: true } });
    await db.session.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    await db.user.deleteMany({ where: { email: { startsWith: prefix } } });
    await db.$disconnect();
  }
  vi.unstubAllEnvs();
});

afterEach(async () => {
  if (db) {
    for (const [id, fee] of originalFees) await db.shippingZone.update({ where: { id }, data: { fee } });
    originalFees.clear();
  }
});

describeWithDatabase("xem trước đơn COD NH-18 qua API", () => {
  async function customer() {
    const email = `${prefix}${randomUUID()}@example.test`;
    await db!.user.create({ data: { fullName: "Nguyễn An", email, passwordHash: await argon2.hash(password), role: "CUSTOMER" } });
    const client = request.agent(app!);
    const csrf = (await client.get("/api/v1/auth/me").expect(200)).body.data.csrfToken as string;
    const login = await client.post("/api/v1/auth/login").set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrf).send({ email, password }).expect(200);
    return { client, csrfToken: login.body.data.csrfToken as string };
  }

  test("tính giá server, gộp ID trùng và không ghi đơn hoặc trừ tồn", async () => {
    const category = await db!.category.create({ data: { name: `${prefix}Hoa` } });
    const product = await db!.product.create({ data: {
      categoryId: category.id, name: `${prefix}Hồng`, description: "Hoa hồng", imageKey: `${randomUUID()}.webp`, price: 490000, stock: 4,
    } });
    const zone = await db!.shippingZone.findUniqueOrThrow({ where: { code: "LC" } });
    originalFees.set(zone.id, zone.fee);
    await db!.shippingZone.update({ where: { id: zone.id }, data: { fee: 30000 } });
    const { client, csrfToken } = await customer();
    const orderCount = await db!.order.count();
    const response = await client.post("/api/v1/orders/preview").set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrfToken).send({ items: [{ productId: product.id, quantity: 1 }, { productId: product.id, quantity: 1 }], zoneId: zone.id })
      .expect(200).expect("Cache-Control", "no-store");
    expect(response.body.data).toEqual({ lines: [{ productId: product.id, code: `SP${String(product.id).padStart(6, "0")}`, name: product.name, quantity: 2, unitPrice: 490000, lineTotal: 980000 }], subtotal: 980000, shippingFee: 30000, total: 1010000 });
    expect((await db!.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(4);
    expect(await db!.order.count()).toBe(orderCount);
  });

  test("từ chối tồn thiếu, mẫu ẩn và danh mục ẩn bằng thông báo tiếng Việt", async () => {
    const visible = await db!.category.create({ data: { name: `${prefix}Hiện` } });
    const hidden = await db!.category.create({ data: { name: `${prefix}Ẩn`, isVisible: false } });
    const out = await db!.product.create({ data: { categoryId: visible.id, name: `${prefix}Hết`, description: "Hoa", imageKey: `${randomUUID()}.webp`, price: 100000, stock: 1 } });
    const hiddenProduct = await db!.product.create({ data: { categoryId: visible.id, name: `${prefix}Kín`, description: "Hoa", imageKey: `${randomUUID()}.webp`, price: 100000, stock: 3, isVisible: false } });
    const hiddenCategoryProduct = await db!.product.create({ data: { categoryId: hidden.id, name: `${prefix}Nhóm kín`, description: "Hoa", imageKey: `${randomUUID()}.webp`, price: 100000, stock: 3 } });
    const { client, csrfToken } = await customer();
    const call = (productId: number, quantity: number) => client.post("/api/v1/orders/preview").set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrfToken).send({ items: [{ productId, quantity }], zoneId: 1 });
    const insufficient = await call(out.id, 2).expect(409);
    expect(insufficient.body.error).toMatchObject({ code: "OUT_OF_STOCK", message: "Sản phẩm không đủ số lượng." });
    expect((await call(hiddenProduct.id, 1).expect(409)).body.error.code).toBe("PRODUCT_UNAVAILABLE");
    expect((await call(hiddenCategoryProduct.id, 1).expect(409)).body.error.code).toBe("PRODUCT_UNAVAILABLE");
    expect((await db!.product.findUniqueOrThrow({ where: { id: out.id } })).stock).toBe(1);
  });

  test("yêu cầu khách, vùng hợp lệ và OpenAPI cùng mô tả", async () => {
    const anonymous = request.agent(app!);
    const anonymousCsrf = (await anonymous.get("/api/v1/auth/me").expect(200)).body.data.csrfToken as string;
    await anonymous.post("/api/v1/orders/preview").set("Origin", "http://localhost:5173").set("X-CSRF-Token", anonymousCsrf)
      .send({ items: [{ productId: 1, quantity: 1 }], zoneId: 1 }).expect(401);
    const { client, csrfToken } = await customer();
    const invalid = await client.post("/api/v1/orders/preview").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .send({ items: [{ productId: 1, quantity: 1 }], zoneId: 999999 }).expect(422);
    expect(invalid.body.error.message).toBe("Vui lòng chọn vùng giao hợp lệ.");
    const spec = await request(app!).get("/api/openapi.json").expect(200);
    const responses = spec.body.paths["/api/v1/orders/preview"].post.responses;
    expect(responses[200].content["application/json"].example.data.total).toBe(1010000);
    expect(responses[403].content["application/json"].examples).toMatchObject({
      forbidden: { value: { error: { code: "FORBIDDEN" } } },
      csrfInvalid: { value: { error: { code: "CSRF_INVALID" } } },
    });
    expect(responses[409].content["application/json"].examples).toMatchObject({
      outOfStock: { value: { error: { code: "OUT_OF_STOCK" } } },
      productUnavailable: { value: { error: { code: "PRODUCT_UNAVAILABLE" } } },
    });
  });
});
