import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";

const databaseUrl = process.env.TEST_DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;
const db = databaseUrl ? new PrismaClient({ datasourceUrl: databaseUrl }) : undefined;
const app = db ? createApp(db) : undefined;
const emailPrefix = "nh04-";
const password = "hoa-tuoi-2026";

beforeAll(() => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", "nh04-login-test-secret-at-least-32-bytes");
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

async function createAccount(role: "CUSTOMER" | "ADMIN" = "CUSTOMER") {
  const email = `${emailPrefix}${randomUUID()}@example.test`;
  const user = await db!.user.create({
    data: {
      fullName: "Nguyễn An",
      email,
      passwordHash: await argon2.hash(password, { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 1 }),
      role,
    },
  });
  return { id: user.id, email };
}

async function csrfClient() {
  const client = request.agent(app!);
  const response = await client.get("/api/v1/auth/me").expect(200);
  return { client, csrfToken: response.body.data.csrfToken as string };
}

function login(client: ReturnType<typeof request.agent>, csrfToken: string, email: string, attemptedPassword = password, sourceIp?: string) {
  const call = client.post("/api/v1/auth/login")
    .set("Origin", "http://localhost:5173")
    .set("X-CSRF-Token", csrfToken);
  if (sourceIp) call.set("X-Forwarded-For", sourceIp);
  return call.send({ email, password: attemptedPassword });
}

function cookies(response: { headers: Record<string, string | string[] | undefined> }) {
  const value = response.headers["set-cookie"];
  return Array.isArray(value) ? value : value ? [value] : [];
}

describeWithDatabase("đăng nhập và phiên khách hàng NH-04", () => {
  test("đăng nhập chuẩn hóa email, lưu phiên 7 ngày và giữ phiên sau khi tải lại", async () => {
    const account = await createAccount();
    const { client, csrfToken } = await csrfClient();
    const response = await login(client, csrfToken, account.email.toUpperCase()).expect(200);

    expect(response.body.data).toMatchObject({
      user: { id: account.id, fullName: "Nguyễn An", email: account.email, role: "CUSTOMER" },
      csrfToken: expect.any(String),
    });
    expect(cookies(response).join("; ")).toMatch(/NH_SESSION=.*HttpOnly; SameSite=Lax/);
    expect(cookies(response).join("; ")).toMatch(/Max-Age=604800/);
    expect(response.body.data.csrfToken).not.toBe(csrfToken);
    const reloaded = await client.get("/api/v1/auth/me").expect(200);
    expect(reloaded.body.data.user).toMatchObject({ id: account.id, fullName: "Nguyễn An", role: "CUSTOMER" });
    expect(reloaded.body.data.csrfToken).toBe(response.body.data.csrfToken);
    const [headerAuth, checkoutAuth] = await Promise.all([client.get("/api/v1/auth/me").expect(200), client.get("/api/v1/auth/me").expect(200)]);
    expect(headerAuth.body.data.csrfToken).toBe(response.body.data.csrfToken);
    expect(checkoutAuth.body.data.csrfToken).toBe(response.body.data.csrfToken);
  });

  test("sai thông tin và tài khoản ADMIN nhận cùng lỗi đăng nhập chung", async () => {
    const admin = await createAccount("ADMIN");
    const wrongPassword = await csrfClient();
    const wrong = await login(wrongPassword.client, wrongPassword.csrfToken, admin.email, "sai-mat-khau-2026").expect(401);
    expect(wrong.body.error).toEqual({ code: "INVALID_CREDENTIALS", message: "Email hoặc mật khẩu không đúng." });
    const wrongRole = await csrfClient();
    const adminResult = await login(wrongRole.client, wrongRole.csrfToken, admin.email).expect(401);
    expect(adminResult.body).toEqual(wrong.body);
    expect(cookies(adminResult).join("; ")).not.toContain("NH_SESSION=");
    const customer = await createAccount();
    const valid = await csrfClient();
    await login(valid.client, valid.csrfToken, customer.email).expect(200);
  });

  test("POST đăng nhập từ chối thiếu CSRF hoặc khác Origin", async () => {
    const account = await createAccount();
    const missing = await request(app!).post("/api/v1/auth/login").send({ email: account.email, password }).expect(403);
    expect(missing.body.error.code).toBe("CSRF_INVALID");
    const valid = await csrfClient();
    const crossOrigin = await valid.client.post("/api/v1/auth/login")
      .set("Origin", "https://attacker.example").set("X-CSRF-Token", valid.csrfToken)
      .send({ email: account.email, password }).expect(403);
    expect(crossOrigin.body.error.code).toBe("CSRF_INVALID");
    const rotatingAccount = await createAccount();
    const rotating = await csrfClient();
    const success = await login(rotating.client, rotating.csrfToken, rotatingAccount.email).expect(200);
    await rotating.client.post("/api/v1/auth/logout")
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", rotating.csrfToken)
      .expect(403);
    expect(success.body.data.csrfToken).not.toBe(rotating.csrfToken);
  });

  test("cookie phiên và CSRF có thuộc tính Secure khi ứng dụng dùng HTTPS", async () => {
    const account = await createAccount();
    vi.stubEnv("APP_ORIGIN", "https://shop.example");
    const client = request.agent(app!);
    const csrf = await client.get("/api/v1/auth/me").expect(200);
    expect(cookies(csrf).join("; ")).toContain("NH_CSRF=");
    expect(cookies(csrf).join("; ")).toMatch(/NH_CSRF=.*Secure/);
    const csrfCookie = cookies(csrf).find((cookie) => cookie.startsWith("NH_CSRF="))!.split(";")[0];
    const response = await client.post("/api/v1/auth/login")
      .set("Cookie", csrfCookie)
      .set("Origin", "https://shop.example")
      .set("X-CSRF-Token", csrf.body.data.csrfToken)
      .send({ email: account.email, password })
      .expect(200);
    expect(cookies(response).join("; ")).toMatch(/NH_SESSION=.*Secure/);
    vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
  });

  test("cookie CSRF có Secure khi request HTTPS dù APP_ORIGIN là HTTP", async () => {
    vi.stubEnv("APP_ORIGIN", "http://localhost:5173");
    const response = await request(app!).get("/api/v1/auth/me")
      .set("X-Forwarded-Proto", "https")
      .expect(200);
    expect(cookies(response).join("; ")).toMatch(/NH_CSRF=.*Secure/);
  });

  test("đăng xuất thu hồi phiên cũ và xóa cookie phiên", async () => {
    const account = await createAccount();
    const entry = await csrfClient();
    const loggedIn = await login(entry.client, entry.csrfToken, account.email).expect(200);
    const oldCookie = cookies(loggedIn).find((cookie: string) => cookie.startsWith("NH_SESSION="))!;
    const oldToken = oldCookie.split(";")[0];
    const loggedOut = await entry.client.post("/api/v1/auth/logout")
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", loggedIn.body.data.csrfToken)
      .expect(200);
    const afterLogout = await request(app!).get("/api/v1/auth/me").set("Cookie", oldToken).expect(200);
    expect(afterLogout.body.data.user).toBeNull();
    const logoutCookie = cookies(loggedOut).find((cookie: string) => cookie.startsWith("NH_SESSION="));
    expect(logoutCookie).toMatch(/Max-Age=0/);
  });

  test("hết hạn tuyệt đối sau bảy ngày", async () => {
    const account = await createAccount();
    const entry = await csrfClient();
    await login(entry.client, entry.csrfToken, account.email).expect(200);
    await db!.session.updateMany({ where: { userId: account.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const response = await entry.client.get("/api/v1/auth/me").expect(200);
    expect(response.body.data.user).toBeNull();
  });

  test("sau năm lần nhập sai, lần tiếp theo bị giới hạn theo tài khoản", async () => {
    const account = await createAccount();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const entry = await csrfClient();
      await login(entry.client, entry.csrfToken, account.email, "mat-khau-sai-2026", "198.51.100.42").expect(401);
    }
    const blocked = await csrfClient();
    const response = await login(blocked.client, blocked.csrfToken, account.email, password, "198.51.100.42").expect(429);
    expect(response.body.error).toEqual({ code: "RATE_LIMITED", message: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại." });
    await new Promise((resolve) => setTimeout(resolve, 1100));
  });

  test("giới hạn cũng áp dụng theo IP khi email nhập sai liên tiếp", async () => {
    const account = await createAccount();
    const sourceIp = "198.51.100.43";
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const entry = await csrfClient();
      await login(entry.client, entry.csrfToken, `khong-co-${randomUUID()}@example.test`, "mat-khau-sai-2026", sourceIp).expect(401);
    }
    const blocked = await csrfClient();
    const response = await login(blocked.client, blocked.csrfToken, account.email, password, sourceIp).expect(429);
    expect(response.body.error.code).toBe("RATE_LIMITED");
  });

  test("đăng nhập thành công xóa bucket tài khoản nhưng giữ bộ đếm lỗi chung của IP", async () => {
    const first = await createAccount();
    const second = await createAccount();
    const sourceIp = "198.51.100.44";
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const entry = await csrfClient();
      await login(entry.client, entry.csrfToken, first.email, "mat-khau-sai-2026", sourceIp).expect(401);
    }
    const success = await csrfClient();
    await login(success.client, success.csrfToken, first.email, password, sourceIp).expect(200);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const entry = await csrfClient();
      const response = await login(entry.client, entry.csrfToken, second.email, "mat-khau-sai-2026", sourceIp);
      expect(response.status).toBe(attempt === 0 ? 401 : 429);
    }
  });

  test("đăng nhập đúng xóa lỗi email đó để có thể thử lại trong cùng cửa sổ", async () => {
    const account = await createAccount();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const entry = await csrfClient();
      await login(entry.client, entry.csrfToken, account.email, "mat-khau-sai-2026", `198.51.100.${50 + attempt}`).expect(401);
    }
    const success = await csrfClient();
    await login(success.client, success.csrfToken, account.email, password, "198.51.100.55").expect(200);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const entry = await csrfClient();
      await login(entry.client, entry.csrfToken, account.email, "mat-khau-sai-2026", `198.51.100.${60 + attempt}`).expect(401);
    }
    const blocked = await csrfClient();
    await login(blocked.client, blocked.csrfToken, account.email, password, "198.51.100.65").expect(429);
  });

  test("sáu đăng nhập sai đồng thời chỉ nhận tối đa năm lần thử", async () => {
    const sourceIp = "198.51.100.46";
    const entries = await Promise.all(Array.from({ length: 6 }, () => csrfClient()));
    const responses = await Promise.all(entries.map(({ client, csrfToken }, index) =>
      login(client, csrfToken, `concurrent-${index}-${randomUUID()}@example.test`, "mat-khau-sai-2026", sourceIp),
    ));
    expect(responses.filter(({ status }) => status === 401)).toHaveLength(5);
    expect(responses.filter(({ status }) => status === 429)).toHaveLength(1);
  });
});

test("OpenAPI ghi nhận cookie, CSRF và lỗi giới hạn đăng nhập", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const stub = createApp({} as PrismaClient);
  const response = await request(stub).get("/api/openapi.json").expect(200);
  const loginPath = response.body.paths["/api/v1/auth/login"].post;
  expect(loginPath.parameters).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "X-CSRF-Token" }), expect.objectContaining({ name: "Origin" }),
  ]));
  expect(loginPath.responses).toHaveProperty("400");
  expect(loginPath.responses).toHaveProperty("401");
  expect(loginPath.responses).toHaveProperty("403");
  expect(loginPath.responses).toHaveProperty("413");
  expect(loginPath.responses).toHaveProperty("422");
  expect(loginPath.responses).toHaveProperty("429");
  expect(loginPath.responses["429"].headers["Retry-After"].example).toBe("900");
  expect(loginPath.responses).toHaveProperty("500");
  const mePath = response.body.paths["/api/v1/auth/me"].get;
  expect(mePath.responses).toHaveProperty("500");
  expect(mePath.responses).toHaveProperty("503");
  const logoutPath = response.body.paths["/api/v1/auth/logout"].post;
  expect(logoutPath.responses).toHaveProperty("401");
  expect(logoutPath.responses).toHaveProperty("403");
  expect(logoutPath.responses).toHaveProperty("413");
  expect(logoutPath.responses).toHaveProperty("500");
  const registerPath = response.body.paths["/api/v1/auth/register"].post;
  expect(registerPath.responses).toHaveProperty("400");
  expect(registerPath.responses).toHaveProperty("403");
  expect(registerPath.responses).toHaveProperty("409");
  expect(registerPath.responses).toHaveProperty("413");
  expect(registerPath.responses).toHaveProperty("422");
  expect(registerPath.responses).toHaveProperty("500");
  expect(response.body.paths["/api/v1/auth/logout"]).toBeDefined();
});
