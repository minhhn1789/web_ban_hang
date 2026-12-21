import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { bootstrapAdmin } from "../prisma/bootstrap-admin.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const prefix = "nh08-";
const password = "hoa-tuoi-2026";

beforeAll(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", "nh08-category-test-secret-at-least-32-bytes");
  vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
});

afterAll(async () => {
  if (db) {
    await db.category.deleteMany({ where: { name: { startsWith: prefix } } });
    const users = await db.user.findMany({ where: { email: { startsWith: prefix } }, select: { id: true } });
    await db.session.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    await db.user.deleteMany({ where: { email: { startsWith: prefix } } });
    await db.$disconnect();
  }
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

describeWithDatabase("danh mục NH-08", () => {
  test("tạo, sửa tên, ẩn rồi hiện lại; công khai chỉ trả danh mục hiện", async () => {
    const { client, csrfToken } = await adminClient();
    const created = await client.post("/api/v1/admin/categories").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .send({ name: `  ${prefix}Sinh nhật  `, isVisible: true }).expect(201);
    expect(created.body.data).toMatchObject({ code: expect.stringMatching(/^DM\d{6,}$/), name: `${prefix}Sinh nhật`, isVisible: true });
    const codeFragment = created.body.data.code.slice(3, 6);
    const codeSearch = await client.get(`/api/v1/admin/categories?q=${codeFragment}`).expect(200);
    expect(codeSearch.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: created.body.data.id })]));

    await client.patch(`/api/v1/admin/categories/${created.body.data.id}`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .send({ name: `${prefix}Kỷ niệm` }).expect(200);
    const hidden = await client.patch(`/api/v1/admin/categories/${created.body.data.id}`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .send({ isVisible: false }).expect(200);
    expect(hidden.body.data).toMatchObject({ name: `${prefix}Kỷ niệm`, isVisible: false });
    expect((await request(app!).get("/api/v1/categories").expect(200)).body.data).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: created.body.data.id })]),
    );
    await client.patch(`/api/v1/admin/categories/${created.body.data.id}`).set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .send({ isVisible: true }).expect(200);
    expect((await request(app!).get("/api/v1/categories").expect(200)).body.data)
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: created.body.data.id, name: `${prefix}Kỷ niệm` })]));
  });

  test("tìm kiếm, lọc và phân trang quản trị; tên và quyền được kiểm tra", async () => {
    const { client, csrfToken } = await adminClient();
    for (let index = 0; index < 11; index += 1) {
      await client.post("/api/v1/admin/categories").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
        .send({ name: `${prefix}Bó ${index}`, isVisible: index % 2 === 0 }).expect(201);
    }
    const page = await client.get("/api/v1/admin/categories?q=Bó&visible=true&page=1").expect(200);
    expect(page.body.data).toHaveLength(6);
    expect(page.body.meta).toMatchObject({ page: 1, pageSize: 10, total: 6, totalPages: 1 });
    expect(page.body.data.every((item: { isVisible: boolean }) => item.isVisible)).toBe(true);
    await client.post("/api/v1/admin/categories").set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken).send({ name: "  A  " }).expect(422);
    await request(app!).get("/api/v1/admin/categories").expect(401);
    await request(app!).post("/api/v1/admin/categories").send({ name: `${prefix}Không quyền` }).expect(401);
  });
});

test("OpenAPI công bố riêng API danh mục công khai và quản trị", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const response = await request(createApp({} as PrismaClient)).get("/api/openapi.json").expect(200);
  expect(response.body.paths).toHaveProperty("/api/v1/categories");
  expect(response.body.paths).toHaveProperty("/api/v1/admin/categories");
  expect(response.body.paths["/api/v1/admin/categories"].get.parameters).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "q" }), expect.objectContaining({ name: "visible" }), expect.objectContaining({ name: "page" }),
  ]));
});
