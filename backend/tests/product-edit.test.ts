import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { bootstrapAdmin } from "../prisma/bootstrap-admin.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const prefix = "nh10-";
const password = "hoa-tuoi-2026";
let imageDirectory = "";
type AdminClient = ReturnType<typeof request.agent>;

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", "nh10-product-edit-test-secret-at-least-32-bytes");
  vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
  imageDirectory = await mkdtemp(join(tmpdir(), "nh10-products-"));
  vi.stubEnv("PRODUCT_IMAGE_DIR", imageDirectory);
});

afterAll(async () => {
  if (db) {
    const categories = await db.category.findMany({ where: { name: { startsWith: prefix } }, select: { id: true } });
    await db.product.deleteMany({ where: { name: { startsWith: prefix } } });
    await db.category.deleteMany({ where: { id: { in: categories.map(({ id }) => id) } } });
    const users = await db.user.findMany({ where: { email: { startsWith: prefix } }, select: { id: true } });
    await db.session.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    await db.user.deleteMany({ where: { email: { startsWith: prefix } } });
    await db.$disconnect();
  }
  await rm(imageDirectory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

async function adminClient() {
  const email = `${prefix}${randomUUID()}@example.test`;
  await bootstrapAdmin(db!, { email, password });
  const client = request.agent(app!);
  const csrf = await client.get("/api/v1/admin/auth/csrf").expect(200);
  const login = await client.post("/api/v1/admin/auth/login").set("Origin", "http://localhost:5173")
    .set("X-CSRF-Token", csrf.body.data.csrfToken).send({ email, password }).expect(200);
  return { client, csrfToken: login.body.data.csrfToken as string };
}

async function png(color = { r: 190, g: 65, b: 90 }) {
  return sharp({ create: { width: 80, height: 40, channels: 3, background: color } }).png().toBuffer();
}

async function productFixture(name = `${prefix}Bó hồng`) {
  const category = await db!.category.create({ data: { name: `${prefix}Hoa khai trương` } });
  const { client, csrfToken } = await adminClient();
  const form = client.post("/api/v1/admin/products").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
    .field("name", name).field("categoryId", String(category.id)).field("description", "Bó hoa hồng đỏ tươi.")
    .field("price", "490000").field("stock", "7").field("isVisible", "true").field("isFeatured", "false")
    .attach("image", await png(), { filename: "hoa.png", contentType: "image/png" });
  const created = await form.expect(201);
  return { client, csrfToken, product: created.body.data, categoryId: category.id };
}

function patchForm(client: AdminClient, csrfToken: string, id: number, version: number, fields: Record<string, string> = {}) {
  const form = client.patch(`/api/v1/admin/products/${id}`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
    .field("version", String(version));
  for (const [name, value] of Object.entries(fields)) form.field(name, value);
  return form;
}

function patchJson(client: AdminClient, csrfToken: string, id: number, body: Record<string, unknown>) {
  return client.patch(`/api/v1/admin/products/${id}`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send(body);
}

describeWithDatabase("sửa mẫu hoa NH-10 qua API", () => {
  test("đọc dữ liệu đầy đủ, sửa metadata, ẩn rồi hiện mà không đổi ảnh và tăng version", async () => {
    const { client, csrfToken, product } = await productFixture();
    const originalKey = product.imageKey;
    const loaded = await client.get(`/api/v1/admin/products/${product.id}`).expect(200);
    expect(loaded.body.data).toMatchObject({ id: product.id, imageKey: originalKey, version: 1, stock: 7 });

    const edited = await patchJson(client, csrfToken, product.id, { version: loaded.body.data.version, name: `${prefix}Bó mẫu mới`, price: 520000 }).expect(200);
    expect(edited.body.data).toMatchObject({ name: `${prefix}Bó mẫu mới`, price: 520000, stock: 7, imageKey: originalKey, version: 2 });
    await stat(join(imageDirectory, originalKey));
    const hidden = await patchJson(client, csrfToken, product.id, { version: 2, isVisible: false }).expect(200);
    expect(hidden.body.data).toMatchObject({ isVisible: false, version: 3 });
    const shown = await patchJson(client, csrfToken, product.id, { version: 3, isVisible: true }).expect(200);
    expect(shown.body.data).toMatchObject({ isVisible: true, version: 4, imageKey: originalKey });
  });

  test("thay ảnh thành công và chỉ xóa ảnh cũ khi không còn sản phẩm tham chiếu", async () => {
    const { client, csrfToken, product } = await productFixture();
    const shared = await db!.product.create({ data: {
      categoryId: product.categoryId, name: `${prefix}Sản phẩm dùng chung ảnh`, description: "Mẫu dùng kiểm tra tham chiếu ảnh.",
      imageKey: product.imageKey, price: 1000, stock: 1,
    } });
    const replacement = await patchForm(client, csrfToken, product.id, product.version)
      .attach("image", await png({ r: 10, g: 120, b: 30 }), { filename: "moi.png", contentType: "image/png" }).expect(200);
    expect(replacement.body.data).toMatchObject({ version: product.version + 1 });
    expect(replacement.body.data.imageKey).not.toBe(product.imageKey);
    await stat(join(imageDirectory, product.imageKey));
    await db!.product.delete({ where: { id: shared.id } });
    const again = await patchForm(client, csrfToken, product.id, replacement.body.data.version)
      .attach("image", await png({ r: 40, g: 30, b: 200 }), { filename: "doi.png", contentType: "image/png" }).expect(200);
    await expect(stat(join(imageDirectory, replacement.body.data.imageKey))).rejects.toMatchObject({ code: "ENOENT" });
    await stat(join(imageDirectory, again.body.data.imageKey));
  });

  test("từ chối ảnh thay thế không hợp lệ và giữ nguyên sản phẩm cùng ảnh cũ", async () => {
    const { client, csrfToken, product } = await productFixture();
    const before = (await readdir(imageDirectory)).sort();
    const result = await patchForm(client, csrfToken, product.id, product.version)
      .attach("image", Buffer.from("khong phai anh"), { filename: "gia.png", contentType: "image/png" }).expect(415);
    expect(result.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
    await patchForm(client, csrfToken, product.id, product.version)
      .attach("image", Buffer.alloc(5 * 1024 * 1024 + 1), { filename: "qua-lon.png", contentType: "image/png" }).expect(413);
    await client.patch(`/api/v1/admin/products/${product.id}`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .field("version", String(product.version)).attach("image", await png(), "mot.png").attach("image", await png(), "hai.png").expect(422);
    const after = await client.get(`/api/v1/admin/products/${product.id}`).expect(200);
    expect(after.body.data).toMatchObject({ imageKey: product.imageKey, version: product.version, stock: 7 });
    expect((await readdir(imageDirectory)).sort()).toEqual(before);
    await request(app!).get(product.imageUrl).expect(200);
  });

  test("stale version trả 409 và không ghi đè tồn vừa thay đổi", async () => {
    const { client, csrfToken, product } = await productFixture();
    const filesBefore = (await readdir(imageDirectory)).sort();
    const stale = await client.get(`/api/v1/admin/products/${product.id}`).expect(200);
    await db!.product.update({ where: { id: product.id }, data: { stock: 2, version: { increment: 1 } } });
    const conflict = await patchJson(client, csrfToken, product.id, { version: stale.body.data.version, stock: 99 }).expect(409);
    expect(conflict.body.error).toMatchObject({ code: "STALE_PRODUCT" });
    expect(conflict.body.error.message).toMatch(/tải lại|làm mới/i);
    const current = await client.get(`/api/v1/admin/products/${product.id}`).expect(200);
    expect(current.body.data).toMatchObject({ stock: 2, version: stale.body.data.version + 1 });
    await patchForm(client, csrfToken, product.id, stale.body.data.version, { stock: "99" })
      .attach("image", await png({ r: 20, g: 200, b: 30 }), { filename: "stale.png", contentType: "image/png" }).expect(409);
    expect((await readdir(imageDirectory)).sort()).toEqual(filesBefore);
  });

  test("xóa ảnh mới nếu lần ghi có điều kiện thất bại", async () => {
    const { client, csrfToken, product } = await productFixture();
    const before = (await readdir(imageDirectory)).sort();
    await db!.$executeRawUnsafe('ALTER TABLE "products" ADD CONSTRAINT "nh10_force_product_failure" CHECK ("name" NOT LIKE \'nh10-DB-failure%\')');
    try {
      await patchForm(client, csrfToken, product.id, product.version, { name: "nh10-DB-failure cleanup" })
        .attach("image", await png({ r: 2, g: 30, b: 200 }), { filename: "moi.png", contentType: "image/png" }).expect(503);
    } finally {
      await db!.$executeRawUnsafe('ALTER TABLE "products" DROP CONSTRAINT "nh10_force_product_failure"');
    }
    expect((await readdir(imageDirectory)).sort()).toEqual(before);
    const current = await client.get(`/api/v1/admin/products/${product.id}`).expect(200);
    expect(current.body.data).toMatchObject({ imageKey: product.imageKey, version: product.version, name: product.name });
  });
});

test("OpenAPI mô tả đọc và sửa mẫu hoa có version", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const response = await request(createApp({} as PrismaClient)).get("/api/openapi.json").expect(200);
  expect(response.body.paths).toHaveProperty("/api/v1/admin/products/{id}");
  expect(response.body.paths["/api/v1/admin/products/{id}"].get).toBeDefined();
  expect(response.body.paths["/api/v1/admin/products/{id}"].patch.requestBody.content).toHaveProperty("multipart/form-data");
  expect(response.body.paths["/api/v1/admin/products/{id}"].patch.responses).toHaveProperty("409");
  const forbiddenExamples = response.body.paths["/api/v1/admin/products/{id}"].patch.responses["403"].content["application/json"].examples;
  expect(forbiddenExamples).toMatchObject({
    forbidden: { value: { error: { code: "FORBIDDEN" } } },
    csrfInvalid: { value: { error: { code: "CSRF_INVALID" } } },
  });
  expect(response.body.paths["/api/v1/admin/products/{id}"].patch.requestBody.content["application/json"]).toBeDefined();
});
