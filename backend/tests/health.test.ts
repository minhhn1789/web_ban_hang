import request from "supertest";
import { afterEach, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";

afterEach(() => vi.unstubAllEnvs());

async function checkHealth(db: PrismaClient, status: 200 | 503) {
  vi.stubEnv("NODE_ENV", "development");
  const api = request(createApp(db));
  const path = "/api/v1/health";
  const response = await api.get(path).expect(status).expect("Cache-Control", "no-store");
  const spec = await api.get("/api/openapi.json").expect(200);
  const documented = spec.body.paths[path].get.responses[status];
  expect(documented.content["application/json"].example).toEqual(response.body);
  expect(documented.headers["Cache-Control"].schema.const).toBe(response.headers["cache-control"]);
  return response;
}

test("GET /api/v1/health đọc được PostgreSQL thử nghiệm", async () => {
  const db = new PrismaClient();
  try {
    const response = await checkHealth(db, 200);
    expect(response.body).toEqual({ success: true, data: { database: "connected" } });
  } finally {
    await db.$disconnect();
  }
});

test("Mất kết nối PostgreSQL trả 503 và không lộ thông tin cấu hình", async () => {
  const db = new PrismaClient({
    datasourceUrl: "postgresql://test:dummy@127.0.0.1:1/test?connect_timeout=1",
  });
  try {
    const response = await checkHealth(db, 503);
    expect(response.body).toEqual({
      success: false,
      error: { code: "DATABASE_UNAVAILABLE", message: "Không thể kết nối PostgreSQL." },
    });
  } finally {
    await db.$disconnect();
  }
});
