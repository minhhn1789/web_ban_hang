import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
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
const prefix = "nh09-";
const password = "hoa-tuoi-2026";
let imageDirectory = "";
type AdminClient = ReturnType<typeof request.agent>;

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", "nh09-product-test-secret-at-least-32-bytes");
  vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
  imageDirectory = await mkdtemp(join(tmpdir(), "nh09-products-"));
  vi.stubEnv("PRODUCT_IMAGE_DIR", imageDirectory);
});

afterAll(async () => {
  if (db) {
    const products = await db.product.findMany({ where: { name: { startsWith: prefix } }, select: { imageKey: true } });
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

async function png(width = 2400, height = 1200) {
  return sharp({ create: { width, height, channels: 3, background: { r: 190, g: 65, b: 90 } } }).png().toBuffer();
}

async function categoryId(name = `${prefix}Hoa khai trương`) {
  return (await db!.category.create({ data: { name } })).id;
}

function uploadProduct(client: AdminClient, csrfToken: string, category: number, image: Buffer, fields: Record<string, string> = {}) {
  const form = client.post("/api/v1/admin/products").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken);
  const values = {
    name: `${prefix}Bó hồng`, categoryId: String(category), description: "Bó hoa hồng đỏ tươi, gói giấy kraft.",
    price: "490000", stock: "7", isVisible: "true", isFeatured: "false", ...fields,
  };
  for (const [name, value] of Object.entries(values)) form.field(name, value);
  return form.attach("image", image, { filename: "hoa.png", contentType: "image/png" });
}

describeWithDatabase("mẫu hoa NH-09 qua API", () => {
  test("chi tiết công khai giữ sản phẩm hết hàng, ẩn mẫu không bán và chỉ trả bốn mẫu liên quan", async () => {
    const category = await categoryId(`${prefix}Hoa cùng nhóm`);
    const otherCategory = await categoryId(`${prefix}Nhóm khác`);
    const hiddenCategory = await db!.category.create({ data: { name: `${prefix}Nhóm kín`, isVisible: false } });
    const create = (data: { categoryId: number; name: string; stock?: number; isVisible?: boolean }) => db!.product.create({ data: {
      categoryId: data.categoryId, name: data.name, description: "Mô tả mẫu hoa", imageKey: `${randomUUID()}.webp`, price: 490000,
      stock: data.stock ?? 5, isVisible: data.isVisible ?? true,
    } });
    const current = await create({ categoryId: category, name: `${prefix}Mẫu hiện tại`, stock: 0 });
    const related = await Promise.all(Array.from({ length: 6 }, (_, index) => create({ categoryId: category, name: `${prefix}Mẫu liên quan ${index + 1}` })));
    await create({ categoryId: category, name: `${prefix}Mẫu ẩn`, isVisible: false });
    await create({ categoryId: hiddenCategory.id, name: `${prefix}Thuộc nhóm ẩn` });
    await create({ categoryId: otherCategory, name: `${prefix}Khác nhóm` });

    const response = await request(app!).get(`/api/v1/products/${current.id}`).expect(200);
    expect(response.body.data).toMatchObject({ id: current.id, inStock: false, category: { id: category } });
    expect(response.body.data).not.toHaveProperty("stock");
    expect(response.body.data.related).toHaveLength(4);
    expect(response.body.data.related.map((item: { id: number }) => item.id)).not.toContain(current.id);
    const candidateIds = new Set(related.map(({ id }) => id));
    expect(response.body.data.related.every((item: { id: number }) => candidateIds.has(item.id))).toBe(true);
    expect(response.body.data.related.every((item: { category: { id: number } }) => item.category.id === category)).toBe(true);
    expect(response.body.data.related.every((item: { isVisible?: boolean; stock?: number }) => item.isVisible === undefined && item.stock === undefined)).toBe(true);
  });

  test("chi tiết công khai trả 404 cho mẫu không tồn tại, mẫu ẩn và mẫu thuộc nhóm ẩn", async () => {
    const visibleCategory = await categoryId(`${prefix}Nhóm hiện`);
    const hiddenCategory = await db!.category.create({ data: { name: `${prefix}Nhóm ẩn`, isVisible: false } });
    const hiddenProduct = await db!.product.create({ data: {
      categoryId: visibleCategory, name: `${prefix}Mẫu ẩn`, description: "Mô tả", imageKey: `${randomUUID()}.webp`, price: 1, stock: 1, isVisible: false,
    } });
    const hiddenParentProduct = await db!.product.create({ data: {
      categoryId: hiddenCategory.id, name: `${prefix}Mẫu trong nhóm ẩn`, description: "Mô tả", imageKey: `${randomUUID()}.webp`, price: 1, stock: 1, isVisible: true,
    } });
    await request(app!).get("/api/v1/products/2147483647").expect(404);
    await request(app!).get(`/api/v1/products/${hiddenProduct.id}`).expect(404);
    await request(app!).get(`/api/v1/products/${hiddenParentProduct.id}`).expect(404);
  });

  test("danh sách công khai lọc theo tên không dấu, loại mẫu ẩn và không lộ tồn kho", async () => {
    const visibleCategory = await categoryId(`${prefix}Hoa Hồng`);
    const hiddenCategory = await db!.category.create({ data: { name: `${prefix}Nhóm ẩn`, isVisible: false } });
    const create = (data: { categoryId: number; name: string; stock: number; isVisible?: boolean }) => db!.product.create({ data: {
      categoryId: data.categoryId, name: data.name, description: "Hoa tươi theo mẫu", imageKey: `${randomUUID()}.webp`, price: 490000,
      stock: data.stock, isVisible: data.isVisible ?? true,
    } });
    const soldOut = await create({ categoryId: visibleCategory, name: `${prefix}Hoa Hồng Đỏ`, stock: 0 });
    await create({ categoryId: visibleCategory, name: `${prefix}Hoa Hồng Ẩn`, stock: 4, isVisible: false });
    await create({ categoryId: hiddenCategory.id, name: `${prefix}Hoa Hồng Nhóm Ẩn`, stock: 5 });

    const result = await request(app!).get("/api/v1/products?q=hoa hong&categoryId=" + visibleCategory + "&minPrice=490000&maxPrice=490000&page=1").expect(200);
    expect(result.body.data).toHaveLength(1);
    expect(result.body.data[0]).toMatchObject({ id: soldOut.id, inStock: false, category: { id: visibleCategory } });
    expect(result.body.data[0]).not.toHaveProperty("stock");
    expect(result.body.meta).toMatchObject({ page: 1, pageSize: 12, total: 1, totalPages: 1 });
  });
  test("tìm kiếm chuẩn hóa đ/d hai chiều và lọc cả hai biên giá trước khi phân trang", async () => {
    const category = await categoryId(`${prefix}Tìm kiếm`);
    const create = (name: string, price: number, createdAt: Date) => db!.product.create({ data: {
      categoryId: category, name, description: "Hoa tươi theo mẫu", imageKey: `${randomUUID()}.webp`, price, stock: 2, createdAt,
    } });
    const target = await create(`${prefix}Hoa Đỏ`, 490000, new Date("2026-01-01T00:00:00.000Z"));
    for (let index = 0; index < 13; index += 1) {
      await create(`${prefix}Mẫu khác ${index}`, 490000, new Date(`2026-01-02T00:00:${String(index).padStart(2, "0")}.000Z`));
    }
    const reverse = await create(`${prefix}Da Lat`, 510000, new Date("2026-01-03T00:00:00.000Z"));
    await create(`${prefix}Hoa Đỏ rẻ`, 489999, new Date("2026-01-04T00:00:00.000Z"));
    await create(`${prefix}Hoa Đỏ đắt`, 490001, new Date("2026-01-05T00:00:00.000Z"));

    const doQuery = await request(app!).get(`/api/v1/products?q=${encodeURIComponent("hoa do")}&categoryId=${category}&minPrice=490000&maxPrice=490000&page=1`).expect(200);
    expect(doQuery.body.data.map((item: { id: number }) => item.id)).toEqual([target.id]);
    expect(doQuery.body.meta).toMatchObject({ total: 1, totalPages: 1, pageSize: 12 });

    const đQuery = await request(app!).get(`/api/v1/products?q=${encodeURIComponent("đà lạt")}&categoryId=${category}&minPrice=510000&maxPrice=510000&page=1`).expect(200);
    expect(đQuery.body.data.map((item: { id: number }) => item.id)).toContain(reverse.id);
  });
  test("phân trang 12 mẫu giá trùng ổn định và không lặp sản phẩm", async () => {
    const category = await categoryId(`${prefix}Trang hoa`);
    const products = await Promise.all(Array.from({ length: 25 }, (_, index) => db!.product.create({ data: {
      categoryId: category, name: `${prefix}Mẫu giá trùng ${index + 1}`, description: "Hoa tươi theo mẫu",
      imageKey: `${randomUUID()}.webp`, price: 490000, stock: 1,
    } })));

    const pages = await Promise.all([1, 2, 3].map((page) => request(app!).get(`/api/v1/products?categoryId=${category}&sort=priceAsc&page=${page}`).expect(200)));
    expect(pages.map((page) => page.body.data.length)).toEqual([12, 12, 1]);
    for (const page of pages) expect(page.body.meta).toMatchObject({ pageSize: 12, total: 25, totalPages: 3 });
    const ids = pages.flatMap((page) => page.body.data.map((item: { id: number }) => item.id));
    expect(ids).toEqual(products.map(({ id }) => id).sort((a, b) => a - b));
    expect(new Set(ids).size).toBe(25);
  });
  test("tạo mẫu, lưu mã SP, lưu ảnh WebP đúng kích thước và hiển thị trong danh sách quản trị", async () => {
    const { client, csrfToken } = await adminClient();
    const category = await categoryId();
    const created = await uploadProduct(client, csrfToken, category, await png()).expect(201);
    expect(created.body.data).toMatchObject({
      code: expect.stringMatching(/^SP\d{6,}$/), name: `${prefix}Bó hồng`, categoryId: category,
      description: "Bó hoa hồng đỏ tươi, gói giấy kraft.", price: 490000, stock: 7,
      isVisible: true, isFeatured: false,
    });
    const fileResponse = await request(app!).get(created.body.data.imageUrl).expect(200);
    expect(fileResponse.headers["content-type"]).toContain("image/webp");
    const metadata = await sharp(fileResponse.body).metadata();
    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBe(1200);
    expect(metadata.height).toBe(600);

    const list = await client.get("/api/v1/admin/products?q=SP&page=1").expect(200);
    expect(list.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: created.body.data.id, code: created.body.data.code })]));
    expect(list.body.meta).toMatchObject({ page: 1, pageSize: 10 });
  });

  test("kết hợp tìm theo mã với bộ lọc hết hàng trước khi phân trang", async () => {
    const { client, csrfToken } = await adminClient();
    const category = await categoryId();
    const image = await png(24, 12);
    const soldOut = await uploadProduct(client, csrfToken, category, image, {
      name: `${prefix}Mẫu tìm theo mã hết hàng`, stock: "0",
    }).expect(201);
    for (let index = 0; index < 11; index += 1) {
      await uploadProduct(client, csrfToken, category, image, {
        name: `${prefix}Mẫu không khớp ${index}`, stock: index % 2 === 0 ? "0" : "4",
      }).expect(201);
    }

    const result = await client.get(`/api/v1/admin/products?q=${soldOut.body.data.code}&outOfStock=true&page=1`).expect(200);
    expect(result.body.data).toHaveLength(1);
    expect(result.body.data[0]).toMatchObject({ id: soldOut.body.data.id, code: soldOut.body.data.code, stock: 0 });
    expect(result.body.meta).toMatchObject({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
  });

  test("từ chối dữ liệu sai, thiếu quyền, nhiều ảnh, ảnh giả và ảnh quá 5 MB", async () => {
    const { client, csrfToken } = await adminClient();
    const category = await categoryId();
    const before = (await readdir(imageDirectory)).sort();
    await uploadProduct(client, csrfToken, category, await png(), { price: "0" }).expect(422);
    await request(app!).post("/api/v1/admin/products").expect(401);
    const customer = await db!.user.create({ data: {
      fullName: `${prefix}Khách`, email: `${prefix}${randomUUID()}@example.test`, passwordHash: "not-used", role: "CUSTOMER",
    } });
    const token = randomBytes(32).toString("base64url");
    await db!.session.create({ data: {
      userId: customer.id, tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 60_000),
    } });
    await request(app!).post("/api/v1/admin/products").set("Cookie", `NH_SESSION=${token}`).expect(403);
    const twoImages = client.post("/api/v1/admin/products").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .field("name", `${prefix}Hai ảnh`).field("categoryId", String(category)).field("description", "Mô tả đủ dài")
      .field("price", "1").field("stock", "0").attach("image", await png(10, 10), "one.png").attach("image", await png(10, 10), "two.png");
    await twoImages.expect(422);
    await uploadProduct(client, csrfToken, category, Buffer.from("not an image"), { name: `${prefix}Ảnh giả` }).expect(415);
    await uploadProduct(client, csrfToken, category, Buffer.alloc(5 * 1024 * 1024 + 1), { name: `${prefix}Ảnh lớn` }).expect(413);
    expect((await readdir(imageDirectory)).sort()).toEqual(before);
  });

  test("xóa ảnh đã ghi khi PostgreSQL từ chối lưu mẫu", async () => {
    const { client, csrfToken } = await adminClient();
    const category = await categoryId();
    const before = (await readdir(imageDirectory)).sort();
    await db!.$executeRawUnsafe('ALTER TABLE "products" ADD CONSTRAINT "nh09_force_product_failure" CHECK ("name" NOT LIKE \'nh09-DB-failure%\')');
    try {
      await uploadProduct(client, csrfToken, category, await png(80, 40), { name: "nh09-DB-failure cleanup" }).expect(503);
    } finally {
      await db!.$executeRawUnsafe('ALTER TABLE "products" DROP CONSTRAINT "nh09_force_product_failure"');
    }
    expect((await readdir(imageDirectory)).sort()).toEqual(before);
  });
});

test("OpenAPI công bố API danh sách và tạo mẫu multipart", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const response = await request(createApp({} as PrismaClient)).get("/api/openapi.json").expect(200);
  expect(response.body.paths).toHaveProperty("/api/v1/admin/products");
  expect(response.body.paths["/api/v1/admin/products"].post.requestBody.content).toHaveProperty("multipart/form-data");
});
