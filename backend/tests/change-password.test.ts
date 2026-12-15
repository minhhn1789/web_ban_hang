import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { changePasswordBody, registrationBody } from "../src/modules/auth/schemas.js";
import { authOpenApiPaths } from "../src/modules/auth/router.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const emailPrefix = "nh07-password-";

test("NH-07 Zod dùng chính sách mật khẩu đăng ký và giữ nguyên khoảng trắng", () => {
  expect(changePasswordBody.parse({ currentPassword: " x ", newPassword: " 123456789 ", confirmPassword: " 123456789 " }).newPassword).toBe(" 123456789 ");
  expect(changePasswordBody.safeParse({ currentPassword: "x", newPassword: "short", confirmPassword: "short" }).success).toBe(false);
  expect(registrationBody.safeParse({ fullName: "An", email: "an@example.com", password: "short", confirmPassword: "short" }).success).toBe(false);
});

test("NH-07 OpenAPI mô tả API đổi mật khẩu và hai trường hợp 401", () => {
  const operation = authOpenApiPaths()["/api/v1/auth/change-password"].post;
  expect(operation.responses[422]).toBeDefined();
  expect(operation.responses[401].content["application/json"].examples.currentPasswordInvalid.value.error.code).toBe("CURRENT_PASSWORD_INVALID");
  expect(operation.responses[401].content["application/json"].examples.unauthenticated.value.error.code).toBe("UNAUTHENTICATED");
  expect(operation.responses[200].headers["Set-Cookie"]).toBeDefined();
});

beforeAll(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", "nh07-password-test-secret-at-least-32-bytes");
  vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
});

afterAll(async () => {
  if (db) {
    const users = await db.user.findMany({ where: { email: { startsWith: emailPrefix } }, select: { id: true } });
    await db.session.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    await db.user.deleteMany({ where: { email: { startsWith: emailPrefix } } });
    await db.$disconnect();
  }
  vi.unstubAllEnvs();
});

describeWithDatabase("API đổi mật khẩu NH-07", () => {
  test("sai mật khẩu giữ phiên; xác nhận và chính sách sai bị từ chối; đúng thu hồi hai phiên", async () => {
    const email = `${emailPrefix}${randomUUID()}@example.test`;
    const user = await db!.user.create({ data: {
      fullName: "Nguyễn An", email,
      passwordHash: await argon2.hash("hoa-tuoi-2026", { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 1 }),
      role: "CUSTOMER",
    } });
    async function login() {
      const client = request.agent(app!);
      const csrf = (await client.get("/api/v1/auth/me").expect(200)).body.data.csrfToken as string;
      const result = await client.post("/api/v1/auth/login").set("Origin", "http://localhost:5173")
        .set("X-CSRF-Token", csrf).send({ email, password: "hoa-tuoi-2026" }).expect(200);
      return { client, csrf: result.body.data.csrfToken as string };
    }
    const first = await login();
    const second = await login();
    const postChange = (client: typeof first.client, csrf: string, body: object) => client.post("/api/v1/auth/change-password")
      .set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrf).send(body);
    await postChange(first.client, first.csrf, { currentPassword: "sai-mat-khau", newPassword: "mat-khau-moi-2026", confirmPassword: "mat-khau-moi-2026" }).expect(401);
    await postChange(first.client, first.csrf, { currentPassword: "hoa-tuoi-2026", newPassword: "mat-khau-moi-2026", confirmPassword: "khong-khop" }).expect(422);
    await postChange(first.client, first.csrf, { currentPassword: "hoa-tuoi-2026", newPassword: "short", confirmPassword: "short" }).expect(422);
    await first.client.get("/api/v1/profile").expect(200);
    await second.client.get("/api/v1/profile").expect(200);
    const changed = await postChange(first.client, first.csrf, { currentPassword: "hoa-tuoi-2026", newPassword: "mat-khau-moi-2026", confirmPassword: "mat-khau-moi-2026" }).expect(200);
    expect(changed.body.data.loggedOut).toBe(true);
    await first.client.get("/api/v1/profile").expect(401);
    await second.client.get("/api/v1/profile").expect(401);
    const updated = await db!.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await argon2.verify(updated.passwordHash, "mat-khau-moi-2026")).toBe(true);
    expect(await db!.session.count({ where: { userId: user.id } })).toBe(0);
  });
});
