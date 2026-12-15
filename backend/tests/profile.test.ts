import { createHash, randomBytes, randomUUID } from "node:crypto";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { profilePatchBody } from "../src/modules/auth/schemas.js";
import { profileOpenApiPaths } from "../src/modules/profile/router.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const emailPrefix = "nh06-profile-";

test("Zod hồ sơ chấp nhận dữ liệu chuẩn hóa và từ chối điện thoại, địa chỉ hoặc trường quyền sai", () => {
  expect(profilePatchBody.parse({ fullName: "  Nguyễn An  ", phone: "0901234567", defaultAddress: "  12 Đường Hoa  ", defaultZoneId: 1 }))
    .toEqual({ fullName: "Nguyễn An", phone: "0901234567", defaultAddress: "12 Đường Hoa", defaultZoneId: 1 });
  for (const phone of ["9012345678", "090123456", "09a1234567"]) {
    expect(profilePatchBody.safeParse({ phone }).success).toBe(false);
  }
  expect(profilePatchBody.safeParse({ defaultAddress: "1234" }).success).toBe(false);
  expect(profilePatchBody.safeParse({ defaultAddress: "x".repeat(256) }).success).toBe(false);
  expect(profilePatchBody.safeParse({ role: "ADMIN" }).success).toBe(false);
  expect(profilePatchBody.safeParse({ email: "other@example.com" }).success).toBe(false);
});

test("OpenAPI mô tả GET và PATCH hồ sơ với schema Zod", () => {
  const path = profileOpenApiPaths()["/api/v1/profile"];
  expect(path.get.responses[200].content["application/json"].example.data)
    .toMatchObject({ id: 1, fullName: "Nguyễn An", email: "an@example.com" });
  expect(path.patch.requestBody.required).toBe(true);
  expect(path.patch.responses[422]).toBeDefined();
  const forbiddenExamples = path.patch.responses[403].content["application/json"].examples;
  expect(forbiddenExamples.csrfInvalid.value.error.code).toBe("CSRF_INVALID");
  expect(forbiddenExamples.forbidden.value.error.code).toBe("FORBIDDEN");
});

beforeAll(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", "nh06-profile-test-secret-at-least-32-bytes");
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

async function customer(role: "CUSTOMER" | "ADMIN" = "CUSTOMER") {
  const email = `${emailPrefix}${randomUUID()}@example.test`;
  const user = await db!.user.create({ data: {
    fullName: "Nguyễn An", email,
    passwordHash: await argon2.hash("hoa-tuoi-2026", { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 1 }),
    role,
  } });
  return user;
}

async function customerSession(email: string) {
  const client = request.agent(app!);
  const initial = await client.get("/api/v1/auth/me").expect(200);
  const loggedIn = await client.post("/api/v1/auth/login")
    .set("Origin", "http://localhost:5173")
    .set("X-CSRF-Token", initial.body.data.csrfToken)
    .send({ email, password: "hoa-tuoi-2026" }).expect(200);
  return { client, csrfToken: loggedIn.body.data.csrfToken as string };
}

async function createAdminSession(userId: number) {
  const client = request.agent(app!);
  const csrfToken = (await client.get("/api/v1/auth/me").expect(200)).body.data.csrfToken as string;
  const token = randomBytes(32).toString("base64url");
  await db!.session.create({ data: {
    userId,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  } });
  return { client, csrfToken, cookie: `NH_SESSION=${token}; NH_CSRF=${csrfToken}` };
}

describeWithDatabase("hồ sơ khách hàng NH-06", () => {
  test("đọc và lưu hồ sơ, giữ email và quyền chỉ đọc, dữ liệu còn sau khi tải lại", async () => {
    const user = await customer();
    const { client, csrfToken } = await customerSession(user.email);
    const zones = await db!.shippingZone.findMany({ orderBy: { id: "asc" } });
    const zoneId = zones[0].id;

    const initial = await client.get("/api/v1/profile").expect(200).expect("Cache-Control", "no-store");
    expect(initial.body.data).toEqual({
      id: user.id, fullName: "Nguyễn An", email: user.email, phone: null, defaultAddress: null, defaultZoneId: null,
    });
    const saved = await client.patch("/api/v1/profile")
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrfToken)
      .send({ fullName: "Nguyễn An Bình", phone: "0901234567", defaultAddress: "12 Đường Hoa, Phường 1", defaultZoneId: zoneId })
      .expect(200);
    expect(saved.body.data).toEqual({
      id: user.id, fullName: "Nguyễn An Bình", email: user.email, phone: "0901234567",
      defaultAddress: "12 Đường Hoa, Phường 1", defaultZoneId: zoneId,
    });
    expect((await client.get("/api/v1/profile").expect(200)).body.data).toEqual(saved.body.data);
    expect((await db!.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe("CUSTOMER");
  });

  test("từ chối dữ liệu sai, vùng không tồn tại, CSRF thiếu và vai trò ADMIN", async () => {
    const user = await customer();
    const { client, csrfToken } = await customerSession(user.email);
    const invalid = await client.patch("/api/v1/profile")
      .set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .send({ phone: "9012345678" }).expect(422);
    expect(invalid.body.error.fields.phone).toBe("Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.");

    const mismatch = await client.patch("/api/v1/profile")
      .set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .send({ defaultAddress: "12 Đường Hoa, Phường 1" }).expect(422);
    expect(mismatch.body.error.fields.defaultZoneId).toBe("Vui lòng chọn vùng giao hợp lệ cho địa chỉ.");

    const forbiddenFields = await client.patch("/api/v1/profile")
      .set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .send({ role: "ADMIN", userId: user.id + 1 }).expect(422);
    expect(forbiddenFields.body.error.fields.role).toBe("Không được phép tự gán quyền tài khoản.");
    expect(forbiddenFields.body.error.fields.userId).toBe("Trường không hợp lệ.");

    await client.patch("/api/v1/profile")
      .set("Origin", "http://localhost:5173").set("X-CSRF-Token", csrfToken)
      .send({ defaultAddress: "12 Đường Hoa, Phường 1", defaultZoneId: 999999 }).expect(422);
    await client.patch("/api/v1/profile").send({ fullName: "Tên khác" }).expect(403);

    const admin = await customer("ADMIN");
    const adminSession = await createAdminSession(admin.id);
    await adminSession.client.get("/api/v1/profile").set("Cookie", adminSession.cookie).expect(403);
    await adminSession.client.patch("/api/v1/profile")
      .set("Cookie", adminSession.cookie)
      .set("Origin", "http://localhost:5173").set("X-CSRF-Token", adminSession.csrfToken)
      .send({ fullName: "Tên khác" }).expect(403);
  });

});
