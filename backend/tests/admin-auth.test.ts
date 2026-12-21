
import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { bootstrapAdmin } from "../prisma/bootstrap-admin.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const prefix = "nh05-";
const password = "hoa-tuoi-2026";

beforeAll(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", "nh05-admin-test-secret-at-least-32-bytes");
  vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
});

afterAll(async () => {
  if (db) {
    const users = await db.user.findMany({ where: { email: { startsWith: prefix } }, select: { id: true } });
    await db.session.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    await db.user.deleteMany({ where: { email: { startsWith: prefix } } });
    await db.$disconnect();
  }
  vi.unstubAllEnvs();
});

async function account(role: "CUSTOMER" | "ADMIN" = "ADMIN") {
  const email = `${prefix}${randomUUID()}@example.test`;
  const user = await db!.user.create({ data: {
    fullName: "Quản trị Nhà Hoa", email,
    passwordHash: await argon2.hash(password, { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 1 }), role,
  } });
  return user;
}

function cookies(response: { headers: Record<string, string | string[] | undefined> }) {
  const value = response.headers["set-cookie"];
  return Array.isArray(value) ? value : value ? [value] : [];
}

async function csrfClient() {
  const client = request.agent(app!);
  const issued = await client.get("/api/v1/admin/auth/csrf").expect(200);
  return { client, token: issued.body.data.csrfToken as string };
}

function submit(client: ReturnType<typeof request.agent>, token: string, email: string, attemptedPassword = password) {
  return client.post("/api/v1/admin/auth/login").set("Origin", "http://localhost:5173")
    .set("X-CSRF-Token", token).send({ email, password: attemptedPassword });
}

describeWithDatabase("auth quản trị NH-05", () => {
  test("đăng nhập chỉ ADMIN, chuẩn hóa email và hết hạn tuyệt đối sau 8 giờ", async () => {
    const admin = await account();
    const { client, token } = await csrfClient();
    const response = await submit(client, token, admin.email.toUpperCase()).expect(200);
    expect(response.body.data.user).toMatchObject({ id: admin.id, role: "ADMIN" });
    expect(cookies(response).join("; ")).toContain("Path=/api/v1; Max-Age=28800; HttpOnly; SameSite=Lax");
    expect(cookies(response).join("; ")).toContain("NH_SESSION=");
    const current = await client.get("/api/v1/admin/auth/me").expect(200);
    expect(current.body.data.user.role).toBe("ADMIN");
    await db!.session.updateMany({ where: { userId: admin.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await client.get("/api/v1/admin/auth/me").expect(401);
    expect(expired.body.error.code).toBe("UNAUTHENTICATED");
  });

  test("khách và thông tin sai cùng nhận lỗi chung, thiếu CSRF bị chặn", async () => {
    const customer = await account("CUSTOMER");
    const { client, token } = await csrfClient();
    const wrong = await submit(client, token, "absent@example.test", "bad-password-2026").expect(401);
    const customerDenied = await submit(client, token, customer.email).expect(401);
    expect(customerDenied.body).toEqual(wrong.body);
    await request(app!).post("/api/v1/admin/auth/login").send({ email: customer.email, password }).expect(403);

    const customerClient = request.agent(app!);
    const customerCsrf = await customerClient.get("/api/v1/auth/me").expect(200);
    await customerClient.post("/api/v1/auth/login").set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", customerCsrf.body.data.csrfToken).send({ email: customer.email, password }).expect(200);
    const customerMe = await customerClient.get("/api/v1/admin/auth/me").expect(403);
    expect(customerMe.body.error.code).toBe("FORBIDDEN");
    expect((await customerClient.get("/api/v1/auth/me").expect(200)).body.data.user.role).toBe("CUSTOMER");
  });

  test("csrf admin độc lập và logout thu hồi phiên", async () => {
    const admin = await account();
    const { client, token } = await csrfClient();
    const loggedIn = await submit(client, token, admin.email).expect(200);
    const csrfCookie = cookies(loggedIn).find((value) => value.startsWith("NH_ADMIN_CSRF="));
    expect(csrfCookie).toContain("Path=/api/v1/admin");
    const [first, second] = await Promise.all([client.get("/api/v1/admin/auth/csrf").expect(200), client.get("/api/v1/admin/auth/csrf").expect(200)]);
    expect(first.body.data.csrfToken).toBe(loggedIn.body.data.csrfToken);
    expect(second.body.data.csrfToken).toBe(loggedIn.body.data.csrfToken);
    const loggedOut = await client.post("/api/v1/admin/auth/logout").set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", loggedIn.body.data.csrfToken).expect(200);
    expect(cookies(loggedOut).join("; ")).toMatch(/NH_SESSION=.*Max-Age=0/);
    expect((await client.get("/api/v1/auth/me")).body.data.user).toBeNull();
  });

  test("bootstrap tạo admin chuẩn hóa email, giữ hash hiện có và không nâng quyền khách", async () => {
    const email = `${prefix}${randomUUID()}@example.test`;
    const initial = await bootstrapAdmin(db!, { email: ` ${email.toUpperCase()} `, password });
    const saved = await db!.user.findUniqueOrThrow({ where: { email } });
    const previousHash = saved.passwordHash;
    await bootstrapAdmin(db!, { email: email.toUpperCase(), password: "mật-khẩu-mới-2026" });
    const rerun = await db!.user.findUniqueOrThrow({ where: { email } });
    expect(initial.role).toBe("ADMIN");
    expect(rerun.passwordHash).toBe(previousHash);

    const customerEmail = `${prefix}${randomUUID()}@example.test`;
    await db!.user.create({ data: { fullName: "Khách", email: customerEmail, role: "CUSTOMER", passwordHash: previousHash } });
    await expect(bootstrapAdmin(db!, { email: customerEmail, password })).rejects.toThrow(/đang thuộc khách hàng/i);
    expect((await db!.user.findUniqueOrThrow({ where: { email: customerEmail } })).role).toBe("CUSTOMER");

    const legacyEmail = `${prefix}${randomUUID().toUpperCase()}@EXAMPLE.TEST`;
    await db!.user.create({ data: { fullName: "Khách cũ", email: legacyEmail, role: "CUSTOMER", passwordHash: previousHash } });
    await expect(bootstrapAdmin(db!, { email: legacyEmail.toLowerCase(), password }))
      .rejects.toThrow(/không thể khởi tạo admin: email .* đang thuộc khách hàng/i);
    expect((await db!.user.findFirstOrThrow({ where: { email: { equals: legacyEmail, mode: "insensitive" } } })).role).toBe("CUSTOMER");
  });
});

test("OpenAPI mô tả cửa đăng nhập quản trị và CSRF riêng", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const response = await request(createApp({} as PrismaClient)).get("/api/openapi.json").expect(200);
  expect(response.body.paths["/api/v1/admin/auth/login"].post.parameters).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "NH_ADMIN_CSRF" }), expect.objectContaining({ name: "X-CSRF-Token" }),
    expect.objectContaining({ name: "Origin" }),
  ]));
  expect(response.body.paths["/api/v1/admin/auth/csrf"].get.responses[200].headers["Set-Cookie"].description).toContain("Path=/api/v1/admin;");
  expect(response.body.paths["/api/v1/admin/auth/me"].get.responses).toHaveProperty("401");
  expect(response.body.paths["/api/v1/admin/auth/me"].get.responses).toHaveProperty("403");
  expect(response.body.paths["/api/v1/admin/auth/login"].post.responses[200].headers["Set-Cookie"].description).toContain("/api/v1");
  expect(response.body.paths["/api/v1/admin/auth/logout"].post.responses[200].headers["Set-Cookie"].description).toContain("Max-Age=0");
});
