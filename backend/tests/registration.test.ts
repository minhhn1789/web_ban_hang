import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const validationApp = createApp({} as PrismaClient);

beforeAll(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", "registration-test-secret-at-least-32-bytes");
  vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
});

afterAll(async () => {
  await db?.user.deleteMany({ where: { email: { startsWith: "nh03-" } } });
  await db?.$disconnect();
  vi.unstubAllEnvs();
});

async function csrfClient() {
  const client = request.agent(app!);
  const result = await client.get("/api/v1/auth/me").expect(200);
  expect(result.body).toMatchObject({ success: true, data: { user: null } });
  expect(result.headers["set-cookie"][0]).toContain("HttpOnly; SameSite=Lax");
  return { client, csrfToken: result.body.data.csrfToken as string };
}

function payload(email: string) {
  return {
    fullName: "  Nguyễn An  ",
    email,
    password: "hoa-tuoi-2026",
    confirmPassword: "hoa-tuoi-2026",
  };
}

describeWithDatabase("đăng ký khách hàng (T01–02)", () => {
  test("OpenAPI mô tả GET CSRF token và hợp đồng POST đăng ký", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const spec = await request(createApp(db!)).get("/api/openapi.json").expect(200);
    expect(spec.body.paths["/api/v1/auth/me"].get).toBeDefined();
    const register = spec.body.paths["/api/v1/auth/register"].post;
    expect(register.requestBody.content["application/json"].schema.properties).toHaveProperty("confirmPassword");
    expect(register.responses).toHaveProperty("400");
    expect(register.responses).toHaveProperty("413");
    expect(register.responses).toHaveProperty("500");
    expect(register.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "X-CSRF-Token", required: true }),
      expect.objectContaining({ name: "Origin", required: true }),
    ]));
  });
  test("JSON sai cú pháp trả lỗi 400 tiếng Việt theo envelope API", async () => {
    const response = await request(app!)
      .post("/api/v1/auth/register")
      .set("Content-Type", "application/json")
      .send("{bad-json")
      .expect(400)
      .expect("Cache-Control", "no-store");
    expect(response.body.error).toEqual({ code: "INVALID_JSON", message: "Dữ liệu JSON không hợp lệ." });
  });

  test("đăng ký chuẩn hóa email và từ chối lần gửi lại khác hoa thường", async () => {
    const { client, csrfToken } = await csrfClient();
    const email = `nh03-${randomUUID()}@example.test`;
    const created = await client
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrfToken)
      .send(payload(` ${email.toUpperCase()} `))
      .expect(201);

    expect(created.body).toEqual({
      success: true,
      data: { id: expect.any(Number), fullName: "Nguyễn An", email },
    });
    const duplicate = await client
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrfToken)
      .send(payload(email.toUpperCase()))
      .expect(409);
    expect(duplicate.body.error.code).toBe("EMAIL_ALREADY_EXISTS");
    expect(duplicate.body.error.fields.email).toBe("Email này đã được đăng ký.");
  });

  test("hai yêu cầu đồng thời với email khác hoa thường chỉ tạo một tài khoản", async () => {
    const email = `nh03-${randomUUID()}@example.test`;
    const first = await csrfClient();
    const second = await csrfClient();
    const send = (entry: Awaited<ReturnType<typeof csrfClient>>, address: string) =>
      entry.client
        .post("/api/v1/auth/register")
        .set("Origin", "http://localhost:5173")
        .set("X-CSRF-Token", entry.csrfToken)
        .send(payload(address));
    const responses = await Promise.all([send(first, email), send(second, email.toUpperCase())]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  });

  test("trả lỗi từng trường, không chấp nhận quyền ADMIN từ trình duyệt", async () => {
    const { client, csrfToken } = await csrfClient();
    const invalid = await client
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrfToken)
      .send({ ...payload("not-an-email"), fullName: "A", password: "short", role: "ADMIN" })
      .expect(422);
    expect(invalid.body.error.fields).toMatchObject({
      fullName: expect.any(String),
      email: expect.any(String),
      password: expect.any(String),
      confirmPassword: expect.any(String),
      role: expect.any(String),
    });
  });

  test("từ chối yêu cầu thiếu CSRF hoặc có nguồn gửi không hợp lệ", async () => {
    const client = request(app!);
    await client
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send(payload(`nh03-${randomUUID()}@example.test`))
      .expect(403);

    const { client: protectedClient, csrfToken } = await csrfClient();
    const response = await protectedClient
      .post("/api/v1/auth/register")
      .set("Origin", "https://attacker.example")
      .set("X-CSRF-Token", csrfToken)
      .send(payload(`nh03-${randomUUID()}@example.test`))
      .expect(403);
    expect(response.body.error.code).toBe("CSRF_INVALID");

    const tampered = await csrfClient();
    await tampered.client
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", `${tampered.csrfToken}x`)
      .send(payload(`nh03-${randomUUID()}@example.test`))
      .expect(403);
  });
});

describe("xác thực dữ liệu đăng ký qua API", () => {
  test("mật khẩu xác nhận sai trả envelope 422 chuẩn và chỉ rõ trường lỗi", async () => {
    const client = request.agent(validationApp);
    const csrf = await client.get("/api/v1/auth/me").expect(200);
    const response = await client
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", csrf.body.data.csrfToken as string)
      .send({ ...payload(`nh03-${randomUUID()}@example.test`), confirmPassword: "mật-khẩu-khác" })
      .expect(422);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Vui lòng kiểm tra lại thông tin.",
        fields: { confirmPassword: "Mật khẩu xác nhận không khớp." },
      },
    });
  });
});
